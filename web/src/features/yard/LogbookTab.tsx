import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { errorMeta } from '../../lib/describe.ts';
import type { LogbookEvent, Member } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useRevision } from '../../state/revision.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, ErrorState } from '../../components/ui/States.tsx';
import { Timeline, TimelineSkeleton } from '../logbook/Timeline.tsx';

const PAGE_SIZE = 50;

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

  if (loading && events.length === 0) return <TimelineSkeleton />;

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

      <Timeline events={events} members={members} />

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
