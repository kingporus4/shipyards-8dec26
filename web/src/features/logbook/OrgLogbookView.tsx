import { BookOpen, RefreshCw } from 'lucide-react';
import type { ApiError } from '../../lib/api.ts';
import { describeOrgEvent } from '../../lib/describe.ts';
import type { LogbookEvent, LogbookYardRef, Member, OrgLogbookScope } from '../../lib/types.ts';
import { Link } from '../../state/router.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { EmptyState, ErrorState } from '../../components/ui/States.tsx';
import { Tabs, type TabItem } from '../../components/ui/Tabs.tsx';
import { cn } from '../../components/ui/cn.ts';
import { Timeline, TimelineSkeleton } from './Timeline.tsx';

const SCOPE_TABS: ReadonlyArray<TabItem<OrgLogbookScope>> = [
  { id: 'all', label: 'Everything' },
  { id: 'organization', label: 'Organization' },
];

export interface OrgLogbookViewProps {
  orgName: string;
  events: LogbookEvent[];
  /** Yards referenced by the loaded pages, newest page first. */
  yards: LogbookYardRef[];
  members: Member[];
  nextBefore: number | null;
  scope: OrgLogbookScope;
  /** First page (initial load, scope change or refresh) is in flight. */
  loading: boolean;
  loadingMore: boolean;
  error: ApiError | null;
  onScopeChange(scope: OrgLogbookScope): void;
  onLoadMore(): void;
  onRefresh(): void;
}

/** The organization Logbook (`OD-37`) — pure view, rendered by `OrgLogbookPage`. */
export function OrgLogbookView({
  orgName,
  events,
  yards,
  members,
  nextBefore,
  scope,
  loading,
  loadingMore,
  error,
  onScopeChange,
  onLoadMore,
  onRefresh,
}: OrgLogbookViewProps) {
  const yardById = new Map(yards.map((y) => [y.id, y]));
  const orgOnly = scope === 'organization';
  const hasEvents = events.length > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={orgName}
        title="Logbook"
        description="Every recorded action across the organization — membership, yards, deliverables, agent runs, approvals and evidence — newest first."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw />}
            loading={loading && hasEvents}
            onClick={onRefresh}
          >
            Refresh
          </Button>
        }
      />

      <Tabs label="Logbook scope" items={SCOPE_TABS} value={scope} onChange={onScopeChange} />

      <p className="text-[12.5px] text-fg-muted">
        {orgOnly
          ? 'Organization-level events only — who joined the organization and role changes. Yard activity is under Everything and in each yard’s Logbook tab.'
          : 'Every recorded action in this organization, newest first. Open a yard’s name to read only its activity.'}
      </p>

      {error && hasEvents && (
        <p role="alert" className="text-[12px] text-danger">
          Showing the last loaded entries — refresh failed: {error.message}
        </p>
      )}

      {loading && !hasEvents ? (
        <TimelineSkeleton />
      ) : error && !hasEvents ? (
        <ErrorState error={error} onRetry={onRefresh} />
      ) : !hasEvents ? (
        <EmptyState
          icon={<BookOpen />}
          title={orgOnly ? 'No organization-level events yet' : 'Nothing in the logbook yet'}
          description={
            orgOnly
              ? 'Membership and organization changes are recorded here as they happen.'
              : 'Organization and yard activity is recorded here as it happens.'
          }
        />
      ) : (
        <>
          <Timeline
            events={events}
            members={members}
            describe={(e) => describeOrgEvent(e, members)}
            renderChip={(e) => <EventScopeChip yardId={e.yardId} yard={e.yardId ? yardById.get(e.yardId) : undefined} />}
          />
          <div className="flex justify-center pt-1">
            {nextBefore !== null ? (
              <Button variant="secondary" size="sm" loading={loadingMore} onClick={onLoadMore}>
                {loadingMore ? 'Loading…' : 'Load older entries'}
              </Button>
            ) : (
              <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-fg-subtle">
                Beginning of this organization’s history
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const CHIP_BASE =
  'inline-flex items-center gap-1 rounded-[4px] border border-line px-1.5 py-px font-mono text-[10.5px] font-medium leading-4';

function EventScopeChip({ yardId, yard }: { yardId: string | null; yard: LogbookYardRef | undefined }) {
  if (!yardId) {
    return <span className={cn(CHIP_BASE, 'bg-white/[0.03] text-fg-subtle')}>Organization</span>;
  }
  if (!yard) {
    return <span className={cn(CHIP_BASE, 'bg-white/[0.03] text-fg-subtle')}>Yard</span>;
  }
  const archived = yard.archivedAt !== null;
  return (
    <Link
      to={`/app/yards/${yard.id}?tab=logbook`}
      title={archived ? `Open ${yard.name} (archived) — read-only` : `Open ${yard.name}`}
      className={cn(
        CHIP_BASE,
        'text-fg-muted transition-colors hover:border-line-strong hover:bg-white/[0.06] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
      )}
    >
      {yard.name}
      {archived && <span className="text-fg-subtle">· archived</span>}
    </Link>
  );
}
