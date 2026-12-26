import { useCallback, useState } from 'react';
import { ChevronRight, Plus, Sparkles } from 'lucide-react';
import { api, type ApiError } from '../../lib/api.ts';
import { momentumTone } from '../../lib/describe.ts';
import { roleAtLeast, type Deliverable, type Momentum, type OrgRole } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useResource } from '../../state/resource.ts';
import { useRevision } from '../../state/revision.tsx';
import { Link, useQueryParam, useRouter } from '../../state/router.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { ReadinessChip } from '../../components/ui/Badge.tsx';
import { PageHeader } from '../../components/ui/PageHeader.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { Tabs, type TabItem } from '../../components/ui/Tabs.tsx';
import { ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { DeliverablesTab } from './DeliverablesTab.tsx';
import { ApprovalsTab } from './ApprovalsTab.tsx';
import { EvidenceTab } from './EvidenceTab.tsx';
import { LogbookTab } from './LogbookTab.tsx';
import { NewDeliverableDialog } from './NewDeliverableDialog.tsx';
import { DraftWithAiDialog } from './DraftWithAiDialog.tsx';
import type { Approval, Evidence, Member } from '../../lib/types.ts';

export type YardTab = 'deliverables' | 'approvals' | 'evidence' | 'logbook';
const TABS: readonly YardTab[] = ['deliverables', 'approvals', 'evidence', 'logbook'];

function normalizeTab(value: string | null): YardTab {
  return TABS.includes(value as YardTab) ? (value as YardTab) : 'deliverables';
}

export function YardPage({ yardId }: { yardId: string }) {
  const { session, activeOrg } = useAuth();
  const { bump } = useRevision();
  const { navigate } = useRouter();
  const rawTab = useQueryParam('tab');
  const tab = normalizeTab(rawTab);

  const token = session?.token ?? '';
  const orgId = activeOrg?.id ?? '';
  const role: OrgRole = activeOrg?.role ?? 'reviewer';
  const canBuild = roleAtLeast(role, 'builder');

  const detail = useResource(`yard:${yardId}`, (t) => api.yardDetail(t, yardId));
  const evidenceRes = useResource(`evidence:${yardId}`, (t) => api.listEvidence(t, yardId));
  const approvalsRes = useResource(`approvals:${orgId}:${yardId}`, (t) => api.listApprovals(t, orgId, { yardId }));
  const membersRes = useResource(`members:${orgId}`, (t) => api.listMembers(t, orgId));
  const agentsRes = useResource('agents', (t) => api.listAgents(t));
  const metaRes = useResource('meta', () => api.meta());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newDeliverableOpen, setNewDeliverableOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);

  const { reload: reloadDetail, setData: setDetail } = detail;
  const { reload: reloadEvidence } = evidenceRes;
  const { reload: reloadApprovals } = approvalsRes;

  /** Refetch everything the yard screen shows, and tell the shell its counts changed. */
  const refresh = useCallback(() => {
    reloadDetail();
    reloadEvidence();
    reloadApprovals();
    bump();
  }, [reloadDetail, reloadEvidence, reloadApprovals, bump]);

  const patchDeliverable = useCallback(
    (updated: Deliverable) => {
      setDetail((prev) =>
        prev ? { ...prev, deliverables: prev.deliverables.map((d) => (d.id === updated.id ? updated : d)) } : prev
      );
    },
    [setDetail]
  );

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

  const { yard, deliverables, momentum } = detail.data;
  const evidence: Evidence[] = evidenceRes.data?.evidence ?? [];
  const approvals: Approval[] = approvalsRes.data?.approvals ?? [];
  const members: Member[] = membersRes.data?.members ?? [];
  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;
  const agents = agentsRes.data?.agents ?? [];
  const aiAvailable = metaRes.data?.capabilities.ai.available ?? true;

  const tabItems: TabItem<YardTab>[] = [
    { id: 'deliverables', label: 'Deliverables', count: deliverables.length },
    { id: 'approvals', label: 'Approvals', count: pendingApprovals, countTone: 'warn' },
    { id: 'evidence', label: 'Evidence', count: evidence.length },
    { id: 'logbook', label: 'Logbook' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Breadcrumb name={yard.name} />
        <PageHeader
          className="mt-3"
          eyebrow={`Yard · /${yard.slug}`}
          title={yard.name}
          description={yard.productBrief || 'No product brief has been written for this yard yet.'}
          actions={
            <>
              <Button variant="secondary" icon={<Plus />} disabled={!canBuild} title={!canBuild ? 'Requires the builder role or above' : undefined} onClick={() => setNewDeliverableOpen(true)}>
                New deliverable
              </Button>
              <Button variant="primary" icon={<Sparkles />} disabled={!canBuild} title={!canBuild ? 'Requires the builder role or above' : undefined} onClick={() => setDraftOpen(true)}>
                Draft with AI
              </Button>
            </>
          }
        />
      </div>

      <MomentumStrip momentum={momentum} />

      <div>
        <Tabs label="Yard sections" items={tabItems} value={tab} onChange={setTab} />
        <div role="tabpanel" className="pt-5">
          {tab === 'deliverables' && (
            <DeliverablesTab
              yardId={yardId}
              deliverables={deliverables}
              evidence={evidence}
              canBuild={canBuild}
              agents={agents}
              aiAvailable={aiAvailable}
              token={token}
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
              token={token}
              members={members}
              onDecided={refresh}
            />
          )}
          {tab === 'evidence' && (
            <EvidenceTab
              yardId={yardId}
              evidence={evidence}
              loading={evidenceRes.loading && !evidenceRes.data}
              error={evidenceRes.error}
              onRetry={evidenceRes.reload}
              canBuild={canBuild}
              token={token}
              deliverables={deliverables}
              onChanged={refresh}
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
        agents={agents.filter((a) => a.defaultMode === 'draft-deliverable')}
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
          <MomentumStat label="Checks" value={m.checksPassingCount} active="text-ok" />
          <MomentumStat label="In build" value={m.inBuildCount} active="text-warn" />
          <MomentumStat label="Scoped" value={m.scopedCount} active="text-fg-muted" />
        </dl>
      </div>
    </section>
  );
}

function MomentumStat({ label, value, active }: { label: string; value: number; active: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="mt-0.5 font-mono text-[10px] uppercase leading-4 tracking-[0.1em] text-fg-subtle">{label}</dt>
      <dd className={`tabular text-[19px] font-semibold leading-tight ${value > 0 ? active : 'text-fg-subtle'}`}>{value}</dd>
    </div>
  );
}
