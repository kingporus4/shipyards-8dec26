import { useCallback, useEffect, useRef, useState } from 'react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { errorMeta } from '../../lib/describe.ts';
import type { LogbookEvent, LogbookYardRef, OrgLogbookScope } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { useToast } from '../../state/toast.tsx';
import { OrgLogbookView } from './OrgLogbookView.tsx';

const PAGE_SIZE = 50;

export function OrgLogbookPage() {
  const { session, activeOrg } = useAuth();
  const { revision } = useRevision();
  const toast = useToast();
  const userId = session?.user.id ?? null;
  const orgId = activeOrg?.id ?? '';
  const orgName = activeOrg?.name ?? 'Workspace';

  const membersRes = useResource(orgId ? `members:${orgId}` : null, () => api.listMembers(orgId));

  const [scope, setScope] = useState<OrgLogbookScope>('all');
  const [events, setEvents] = useState<LogbookEvent[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [yards, setYards] = useState<LogbookYardRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const seq = useRef(0);
  const lastOrg = useRef(orgId);

  const loadFirst = useCallback(() => {
    if (!userId || !orgId) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    api
      .listOrgLogbook(orgId, { limit: PAGE_SIZE, scope })
      .then((page) => {
        if (mine !== seq.current) return;
        setEvents(page.events);
        setNextBefore(page.nextBefore);
        setYards(page.yards);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (mine !== seq.current) return;
        setError(toApiError(err));
        setLoading(false);
      });
  }, [userId, orgId, scope]);

  useEffect(() => {
    if (lastOrg.current !== orgId) {
      lastOrg.current = orgId;
      setEvents([]);
      setNextBefore(null);
      setYards([]);
      setError(null);
      setLoading(true);
    }
    loadFirst();
    return () => {
      seq.current += 1;
    };
  }, [loadFirst, revision, orgId]);

  function changeScope(next: OrgLogbookScope) {
    if (next === scope) return;
    seq.current += 1;
    setScope(next);
    setEvents([]);
    setNextBefore(null);
    setYards([]);
    setError(null);
    setLoading(true);
  }

  async function loadMore() {
    if (nextBefore === null || loadingMore || !orgId) return;
    const mine = seq.current;
    setLoadingMore(true);
    try {
      const page = await api.listOrgLogbook(orgId, { limit: PAGE_SIZE, before: nextBefore, scope });
      if (mine !== seq.current) return;
      setEvents((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...page.events.filter((e) => !seen.has(e.id))];
      });
      setYards((prev) => {
        const seen = new Set(prev.map((y) => y.id));
        return [...prev, ...page.yards.filter((y) => !seen.has(y.id))];
      });
      setNextBefore(page.nextBefore);
    } catch (err) {
      const e = toApiError(err);
      toast.error('Couldn’t load older entries', e.message, errorMeta(e));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <OrgLogbookView
      orgName={orgName}
      events={events}
      yards={yards}
      members={membersRes.data?.members ?? []}
      nextBefore={nextBefore}
      scope={scope}
      loading={loading}
      loadingMore={loadingMore}
      error={error}
      onScopeChange={changeScope}
      onLoadMore={() => void loadMore()}
      onRefresh={loadFirst}
    />
  );
}
