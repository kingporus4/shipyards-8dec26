import type { Ctx } from './route.ts';
import { errors } from './errors.ts';

/** Reconnect delay advertised to EventSource clients. */
export const SSE_RETRY_MS = 1000;
/** How often a stream checks the database for new committed rows. */
export const SSE_POLL_MS = 300;
export const SSE_HEARTBEAT_MS = 15_000;
/** Rows replayed on connect when a cursor is supplied. */
export const SSE_REPLAY_LIMIT = 200;

export interface SseChannel {
  readonly closed: boolean;
  send(event: string, data: unknown, id?: string | number): void;
  comment(text: string): void;
  close(): void;
  onClose(fn: () => void): void;
}

/**
 * Opens a server-sent-events response (`OD-40`). The caller owns the response
 * from here on and returns `{ streamed: true }` from the route handler.
 */
export function openSse(ctx: Ctx, opts?: { heartbeatMs?: number; retryMs?: number }): SseChannel {
  const res = ctx.res;
  res.status(200);
  res.setHeader('content-type', 'text/event-stream; charset=utf-8');
  res.setHeader('cache-control', 'no-cache, no-transform');
  res.setHeader('connection', 'keep-alive');
  res.setHeader('x-accel-buffering', 'no');
  res.flushHeaders();

  let closed = false;
  let heartbeat: NodeJS.Timeout | null = null;
  const closeHandlers: Array<() => void> = [];

  const write = (chunk: string): void => {
    if (closed || res.writableEnded || res.destroyed) return;
    res.write(chunk);
  };

  const channel: SseChannel = {
    get closed() {
      return closed;
    },
    send(event, data, id) {
      const lines: string[] = [];
      if (id !== undefined) lines.push(`id: ${id}`);
      lines.push(`event: ${event}`);
      lines.push(`data: ${JSON.stringify(data)}`);
      write(`${lines.join('\n')}\n\n`);
    },
    comment(text) {
      write(`: ${text}\n\n`);
    },
    close() {
      if (closed) return;
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      if (!res.writableEnded && !res.destroyed) res.end();
      for (const fn of closeHandlers.splice(0)) fn();
    },
    onClose(fn) {
      if (closed) fn();
      else closeHandlers.push(fn);
    },
  };

  heartbeat = setInterval(() => channel.comment('keep-alive'), opts?.heartbeatMs ?? SSE_HEARTBEAT_MS);
  heartbeat.unref?.();

  res.on('close', () => channel.close());
  write(`retry: ${opts?.retryMs ?? SSE_RETRY_MS}\n\n`);
  return channel;
}

/**
 * Reads the resume cursor for a stream: `?since=<n>` from the client or the
 * `Last-Event-ID` header EventSource sends on reconnect. Returns null when the
 * stream starts fresh (no catch-up). A malformed `since` query is a 400.
 */
export function streamSince(ctx: Ctx): number | null {
  const querySince = ctx.query.since;
  if (querySince !== undefined) {
    if (typeof querySince !== 'string' || !/^\d+$/.test(querySince.trim())) {
      throw errors.badRequest('since must be a non-negative integer.');
    }
    return Number.parseInt(querySince.trim(), 10);
  }
  const header = ctx.req.header('last-event-id');
  if (header && /^\d+$/.test(header.trim())) return Number.parseInt(header.trim(), 10);
  return null;
}

/**
 * Runs `step` every `pollMs` until the client disconnects or `step` returns
 * 'close'. Each step reads new committed rows — no in-process state — so
 * catch-up after a restart or reconnect comes from the database itself.
 */
export async function pumpSse(
  channel: SseChannel,
  pollMs: number,
  step: () => Promise<'continue' | 'close'>
): Promise<void> {
  await new Promise<void>((resolve) => {
    let timer: NodeJS.Timeout | null = null;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve();
    };
    channel.onClose(finish);
    const tick = async (): Promise<void> => {
      if (channel.closed || done) return finish();
      try {
        const verdict = await step();
        if (verdict === 'close') {
          channel.close();
          return finish();
        }
      } catch {
        channel.close();
        return finish();
      }
      if (!channel.closed && !done) timer = setTimeout(() => void tick(), pollMs);
    };
    void tick();
  });
}
