import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api.ts';
import type { Tone } from '../lib/describe.ts';
import type { NotificationItem } from '../lib/types.ts';
import { Dot } from '../components/ui/Badge.tsx';
import { cn } from '../components/ui/cn.ts';
import { useAuth } from './auth.tsx';
import { useRevision } from './revision.tsx';

/**
 * Live updates over SSE (`OD-40`, `OD-87`). Realtime is always an enhancement:
 * every screen still works from its normal fetches, and after a reconnect the
 * stream's `ready` event (with its replay count) tells the client to refetch
 * state it may have missed while the connection was down.
 */

export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export const LIVE_STATUS_LABEL: Record<LiveStatus, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  offline: 'Offline',
};

export const LIVE_STATUS_TONE: Record<LiveStatus, Tone> = {
  connecting: 'neutral',
  live: 'ok',
  reconnecting: 'warn',
  offline: 'neutral',
};

const LIVE_STATUS_HINT: Record<LiveStatus, string> = {
  connecting: 'Opening the live update stream…',
  live: 'Live updates on — work shows up as it happens, no reload needed.',
  reconnecting: 'Connection lost — retrying. Missed updates are fetched once the stream is back.',
  offline: 'Live updates are off. Refresh to see the latest state.',
};

export function LiveIndicator({
  status,
  label,
  className,
}: {
  status: LiveStatus;
  label?: string;
  className?: string;
}) {
  return (
    <span
      data-live-status={status}
      title={LIVE_STATUS_HINT[status]}
      className={cn('inline-flex items-center gap-1.5 font-mono text-[10.5px] text-fg-subtle', className)}
    >
      <Dot tone={LIVE_STATUS_TONE[status]} pulse={status === 'connecting' || status === 'reconnecting'} />
      <span className="sr-only">Live updates: </span>
      {label ?? LIVE_STATUS_LABEL[status]}
    </span>
  );
}

// ---------------------------------------------------------------------------
// One SSE connection with bounded reconnects, shared by both streams
// ---------------------------------------------------------------------------

/** EventSource retries network drops itself; this covers refusals (e.g. a proxy 502 while the platform restarts). */
const RECONNECT_BASE_MS = 1500;
const MAX_RECONNECT_ATTEMPTS = 6;

interface StreamHandlers {
  onStatus(status: LiveStatus): void;
  /** Fired for every `ready` frame, with the server's replay count and whether the stream had dropped earlier. */
  onReady(replayed: number, reconnected: boolean): void;
  /** Return `'close'` to end the stream for good (e.g. access revoked). */
  onEvent(event: string, data: unknown): 'close' | void;
}

function parseEventData(event: Event): unknown {
  try {
    return JSON.parse((event as MessageEvent<string>).data);
  } catch {
    return null;
  }
}

function openEventStream(url: string, handlers: StreamHandlers): () => void {
  let stopped = false;
  let source: EventSource | null = null;
  let retryTimer: number | null = null;
  let attempts = 0;
  let dropped = false;
  // EventSource only sends Last-Event-ID on its own retries; a fresh EventSource
  // (after a refusal or the browser giving up) resumes via the `since` query.
  let lastId: string | null = null;

  const stop = () => {
    stopped = true;
    source?.close();
    source = null;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const connect = () => {
    if (stopped) return;
    const target = lastId ? `${url}${url.includes('?') ? '&' : '?'}since=${encodeURIComponent(lastId)}` : url;
    const es = new EventSource(target);
    source = es;

    es.onopen = () => handlers.onStatus('live');
    es.onerror = () => {
      dropped = true;
      if (es.readyState !== EventSource.CLOSED) {
        // The browser is retrying on its own (with Last-Event-ID).
        handlers.onStatus('reconnecting');
        return;
      }
      // EventSource gives up for good on a non-200 answer (e.g. the proxy while the platform restarts).
      es.close();
      if (source === es) source = null;
      if (attempts < MAX_RECONNECT_ATTEMPTS) {
        attempts += 1;
        handlers.onStatus('reconnecting');
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          connect();
        }, RECONNECT_BASE_MS * attempts);
      } else {
        handlers.onStatus('offline');
      }
    };
    es.addEventListener('ready', (event) => {
      attempts = 0;
      const data = parseEventData(event) as { replayed?: number } | null;
      const replayed = typeof data?.replayed === 'number' ? data.replayed : 0;
      const reconnected = dropped;
      dropped = false;
      handlers.onReady(replayed, reconnected);
      handlers.onStatus('live');
    });
    for (const name of ['notification', 'logbook', 'revoked']) {
      es.addEventListener(name, (event) => {
        const id = (event as MessageEvent<string>).lastEventId;
        if (id && /^\d+$/.test(id)) lastId = id;
        if (handlers.onEvent(name, parseEventData(event)) === 'close') stop();
      });
    }
  };

  connect();
  return stop;
}

// ---------------------------------------------------------------------------
// Provider — follows the signed-in user's notification stream for the shell
// ---------------------------------------------------------------------------

interface LiveContextValue {
  status: LiveStatus;
}

const LiveContext = createContext<LiveContextValue | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const { session, activeOrg } = useAuth();
  const { bump } = useRevision();
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const orgRef = useRef<string | null>(activeOrg?.id ?? null);
  orgRef.current = activeOrg?.id ?? null;
  const hasSession = Boolean(session);

  const bumpTimer = useRef<number | null>(null);
  const scheduleBump = useCallback(() => {
    if (bumpTimer.current !== null) return;
    bumpTimer.current = window.setTimeout(() => {
      bumpTimer.current = null;
      bump();
    }, 120);
  }, [bump]);

  useEffect(() => {
    if (!hasSession || typeof EventSource === 'undefined') return;
    setStatus('connecting');
    const close = openEventStream(api.notificationStreamUrl(), {
      onStatus: setStatus,
      onReady: (replayed, reconnected) => {
        // Realtime is an enhancement: after any reconnect, refetch what may have been missed.
        if (reconnected || replayed > 0) scheduleBump();
      },
      onEvent: (name, data) => {
        if (name !== 'notification') return;
        const n = (data as { notification?: NotificationItem } | null)?.notification;
        if (n && n.orgId === orgRef.current) scheduleBump();
      },
    });
    return () => {
      close();
      if (bumpTimer.current !== null) {
        window.clearTimeout(bumpTimer.current);
        bumpTimer.current = null;
      }
    };
  }, [hasSession, scheduleBump]);

  const value = useMemo<LiveContextValue>(() => ({ status }), [status]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveContextValue {
  const value = useContext(LiveContext);
  if (!value) throw new Error('useLive must be used inside LiveProvider');
  return value;
}

// ---------------------------------------------------------------------------
// Yard stream — live Logbook events for one Yard screen
// ---------------------------------------------------------------------------

/**
 * Follow one Yard's Logbook over SSE. `onActivity` is called (debounced) when
 * new events land, and once after a reconnect so the screen refetches whatever
 * it missed while the stream was down. The hook never throws: if the stream is
 * refused or unavailable the screen keeps working from its normal fetches.
 */
export function useYardStream(yardId: string | null | undefined, onActivity: () => void): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const onActivityRef = useRef(onActivity);
  onActivityRef.current = onActivity;

  useEffect(() => {
    if (!yardId || typeof EventSource === 'undefined') return;
    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        onActivityRef.current();
      }, 150);
    };
    setStatus('connecting');
    const close = openEventStream(api.yardStreamUrl(yardId), {
      onStatus: setStatus,
      onReady: (replayed, reconnected) => {
        if (reconnected || replayed > 0) schedule();
      },
      onEvent: (name) => {
        if (name === 'logbook') {
          schedule();
          return;
        }
        if (name === 'revoked') {
          setStatus('offline');
          schedule();
          return 'close';
        }
      },
    });
    return () => {
      close();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [yardId]);

  return status;
}
