import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  History,
  Kanban,
  LayoutList,
  Loader2,
  Play,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  DeliverableReviewVerdict,
  PersonEntity,
  WorkflowStatus,
  YardWorkspace,
} from '../data/yardPipelineData';
import {
  buildYardDashboardSummary,
  filterDeliverablesForView,
  getNextDeliverableAction,
  isStageAiAssisted,
  type DeliverableFilterMode,
  type PipelinePhaseId,
  type StructuredCliEventKind,
} from '../utils/yardPipelineLogic';
import { VerificationStatus } from './VerificationStatus';
import { WorkflowPipeline } from './WorkflowPipeline';
import { WorkflowTimeline } from './WorkflowTimeline';
import { YardDeliverableInspector } from './YardDeliverableInspector';

export type DeliverablesViewMode = 'list' | 'board' | 'timeline';

interface YardDeliverablesViewProps {
  yard: YardWorkspace;
  people: PersonEntity[];
  actingPerson: PersonEntity;
  ciRunningId: string | null;
  notice: string | null;
  graduatedWorkflowIds: string[];
  selectedWorkflowId: string | null;
  onSelectWorkflowId: (id: string | null) => void;
  viewMode: DeliverablesViewMode;
  onViewModeChange: (mode: DeliverablesViewMode) => void;
  onOpenAssignModal: () => void;
  onOpenMilestonesTab: () => void;
  onInspectPerson: (personId: string) => void;
  onToggleStage: (workflowId: string, stageId: string) => void;
  onDelegateTask: (workflowId: string, assigneePersonId: string) => void;
  onAdvancePhase: (
    workflowId: string,
    targetPhase: PipelinePhaseId,
    review?: { rating?: 1 | 2 | 3 | 4 | 5; quote?: string }
  ) => void;
  onRunCiChecks: (workflowId: string) => void;
  onPushCommit: (workflowId: string, message: string) => { error?: string };
  onStructuredCliEvent: (
    workflowId: string,
    kind: StructuredCliEventKind
  ) => void;
  onFlagRegression: (workflowId: string, trigger: string) => { error?: string };
  onAddReviewNote: (
    workflowId: string,
    verdict: DeliverableReviewVerdict,
    note: string
  ) => { error?: string };
  onGraduateWorkflow: (workflowId: string) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

function statusColorClass(status: WorkflowStatus): string {
  switch (status) {
    case 'Verified':
      return 'text-[#34D399]';
    case 'Checks Passing':
      return 'text-[#FAFAFA]';
    case 'Executing':
      return 'text-[#F59E0B]';
    default:
      return 'text-[#A1A1AA]';
  }
}

export function YardDeliverablesView({
  yard,
  people,
  actingPerson,
  ciRunningId,
  notice,
  graduatedWorkflowIds,
  selectedWorkflowId,
  onSelectWorkflowId,
  viewMode,
  onViewModeChange,
  onOpenAssignModal,
  onOpenMilestonesTab,
  onInspectPerson,
  onToggleStage,
  onDelegateTask,
  onAdvancePhase,
  onRunCiChecks,
  onPushCommit,
  onStructuredCliEvent,
  onFlagRegression,
  onAddReviewNote,
  onGraduateWorkflow,
}: YardDeliverablesViewProps) {
  const [filterMode, setFilterMode] = useState<DeliverableFilterMode>('all');
  const [deliverableQuery, setDeliverableQuery] = useState('');
  const [drawerWorkflowId, setDrawerWorkflowId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(
    () => buildYardDashboardSummary(yard, actingPerson.id),
    [yard, actingPerson.id]
  );

  const visibleWorkflows = useMemo(
    () =>
      filterDeliverablesForView(
        yard.workflows,
        filterMode,
        actingPerson.id,
        deliverableQuery,
        people
      ),
    [yard.workflows, filterMode, actingPerson.id, deliverableQuery, people]
  );

  // Default first deliverable selected cleanly when workspace changes
  useEffect(() => {
    setDrawerWorkflowId(null);
    setDeliverableQuery('');
  }, [yard.id]);

  const activeSelectedWorkflow = useMemo(() => {
    if (selectedWorkflowId) {
      return (
        yard.workflows.find((w) => w.id === selectedWorkflowId) ??
        visibleWorkflows[0] ??
        null
      );
    }
    return visibleWorkflows[0] ?? null;
  }, [selectedWorkflowId, yard.workflows, visibleWorkflows]);

  useEffect(() => {
    if (viewMode !== 'list') return;
    function handleKeyNavigation(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;
      if (document.querySelector('[role="dialog"]')) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (visibleWorkflows.length === 0) return;

      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        const curIdx = visibleWorkflows.findIndex(
          (w) => w.id === activeSelectedWorkflow?.id
        );
        const nextIdx =
          curIdx < 0
            ? 0
            : Math.min(visibleWorkflows.length - 1, curIdx + 1);
        onSelectWorkflowId(visibleWorkflows[nextIdx].id);
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        const curIdx = visibleWorkflows.findIndex(
          (w) => w.id === activeSelectedWorkflow?.id
        );
        const prevIdx = curIdx <= 0 ? 0 : curIdx - 1;
        onSelectWorkflowId(visibleWorkflows[prevIdx].id);
      }
    }
    window.addEventListener('keydown', handleKeyNavigation);
    return () => window.removeEventListener('keydown', handleKeyNavigation);
  }, [
    viewMode,
    visibleWorkflows,
    activeSelectedWorkflow?.id,
    onSelectWorkflowId,
  ]);

  const drawerWorkflow = useMemo(
    () =>
      drawerWorkflowId
        ? yard.workflows.find((w) => w.id === drawerWorkflowId) ?? null
        : null,
    [drawerWorkflowId, yard.workflows]
  );

  const scopedCount = summary.activeTasks.filter(
    (w) => w.status === 'Scoped'
  ).length;
  const executingCount = summary.activeTasks.filter(
    (w) => w.status === 'Executing'
  ).length;
  const ciReadyCount = summary.activeTasks.filter(
    (w) => w.status === 'Checks Passing'
  ).length;

  const releasedUsd = yard.escrow
    ? yard.escrow.phases
        .filter((p) => p.state === 'Released')
        .reduce((acc, p) => acc + p.amountUsd, 0)
    : 0;

  return (
    <div data-testid="yard-dashboard" className="space-y-5">
      {/* 1. Clean 4-Cell Workspace Health Strip */}
      <section
        aria-label="Workspace summary metrics"
        className="grid divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            Open deliverables
          </div>
          <div className="font-mono-tabular mt-1 text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
            {summary.activeTasks.length}
          </div>
          <div className="font-mono-tabular mt-1 text-[10.5px] whitespace-nowrap text-[#71717A]">
            {scopedCount} scoped · {executingCount} active · {ciReadyCount} ready
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            CI verification
          </div>
          <div className="font-mono-tabular mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
              {summary.ciPassedCount}/{yard.workflows.length}
            </span>
            <span className="text-[11.5px] text-[#34D399]">green</span>
          </div>
          <div className="font-mono-tabular mt-1 text-[11px] text-[#71717A]">
            {summary.ciPendingCount === 0
              ? 'All test suites passing'
              : `${summary.ciPendingCount} awaiting CI gate`}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            Shipped releases
          </div>
          <div className="font-mono-tabular mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold tracking-tight text-[#34D399]">
              {summary.verifiedTasks.length}/{yard.workflows.length}
            </span>
            <span className="text-[11.5px] text-[#71717A]">verified</span>
          </div>
          <div className="font-mono-tabular mt-1 text-[11px] text-[#71717A]">
            {summary.myActiveTasks.length} assigned to{' '}
            {actingPerson.name.split(' ')[0]}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-[#A1A1AA]">
            <span>Milestones</span>
            <span className="font-mono-tabular text-[#34D399]">
              {summary.overallMilestonePct}%
            </span>
          </div>
          <div className="font-mono-tabular mt-1 text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
            {summary.completedMilestones}/{summary.milestones.length}
          </div>
          <div className="mt-2 h-[2px] w-full bg-white/[0.08]">
            <motion.div
              initial={false}
              animate={{ width: `${summary.overallMilestonePct}%` }}
              transition={{ duration: 0.25, ease: EASE_OUT }}
              className="h-full bg-[#10B981]"
            />
          </div>
        </div>
      </section>

      {/* 2. Optional Active Escrow Summary Strip */}
      {yard.escrow && (
        <div
          data-testid="yard-escrow-summary-bar"
          className="flex flex-wrap items-center justify-between gap-3 border border-white/[0.08] bg-[#0D0D10] px-4 py-2.5 text-[12px]"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#FAFAFA]">
              <ShieldCheck
                className="h-3.5 w-3.5 text-[#34D399]"
                aria-hidden="true"
              />
              3-Phase Escrow Active
            </span>
            <span className="font-mono-tabular text-[#A1A1AA]">
              ${releasedUsd.toLocaleString()}/$
              {yard.escrow.totalBudgetUsd.toLocaleString()} USD released
            </span>
            <span aria-hidden="true" className="text-[#52525B]">
              ·
            </span>
            <span
              className={`font-mono-tabular ${
                yard.escrow.sandboxHealth === 'Live 200 OK'
                  ? 'text-[#34D399]'
                  : 'text-[#F59E0B]'
              }`}
            >
              Staging:{' '}
              {yard.escrow.sandboxHealth === 'Demo Screenshot Ready'
                ? 'Build Snapshot Ready'
                : yard.escrow.sandboxHealth}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenMilestonesTab}
            className="inline-flex shrink-0 items-center gap-1 font-medium text-[#FAFAFA] hover:underline"
          >
            Manage custody &amp; staging
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 3. Unified Filter + View Switcher Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter deliverables"
          className="inline-flex flex-wrap border border-white/[0.08] bg-[#111114] p-0.5"
        >
          {(
            [
              { id: 'all', label: `All (${yard.workflows.length})` },
              {
                id: 'mine',
                label: `My tasks (${summary.myActiveTasks.length})`,
              },
              { id: 'ci-ready', label: `Ready (${ciReadyCount})` },
              {
                id: 'verified',
                label: `Verified (${summary.verifiedTasks.length})`,
              },
            ] as const
          ).map((item) => {
            const active = filterMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilterMode(item.id)}
                className={`h-7 px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#27272A] text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:w-[215px] sm:flex-none">
            <label htmlFor="deliverable-search" className="sr-only">
              Filter deliverables by title, branch, or owner
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]"
            />
            <input
              ref={searchInputRef}
              id="deliverable-search"
              type="text"
              inputMode="search"
              value={deliverableQuery}
              onChange={(e) => setDeliverableQuery(e.target.value)}
              placeholder="Filter deliverables…"
              className="h-8 w-full border border-white/[0.08] bg-[#111114] pr-8 pl-8 text-[12px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/[0.24] focus:outline-none"
            />
            {deliverableQuery ? (
              <button
                type="button"
                onClick={() => setDeliverableQuery('')}
                aria-label="Clear deliverable search"
                className="absolute top-1/2 right-1.5 grid h-5 w-5 -translate-y-1/2 place-items-center text-[#A1A1AA] hover:text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="font-mono-tabular pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 border border-white/[0.1] px-1 text-[10px] text-[#71717A] sm:inline"
              >
                /
              </kbd>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Deliverable layout view"
            className="inline-flex border border-white/[0.08] bg-[#111114] p-0.5"
          >
            {(
              [
                { id: 'list', label: 'List', Icon: LayoutList },
                { id: 'board', label: 'Board', Icon: Kanban },
                { id: 'timeline', label: 'Timeline', Icon: History },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onViewModeChange(id)}
                  className={`inline-flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[#27272A] text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenAssignModal}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New Deliverable
          </button>
        </div>
      </div>

      {notice && viewMode !== 'list' && (
        <p
          role="status"
          className={`text-[12.5px] font-medium ${
            notice.includes('blocked') ||
            notice.includes('Dispute') ||
            notice.includes('Regression')
              ? 'text-[#F59E0B]'
              : 'text-[#34D399]'
          }`}
        >
          {notice}
        </p>
      )}

      {/* 4A. LIST VIEW: Clean Scannable Master-Detail Split */}
      {viewMode === 'list' && (
        <div
          className={`grid items-start gap-5 ${
            activeSelectedWorkflow
              ? 'xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]'
              : 'grid-cols-1'
          }`}
        >
          <div className="min-w-0 border border-white/[0.08] bg-[#09090B]">
            {visibleWorkflows.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-[14px] text-[#A1A1AA]">
                  {deliverableQuery.trim()
                    ? `No deliverables matching “${deliverableQuery.trim()}”.`
                    : filterMode === 'mine'
                    ? `No open deliverables assigned to ${actingPerson.name}.`
                    : filterMode === 'ci-ready'
                    ? 'No deliverables waiting for owner sign-off.'
                    : filterMode === 'verified'
                    ? `No verified deliverables shipped in ${yard.name} yet.`
                    : `No deliverables scoped in ${yard.name} yet.`}
                </p>
                {deliverableQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => setDeliverableQuery('')}
                    className="mt-4 inline-flex h-8 items-center gap-1.5 border border-white/[0.14] bg-white/[0.04] px-3 text-[12.5px] font-medium text-[#FAFAFA] hover:bg-white/[0.08]"
                  >
                    Clear search
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAssignModal}
                    className="mt-4 inline-flex h-8 items-center gap-1.5 border border-white/[0.14] bg-white/[0.04] px-3 text-[12.5px] font-medium text-[#FAFAFA] hover:bg-white/[0.08]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Scope deliverable
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleWorkflows.map((wf) => {
                  const assignee = people.find(
                    (p) => p.id === wf.assigneePersonId
                  );
                  const isSelected = activeSelectedWorkflow?.id === wf.id;
                  const stagesDone = wf.stages.filter((s) => s.completed).length;
                  const isCiRunning = ciRunningId === wf.id;
                  const isGraduated = graduatedWorkflowIds.includes(
                    `grad-${yard.id}-${wf.id}`
                  );
                  const nextAction = getNextDeliverableAction(
                    wf,
                    isCiRunning,
                    isGraduated
                  );
                  const aiCount = wf.stages.filter((s) =>
                    isStageAiAssisted(s)
                  ).length;

                  return (
                    <div
                      key={wf.id}
                      data-testid={`dashboard-task-${wf.id}`}
                      className={`px-4 py-3.5 transition-colors sm:px-5 ${
                        isSelected
                          ? 'bg-[#121216]'
                          : 'bg-[#09090B] hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="space-y-2">
                        {/* Tier 1: Status · Assignee + CI Gate Pill */}
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onSelectWorkflowId(wf.id)}
                            className="min-w-0 flex-1 truncate text-left text-[11.5px] focus:outline-none"
                          >
                            <span
                              className={`font-semibold ${statusColorClass(
                                wf.status
                              )}`}
                            >
                              {wf.status}
                            </span>
                            <span
                              aria-hidden="true"
                              className="mx-1.5 text-[#52525B]"
                            >
                              ·
                            </span>
                            <span className="text-[#A1A1AA]">
                              {assignee?.name ?? 'Unassigned'} ({wf.assigneeRole})
                            </span>
                          </button>

                          <div className="shrink-0">
                            <VerificationStatus
                              workflow={wf}
                              isRunning={isCiRunning}
                            />
                          </div>
                        </div>

                        {/* Tier 2: Full-width Deliverable Title */}
                        <button
                          type="button"
                          onClick={() => onSelectWorkflowId(wf.id)}
                          className="block w-full text-left text-[14.5px] leading-snug font-semibold text-[#FAFAFA] transition-colors hover:text-white focus:outline-none"
                        >
                          {wf.title}
                        </button>

                        {/* Tier 3: Execution Telemetry + Single Next Action */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="font-mono-tabular flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#71717A]">
                            <span>
                              {stagesDone}/{wf.stages.length} steps
                            </span>
                            <span className="inline-flex items-center gap-1 text-[#A1A1AA]">
                              <Cpu className="h-3 w-3" aria-hidden="true" />
                              {aiCount} AI
                            </span>
                            <span>{wf.commits.length} commits</span>
                            <code className="truncate text-[#52525B]">
                              {wf.branchName}
                            </code>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {nextAction.kind === 'start-execution' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectWorkflowId(wf.id);
                                  onAdvancePhase(wf.id, 'ai-execution');
                                }}
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap border border-white/[0.16] bg-white/[0.06] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.3]"
                              >
                                {nextAction.label}
                              </button>
                            )}

                            {nextAction.kind === 'run-ci' && (
                              <button
                                type="button"
                                disabled={isCiRunning}
                                onClick={() => {
                                  onSelectWorkflowId(wf.id);
                                  onRunCiChecks(wf.id);
                                }}
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap border border-white/[0.16] bg-white/[0.06] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.3] disabled:opacity-50"
                              >
                                {isCiRunning ? (
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Play
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                {nextAction.label}
                              </button>
                            )}

                            {nextAction.kind === 'verify-ship' &&
                              (isSelected ? (
                                <span className="font-mono-tabular whitespace-nowrap text-[11px] font-medium text-[#34D399]">
                                  Ready in panel →
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onSelectWorkflowId(wf.id)}
                                  className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap bg-[#FAFAFA] px-2.5 text-[11.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                                >
                                  <ShieldCheck
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  {nextAction.label}
                                </button>
                              ))}

                            {nextAction.kind === 'graduate' && (
                              <button
                                type="button"
                                onClick={() => onGraduateWorkflow(wf.id)}
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap border border-white/[0.14] bg-white/[0.04] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.28]"
                              >
                                <CheckCircle2
                                  className="h-3 w-3 text-[#34D399]"
                                  aria-hidden="true"
                                />
                                {nextAction.label}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="hidden items-center justify-between bg-[#0D0D10] px-4 py-2 text-[11px] text-[#71717A] xl:flex">
                  <span className="font-mono-tabular">
                    {visibleWorkflows.length} deliverables visible
                  </span>
                  <span className="font-mono-tabular">
                    J / K navigate · / filter · ⌘K commands
                  </span>
                </div>
              </div>
            )}
          </div>

          {activeSelectedWorkflow && (
            <div className="min-w-0">
              <YardDeliverableInspector
                yardName={yard.name}
                workflow={activeSelectedWorkflow}
                members={yard.members}
                people={people}
                isCiRunning={ciRunningId === activeSelectedWorkflow.id}
                isGraduated={graduatedWorkflowIds.includes(
                  `grad-${yard.id}-${activeSelectedWorkflow.id}`
                )}
                notice={notice}
                onInspectPerson={onInspectPerson}
                onToggleStage={onToggleStage}
                onDelegateTask={onDelegateTask}
                onAdvancePhase={onAdvancePhase}
                onRunCiChecks={onRunCiChecks}
                onPushCommit={onPushCommit}
                onStructuredCliEvent={onStructuredCliEvent}
                onFlagRegression={onFlagRegression}
                onAddReviewNote={onAddReviewNote}
                onGraduateWorkflow={onGraduateWorkflow}
              />
            </div>
          )}
        </div>
      )}

      {/* 4B. BOARD VIEW (4-Phase Kanban) */}
      {viewMode === 'board' && (
        <WorkflowPipeline
          workflows={visibleWorkflows}
          people={people}
          ciRunningId={ciRunningId}
          phaseNotice={null}
          onToggleStage={onToggleStage}
          onAdvancePhase={onAdvancePhase}
          onRunCiChecks={onRunCiChecks}
          onInspectWorkflow={(wfId) => setDrawerWorkflowId(wfId)}
          onOpenAssignModal={onOpenAssignModal}
        />
      )}

      {/* 4C. TIMELINE VIEW */}
      {viewMode === 'timeline' && (
        <WorkflowTimeline
          workflows={visibleWorkflows}
          people={people}
          ciRunningId={ciRunningId}
          phaseNotice={null}
          onAdvancePhase={onAdvancePhase}
          onRunCiChecks={onRunCiChecks}
          onInspectWorkflow={(wfId) => setDrawerWorkflowId(wfId)}
        />
      )}

      {/* Slide-over Inspector Drawer when inspecting from Board or Timeline */}
      {drawerWorkflow && viewMode !== 'list' && (
        <div
          className="fixed inset-0 z-[60] flex justify-end bg-black/70 backdrop-blur-xs"
          onClick={() => setDrawerWorkflowId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Inspect ${drawerWorkflow.title}`}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-[560px] overflow-y-auto border-l border-white/[0.1] bg-[#09090B] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0D0D10] px-5 py-3">
              <span className="font-mono-tabular text-[11.5px] text-[#A1A1AA]">
                {yard.name} · Deliverable Details
              </span>
              <button
                type="button"
                onClick={() => setDrawerWorkflowId(null)}
                aria-label="Close detail drawer"
                className="inline-flex h-7 items-center gap-1 border border-white/[0.12] px-2 text-[11.5px] text-[#D4D4D8] hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Close
              </button>
            </div>
            <div className="p-4">
              <YardDeliverableInspector
                yardName={yard.name}
                workflow={drawerWorkflow}
                members={yard.members}
                people={people}
                isCiRunning={ciRunningId === drawerWorkflow.id}
                isGraduated={graduatedWorkflowIds.includes(
                  `grad-${yard.id}-${drawerWorkflow.id}`
                )}
                notice={notice}
                onInspectPerson={onInspectPerson}
                onToggleStage={onToggleStage}
                onDelegateTask={onDelegateTask}
                onAdvancePhase={onAdvancePhase}
                onRunCiChecks={onRunCiChecks}
                onPushCommit={onPushCommit}
                onStructuredCliEvent={onStructuredCliEvent}
                onFlagRegression={onFlagRegression}
                onAddReviewNote={onAddReviewNote}
                onGraduateWorkflow={onGraduateWorkflow}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
