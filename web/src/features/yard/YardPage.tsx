import { useCallback, useState } from 'react';
import { ChevronRight, Plus, Sparkles } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { errorMeta, errorTitle, momentumTone } from '../../lib/describe.ts';
import {
  roleAtLeast,
  type Deliverable,
  type DeliverablesPage,
  type Momentum,
  type OrgRole,
} from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { LiveIndicator, useYardStream } from '../../state/live.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { Link, useQueryParam, useRouter } from '../../state/router.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { ReadinessChip } from '../../components/ui/Badge.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { Tabs, type TabItem } from '../../components/ui/Tabs.tsx';
import { ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { DeliverablesTab } from './DeliverablesTab.tsx';
import { YardControls } from './YardControls.tsx';
import { ApprovalsTab } from './ApprovalsTab.tsx';
import { EvidenceTab } from './EvidenceTab.tsx';
import { LogbookTab } from './LogbookTab.tsx';
import { ThreadsTab } from './ThreadsTab.tsx';
import { DocumentsTab } from './DocumentsTab.tsx';
import { DecisionsTab } from './DecisionsTab.tsx';
import { ReviewsTab } from './ReviewsTab.tsx';
import { HandoverTab } from './HandoverTab.tsx';
import { AllocationTab } from './AllocationTab.tsx';
import { AgentsTab } from './AgentsTab.tsx';
import { EvaluationsTab } from './EvaluationsTab.tsx';
import { RepositoryTab } from './RepositoryTab.tsx';
import { NewDeliverableDialog } from './NewDeliverableDialog.tsx';
import { DraftWithAiDialog } from './DraftWithAiDialog.tsx';
import type { Approval, Evidence, Member } from '../../lib/types.ts';

export type YardTab =
  | 'deliverables'
  | 'approvals'
  | 'evidence'
  | 'repository'
  | 'threads'
  | 'documents'
  | 'decisions'
  | 'reviews'
  | 'handover'
  | 'allocation'
  | 'agents'
  | 'evaluations'
  | 'logbook';
const TABS: readonly YardTab[] = [
  'deliverables',
  'approvals',
  'evidence',
  'repository',
  'threads',
  'documents',
  'decisions',
  'reviews',
  'handover',
  'allocation',
  'agents',
  'evaluations',
  'logbook',
];

function normalizeTab(value: string | null): YardTab {
  return TABS.includes(value as YardTab) ? (value as YardTab) : 'deliverables';
}

export function YardPage({ yardId }: { yardId: string }) {
  const { activeOrg, session } = useAuth();
  const { bump } = useRevision();
  const { navigate } = useRouter();
  const toast = useToast();
  const rawTab = useQueryParam('tab');
  const tab = normalizeTab(rawTab);

  const orgId = activeOrg?.id ?? '';
  const role: OrgRole = activeOrg?.role ?? 'reviewer';
  const canBuild = roleAtLeast(role, 'builder');
  const canAdmin = roleAtLeast(role, 'admin');

  const detail = useResource(`yard:${yardId}`, () => api.yardDetail(yardId));
  const evidenceRes = useResource(`evidence:${yardId}`, () => api.listEvidence(yardId));
  const approvalsRes = useResource(`approvals:${orgId}:${yardId}`, () => api.listApprovals(orgId, { yardId }));
  const membersRes = useResource(`members:${orgId}`, () => api.listMembers(orgId));
  const agentsRes = useResource('agents', () => api.listAgents());
  const installsRes = useResource(`agent-installs:${yardId}`, () => api.listAgentInstalls(yardId));
  const evaluationsRes = useResource(`evaluations:${orgId}:${yardId}`, () => api.listEvaluations(orgId, { yardId }));
  const providersRes = useResource('providers', () => api.listProviders());
  const repositoryRes = useResource(`repository:${yardId}`, () => api.getRepository(yardId));
  const repository = repositoryRes.data?.connection ?? null;
  const repoContextRes = useResource(repository ? `repository-context:${yardId}:${repository.id}` : null, () =>
    api.getRepositoryContext(yardId)
  );
  const metaRes = useResource('meta', () => api.meta());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newDeliverableOpen, setNewDeliverableOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [extra, setExtra] = useState<Deliverable[]>([]);
  const [nextAfter, setNextAfter] = useState<number | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);

  const { reload: reloadDetail, setData: setDetail } = detail;
  const { reload: reloadEvidence } = evidenceRes;
  const { reload: reloadApprovals } = approvalsRes;
  const { reload: reloadInstalls } = installsRes;
  const { reload: reloadEvaluations } = evaluationsRes;
  const { reload: reloadRepository } = repositoryRes;

  /** Refetch everything the yard screen shows, and tell the shell its counts changed. */
  const refresh = useCallback(() => {
    setExtra([]);
    setNextAfter(undefined);
    reloadDetail();
    reloadEvidence();
    reloadApprovals();
    reloadInstalls();
    reloadEvaluations();
    reloadRepository();
    bump();
  }, [reloadDetail, reloadEvidence, reloadApprovals, reloadInstalls, reloadEvaluations, reloadRepository, bump]);

  // Live Logbook events for this Yard (`OD-40`, `OD-87`): refresh without a reload.
  const liveStatus = useYardStream(yardId, refresh);

  const patchDeliverable = useCallback(
    (updated: Deliverable) => {
      setExtra((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setDetail((prev) =>
        prev ? { ...prev, deliverables: prev.deliverables.map((d) => (d.id === updated.id ? updated : d)) } : prev
      );
    },
    [setDetail]
  );

  async function loadMore() {
    if (loadingMore || !detail.data) return;
    const basePage = detail.data.deliverablesPage;
    const cursor = nextAfter === undefined ? basePage.nextAfter : nextAfter;
    if (cursor === null) return;
    setLoadingMore(true);
    try {
      const more = await api.yardDetail(yardId, { limit: basePage.limit, after: cursor });
      setExtra((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...more.deliverables.filter((d) => !seen.has(d.id))];
      });
      setNextAfter(more.deliverablesPage.nextAfter);
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      setLoadingMore(false);
    }
  }

  function setTab(next: YardTab) {
    navigate(`/app/yards/${yardId}${next === 'deliverables' ? '' : `?tab=${next}`}`, { replace: true });
  }

  if (detail.error && !detail.data) {
    return (
      <div className="space-y-5">
        <Breadcrumb name="Yard" />
        <ErrorState error={detail.error as ApiError} onRetry={detail.reload} />
      </div>
    );
  }

  if (!detail.data) {
    return (
      <div className="space-y-6" aria-hidden="true">
        <Skeleton className="h-3.5 w-32" />
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </div>
        <div className="rounded-[10px] border border-line bg-surface p-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-9 w-36" />
          <Skeleton className="mt-4 h-1.5 w-full rounded-full" />
        </div>
        <Skeleton className="h-10 w-full" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)]">
          <div className="space-y-2">
            <Skeleton className="h-[86px] w-full" />
            <Skeleton className="h-[86px] w-full" />
          </div>
          <Skeleton className="h-[320px] w-full" />
        </div>
      </div>
    );
  }

  const { yard, momentum, deliverablesPage, archivedDeliverables, archivedDeliverablesTotal } = detail.data;
  const deliverables = extra.length > 0 ? [...detail.data.deliverables, ...extra] : detail.data.deliverables;
  const effectiveNext = nextAfter === undefined ? deliverablesPage.nextAfter : nextAfter;
  const page: DeliverablesPage = {
    ...deliverablesPage,
    returned: deliverables.length,
    nextAfter: effectiveNext,
  };
  const yardArchived = yard.archivedAt !== null;
  const canCreate = canBuild && !yardArchived;
  const createTitle = yardArchived
    ? 'Restore the yard to make changes'
    : !canBuild
      ? 'Requires the builder role or above'
      : undefined;
  const evidence: Evidence[] = evidenceRes.data?.evidence ?? [];
  const approvals: Approval[] = approvalsRes.data?.approvals ?? [];
  const members: Member[] = membersRes.data?.members ?? [];
  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;
  const agents = agentsRes.data?.agents ?? [];
  const installs = installsRes.data?.installs ?? [];
  const installedSlugs = new Set(installs.map((i) => i.agentSlug));
  // Only approved agents installed in this Yard can be picked to act here (M3.4, OD-43).
  const installedAgents = agents.filter((a) => installedSlugs.has(a.slug) && a.reviewStatus === 'approved');
  const aiAvailable = metaRes.data?.capabilities.ai.available ?? true;
  const evaluations = evaluationsRes.data?.evaluations ?? [];
  const evaluationSummary = evaluationsRes.data?.summary ?? [];

  const allDeliverables = [...deliverables, ...archivedDeliverables];
  const currentUserId = session?.user.id ?? '';
  const tabItems: TabItem<YardTab>[] = [
    { id: 'deliverables', label: 'Deliverables', count: momentum.totalDeliverables },
    { id: 'approvals', label: 'Approvals', count: pendingApprovals, countTone: 'warn' },
    { id: 'evidence', label: 'Evidence', count: evidence.length },
    { id: 'repository', label: 'Repository', count: repository ? repository.files.length : undefined },
    { id: 'threads', label: 'Threads' },
    { id: 'documents', label: 'Documents' },
    { id: 'decisions', label: 'Decisions' },
    { id: 'reviews', label: 'Reviews' },
    { id: 'handover', label: 'Handover' },
    { id: 'allocation', label: 'Allocation' },
    { id: 'agents', label: 'Agents', count: installs.length },
    { id: 'evaluations', label: 'Evaluations', count: evaluations.length },
    { id: 'logbook', label: 'Logbook' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Breadcrumb name={yard.name} />
          <LiveIndicator status={liveStatus} label={liveStatus === 'live' ? 'Live updates on' : undefined} />
        </div>
        <PageHeader
          className="mt-3"
          eyebrow={`Yard · /${yard.slug}`}
          title={yard.name}
          description={yard.productBrief || 'No product brief has been written for this yard yet.'}
          actions={
            <>
              <Button variant="secondary" icon={<Plus />} disabled={!canCreate} title={createTitle} onClick={() => setNewDeliverableOpen(true)}>
                New deliverable
              </Button>
              <Button variant="primary" icon={<Sparkles />} disabled={!canCreate} title={createTitle} onClick={() => setDraftOpen(true)}>
                Draft with AI
              </Button>
            </>
          }
        />
      </div>

      <YardControls
        yard={yard}
        canBuild={canBuild}
        canAdmin={canAdmin}
        onYardChange={(updated) =>
          setDetail((prev) => (prev ? { ...prev, yard: updated } : prev))
        }
        onChanged={refresh}
      />

      <MomentumStrip momentum={momentum} />

      <div>
        <Tabs label="Yard sections" items={tabItems} value={tab} onChange={setTab} />
        <div role="tabpanel" className="pt-5">
          {tab === 'deliverables' && (
            <DeliverablesTab
              yardId={yardId}
              deliverables={deliverables}
              archivedDeliverables={archivedDeliverables}
              archivedTotal={archivedDeliverablesTotal}
              page={page}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
              yardArchived={yardArchived}
              evidence={evidence}
              canBuild={canBuild}
              agents={installedAgents}
              aiAvailable={aiAvailable}
              members={members}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onLocalChange={patchDeliverable}
              onChanged={refresh}
              onOpenNew={() => setNewDeliverableOpen(true)}
              onOpenDraft={() => setDraftOpen(true)}
            />
          )}
          {tab === 'approvals' && (
            <ApprovalsTab
              approvals={approvals}
              loading={approvalsRes.loading && !approvalsRes.data}
              error={approvalsRes.error}
              onRetry={approvalsRes.reload}
              role={role}
              currentUserId={currentUserId}
              members={members}
              onChanged={refresh}
            />
          )}
          {tab === 'evidence' && (
            <EvidenceTab
              yardId={yardId}
              evidence={evidence}
              loading={evidenceRes.loading && !evidenceRes.data}
              error={evidenceRes.error}
              onRetry={evidenceRes.reload}
              role={role}
              canBuild={canBuild}
              deliverables={allDeliverables}
              onChanged={refresh}
            />
          )}
          {tab === 'repository' && (
            <RepositoryTab
              yardId={yardId}
              connection={repository}
              context={repoContextRes.data?.context ?? null}
              contextLoading={repoContextRes.loading && !repoContextRes.data}
              contextError={repoContextRes.error}
              loading={repositoryRes.loading && !repositoryRes.data}
              error={repositoryRes.error}
              onRetry={repositoryRes.reload}
              canAdmin={canAdmin}
              yardArchived={yardArchived}
              onChanged={refresh}
            />
          )}
          {tab === 'threads' && (
            <ThreadsTab
              yardId={yardId}
              canBuild={canBuild}
              yardArchived={yardArchived}
              members={members}
              deliverables={allDeliverables}
              currentUserId={currentUserId}
              onChanged={bump}
            />
          )}
          {tab === 'documents' && (
            <DocumentsTab yardId={yardId} canBuild={canBuild} yardArchived={yardArchived} members={members} onChanged={bump} />
          )}
          {tab === 'decisions' && (
            <DecisionsTab
              yardId={yardId}
              canBuild={canBuild}
              yardArchived={yardArchived}
              members={members}
              deliverables={allDeliverables}
              onChanged={bump}
            />
          )}
          {tab === 'reviews' && (
            <ReviewsTab
              yardId={yardId}
              role={role}
              canBuild={canBuild}
              yardArchived={yardArchived}
              members={members}
              deliverables={allDeliverables}
              currentUserId={currentUserId}
              onChanged={bump}
            />
          )}
          {tab === 'handover' && (
            <HandoverTab yardId={yardId} canBuild={canBuild} yardArchived={yardArchived} onChanged={bump} />
          )}
          {tab === 'allocation' && (
            <AllocationTab
              yardId={yardId}
              role={role}
              yardArchived={yardArchived}
              currentUserId={currentUserId}
              members={members}
              agents={agents}
              onChanged={bump}
            />
          )}
          {tab === 'agents' && (
            <AgentsTab
              yardId={yardId}
              agents={agents}
              installs={installs}
              loading={installsRes.loading && !installsRes.data}
              error={installsRes.error}
              onRetry={installsRes.reload}
              members={members}
              canAdmin={canAdmin}
              yardArchived={yardArchived}
              onChanged={refresh}
            />
          )}
          {tab === 'evaluations' && (
            <EvaluationsTab
              evaluations={evaluations}
              summary={evaluationSummary}
              loading={evaluationsRes.loading && !evaluationsRes.data}
              error={evaluationsRes.error}
              onRetry={evaluationsRes.reload}
              providers={providersRes.data}
              providersLoading={providersRes.loading && !providersRes.data}
              providersError={providersRes.error}
              onRetryProviders={providersRes.reload}
              agents={agents}
            />
          )}
          {tab === 'logbook' && <LogbookTab yardId={yardId} members={members} />}
        </div>
      </div>

      <NewDeliverableDialog
        open={newDeliverableOpen}
        onClose={() => setNewDeliverableOpen(false)}
        yardId={yardId}
        onCreated={(deliverable) => {
          setNewDeliverableOpen(false);
          setSelectedId(deliverable.id);
          setTab('deliverables');
          refresh();
        }}
      />
      <DraftWithAiDialog
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        yardId={yardId}
        agents={installedAgents.filter((a) => a.defaultMode === 'draft-deliverable')}
        aiAvailable={aiAvailable}
        onDrafted={() => {
          setDraftOpen(false);
          setTab('approvals');
          refresh();
        }}
        onCreateManually={() => {
          setDraftOpen(false);
          setNewDeliverableOpen(true);
        }}
      />
    </div>
  );
}

function Breadcrumb({ name }: { name: string }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px] text-fg-subtle">
      <Link to="/app" className="rounded-[3px] transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        Yards
      </Link>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate text-fg-muted" aria-current="page">
        {name}
      </span>
    </nav>
  );
}

function MomentumStrip({ momentum: m }: { momentum: Momentum }) {
  const tone = momentumTone(m.readinessTone);
  return (
    <section aria-label="Workspace momentum" className="rounded-[10px] border border-line bg-surface p-5 surface-sheen">
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mono-label text-fg-subtle">Momentum</span>
            <ReadinessChip label={m.readinessLabel} tone={m.readinessTone} />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="tabular text-[34px] font-bold leading-none tracking-[-0.04em] text-fg">{m.completionPct}%</span>
            <span className="text-[12.5px] text-fg-muted">
              {m.stepsDone} of {m.stepsTotal} steps complete
            </span>
          </div>
          <ProgressBar
            className="mt-3.5"
            value={m.completionPct}
            tone={tone}
            shimmer={m.totalDeliverables > 0 && m.completionPct === 100}
          />
          {m.totalDeliverables === 0 && (
            <p className="mt-2.5 text-[12px] text-fg-subtle">
              No deliverables yet — momentum starts when the first deliverable lands.
            </p>
          )}
        </div>

        <dl className="grid grid-cols-4 gap-3 sm:border-l sm:border-line sm:pl-5">
          <MomentumStat label="Verified" value={m.verifiedCount} active="text-ok" />
          <MomentumStat label="Checks" value={m.checksPassingCount} active="text-warn" />
          <MomentumStat label="In build" value={m.inBuildCount} active="text-warn" />
          <MomentumStat label="Scoped" value={m.scopedCount} active="text-fg-muted" />
        </dl>
      </div>
    </section>
  );
}

function MomentumStat({ label, value, active }: { label: string; value: number; active: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="mt-0.5 font-mono text-[10px] uppercase leading-4 tracking-[0.1em] text-fg-subtle">{label}</dt>
      <dd className={`tabular text-[19px] font-semibold leading-tight ${value > 0 ? active : 'text-fg-subtle'}`}>{value}</dd>
    </div>
  );
}
