import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { describeEvent, errorMeta, type Tone } from '../../lib/describe.ts';
import { formatDate, formatDateTime, formatTime } from '../../lib/format.ts';
import type { LogbookEvent, Member } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useRevision } from '../../state/revision.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { cn } from '../../components/ui/cn.ts';

const PAGE_SIZE = 50;

const DOT: Record<Tone, string> = {
  neutral: 'bg-fg-subtle',
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

export function LogbookTab({ yardId, members }: { yardId: string; members: Member[] }) {
  const { session } = useAuth();
  const { revision } = useRevision();
  const toast = useToast();
  const userId = session?.user.id ?? null;

  const [events, setEvents] = useState<LogbookEvent[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const seq = useRef(0);

  const loadFirst = useCallback(() => {
    if (!userId) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    api
      .listLogbook(yardId, { limit: PAGE_SIZE })
      .then((page) => {
        if (mine !== seq.current) return;
        setEvents(page.events);
        setNextBefore(page.nextBefore);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (mine !== seq.current) return;
        setError(toApiError(err));
        setLoading(false);
      });
  }, [userId, yardId]);

  useEffect(() => {
    loadFirst();
    return () => {
      seq.current += 1;
    };
  }, [loadFirst, revision]);

  async function loadMore() {
    if (nextBefore === null || loadingMore) return;
    const mine = seq.current;
    setLoadingMore(true);
    try {
      const page = await api.listLogbook(yardId, { limit: PAGE_SIZE, before: nextBefore });
      if (mine !== seq.current) return;
      setEvents((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...page.events.filter((e) => !seen.has(e.id))];
      });
      setNextBefore(page.nextBefore);
    } catch (err) {
      const e = toApiError(err);
      toast.error('Couldn’t load older entries', e.message, errorMeta(e));
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading && events.length === 0) {
    return (
      <div className="space-y-4" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="mt-1.5 size-2 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error && events.length === 0) {
    return <ErrorState error={error} onRetry={loadFirst} />;
  }

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<BookOpen />}
        title="Nothing in the logbook yet"
        description="Yard activity — deliverables, agent runs, approvals, evidence and status changes — is recorded here as it happens."
      />
    );
  }

  const groups = groupByDay(events);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-fg-muted">Every recorded action in this yard, newest first.</p>
        <Button variant="ghost" size="sm" icon={<RefreshCw />} loading={loading} onClick={loadFirst}>
          Refresh
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-[12px] text-danger">
          Showing the last loaded entries — refresh failed: {error.message}
        </p>
      )}

      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label}>
            <h3 className="mono-label mb-3 text-fg-subtle">{g.label}</h3>
            <ol className="ml-[5px] space-y-0 border-l border-line">
              {g.items.map((ev) => (
                <LogbookRow key={ev.id} event={ev} members={members} />
              ))}
            </ol>
          </section>
        ))}
      </div>

      <div className="flex justify-center pt-1">
        {nextBefore !== null ? (
          <Button variant="secondary" size="sm" loading={loadingMore} onClick={loadMore}>
            {loadingMore ? 'Loading…' : 'Load older entries'}
          </Button>
        ) : (
          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-fg-subtle">
            Beginning of this yard’s history
          </p>
        )}
      </div>
    </div>
  );
}

function LogbookRow({ event, members }: { event: LogbookEvent; members: Member[] }) {
  const d = describeEvent(event);
  return (
    <li className="relative pb-4 pl-5 last:pb-0">
      <span
        aria-hidden="true"
        className={cn('absolute -left-[4.5px] top-[5px] size-2 rounded-full ring-4 ring-ink', DOT[d.tone])}
      />
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className={cn('text-[13px] font-medium leading-snug', d.tone === 'danger' ? 'text-danger' : 'text-fg')}>
          {d.title}
        </p>
        <time
          className="shrink-0 font-mono text-[10.5px] text-fg-subtle"
          dateTime={event.createdAt}
          title={formatDateTime(event.createdAt)}
        >
          {formatTime(event.createdAt)}
        </time>
      </div>
      {d.detail && <p className="mt-0.5 break-words text-[12.5px] leading-relaxed text-fg-muted">{d.detail}</p>}
      <p className="mt-0.5 text-[11.5px] text-fg-subtle">{actorLabel(event, members)}</p>
    </li>
  );
}

function actorLabel(event: LogbookEvent, members: Member[]): string {
  if (event.actorAgentSlug) return `${event.actorAgentSlug} · agent`;
  if (event.actorUserId) {
    const member = members.find((m) => m.userId === event.actorUserId);
    return member ? member.name : 'A member';
  }
  return 'System';
}

interface DayGroup {
  key: string;
  label: string;
  items: LogbookEvent[];
}

function groupByDay(events: LogbookEvent[]): DayGroup[] {
  const now = new Date();
  const todayKey = now.toDateString();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toDateString();
  const groups: DayGroup[] = [];
  for (const ev of events) {
    const date = new Date(ev.createdAt);
    const key = Number.isNaN(date.getTime()) ? 'unknown' : date.toDateString();
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label =
        key === todayKey ? 'Today' : key === yesterday ? 'Yesterday' : Number.isNaN(date.getTime()) ? 'Undated' : formatDate(ev.createdAt);
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(ev);
  }
  return groups;
}
