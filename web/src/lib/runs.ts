import { api } from './api.ts';
import { isTerminalRun } from './describe.ts';
import type { StartRunResponse } from './types.ts';

export const RUN_POLL_INTERVAL_MS = 500;
export const RUN_POLL_TIMEOUT_MS = 5 * 60_000;

/** The client gave up waiting; the run itself continues on the server. */
export class RunWaitTimeoutError extends Error {
  constructor(readonly runId: string) {
    super('The run did not finish in time. It continues on the server — check the Approvals tab or the Logbook in a moment.');
    this.name = 'RunWaitTimeoutError';
  }
}

export function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';
}

function abortError(): Error {
  const err = new Error('Polling stopped.');
  err.name = 'AbortError';
  return err;
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface WaitForRunOptions {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Called with every snapshot fetched, so the UI can show queued → running → final. */
  onUpdate?: (snapshot: StartRunResponse) => void;
}

/**
 * Polls `GET /api/v1/agent-runs/:runId` until the run reaches a terminal status
 * (`succeeded`, `failed` or `cancelled`) and returns that final snapshot.
 */
export async function waitForRun(runId: string, opts: WaitForRunOptions = {}): Promise<StartRunResponse> {
  const intervalMs = opts.intervalMs ?? RUN_POLL_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? RUN_POLL_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const snapshot = await api.getAgentRun(runId);
    opts.onUpdate?.(snapshot);
    if (isTerminalRun(snapshot.run)) return snapshot;
    if (Date.now() >= deadline) throw new RunWaitTimeoutError(runId);
    await pause(intervalMs, opts.signal);
  }
}
