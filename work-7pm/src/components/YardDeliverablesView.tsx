import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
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
  type DeliverableFilterMode,
  type PipelinePhaseId,
  type StructuredCliEventKind,
} from '../utils/yardPipelineLogic';
import { MagneticButton } from './MagneticButton';
import {
  PRECISION_EASE,
  PRECISION_SPRING,
  PrecisionProgressBar,
} from './PrecisionPrimitives';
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
  onOpenAiStudio?: (workflowId: string) => void;
  onOpenWorkGraph?: (workflowId: string) => void;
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
  onOpenAiStudio,
  onOpenWorkGraph,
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

  useEffect(() => {
    setDrawerWorkflowId(null);
    setDeliverableQuery('');
  }, [yard.id]);

  const activeSelectedWorkflow = useMemo(() => {
    if (!selectedWorkflowId) return null;
    return yard.workflows.find((w) => w.id === selectedWorkflowId) ?? null;
  }, [selectedWorkflowId, yard.workflows]);

  const activeIndex = useMemo(() => {
    if (!activeSelectedWorkflow) return -1;
    return visibleWorkflows.findIndex(
      (w) => w.id === activeSelectedWorkflow.id
    );
  }, [visibleWorkflows, activeSelectedWorkflow]);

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
      if (e.key === 'Escape' && selectedWorkflowId) {
        e.preventDefault();
        onSelectWorkflowId(null);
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
    selectedWorkflowId,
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

  const ciReadyCount = summary.activeTasks.filter(
    (w) => w.status === 'Checks Passing'
  ).length;

  function humanStatusLabel(status: WorkflowStatus): string {
    switch (status) {
      case 'Verified':
        return 'Verified';
      case 'Checks Passing':
        return 'Ready for sign-off';
      case 'Executing':
        return 'In build';
      default:
        return 'Scoped';
    }
  }

  return (
    <div data-testid="yard-dashboard" className="space-y-4">
      <AnimatePresence mode="wait">
        {viewMode === 'list' && activeSelectedWorkflow ? (
          <motion.div
            key={`inspector-${activeSelectedWorkflow.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <button
                type="button"
                onClick={() => onSelectWorkflowId(null)}
                className="inline-flex h-8 items-center gap-1.5 text-[13px] font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
              >
                ← Back to all tasks ({yard.workflows.length})
              </button>

              {visibleWorkflows.length > 1 && activeIndex >= 0 && (
                <div className="font-mono-tabular flex items-center gap-2 text-[12px] text-[#71717A]">
                  <span>
                    Deliverable {activeIndex + 1} of {visibleWorkflows.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() =>
                      onSelectWorkflowId(visibleWorkflows[activeIndex - 1].id)
                    }
                    className="h-7 border border-white/[0.1] px-2.5 text-[#D4D4D8] transition-colors hover:border-white/[0.24] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= visibleWorkflows.length - 1}
                    onClick={() =>
                      onSelectWorkflowId(visibleWorkflows[activeIndex + 1].id)
                    }
                    className="h-7 border border-white/[0.1] px-2.5 text-[#D4D4D8] transition-colors hover:border-white/[0.24] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>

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
              onOpenAiStudio={onOpenAiStudio}
              onOpenWorkGraph={onOpenWorkGraph}
            />
          </motion.div>
        ) : (
          <motion.div
            key={`list-shell-${viewMode}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: EASE_OUT }}
            className="space-y-4"
          >
            {/* Architectural Action & View Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:w-[260px] sm:flex-none">
                  <label htmlFor="deliverable-search" className="sr-only">
                    Filter tasks by title, branch, or owner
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
                    placeholder="Filter tasks…"
                    className="h-8 w-full border border-white/[0.1] bg-[#0D0D10] pr-8 pl-8 text-[12.5px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/[0.26] focus:outline-none"
                  />
                  {deliverableQuery ? (
                    <button
                      type="button"
                      onClick={() => setDeliverableQuery('')}
                      aria-label="Clear task search"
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
                  className="inline-flex border border-white/[0.08] bg-[#0D0D10] p-0.5"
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
                        className={`relative inline-flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                          selected
                            ? 'font-semibold text-[#09090B]'
                            : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="deliverables-view-mode"
                            transition={PRECISION_SPRING}
                            aria-hidden="true"
                            className="absolute inset-0 bg-[#FAFAFA]"
                          />
                        )}
                        <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <MagneticButton
                type="button"
                onClick={onOpenAssignModal}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3.5 text-[12.5px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New task
              </MagneticButton>
            </div>

            {notice && (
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

            {/* 4A. LIST VIEW: ShipYards Contract Queue */}
            {viewMode === 'list' && (
              <div className="border border-white/[0.1] bg-[#09090B]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5">
                  <div
                    role="group"
                    aria-label="Filter deliverables"
                    className="flex flex-wrap items-center gap-1"
                  >
                    {(
                      [
                        { id: 'all', label: `All (${yard.workflows.length})` },
                        { id: 'ci-ready', label: `Ready (${ciReadyCount})` },
                        {
                          id: 'mine',
                          label: `Mine (${summary.myActiveTasks.length})`,
                        },
                        {
                          id: 'verified',
                          label: `Done (${summary.verifiedTasks.length})`,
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
                          className={`relative h-7 px-2.5 text-[12.5px] whitespace-nowrap transition-colors ${
                            active
                              ? 'font-semibold text-[#FAFAFA]'
                              : 'font-normal text-[#A1A1AA] hover:text-[#FAFAFA]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="deliverables-filter-tab"
                              transition={PRECISION_SPRING}
                              aria-hidden="true"
                              className="absolute inset-0 border border-white/[0.14] bg-[#16161B]"
                            />
                          )}
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="font-mono-tabular hidden text-[11px] text-[#71717A] sm:inline">
                    Spec · Build · Checks · Verify
                  </span>
                </div>

                {visibleWorkflows.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-[14px] text-[#A1A1AA]">
                      {deliverableQuery.trim()
                        ? `No tasks matching “${deliverableQuery.trim()}”.`
                        : filterMode === 'mine'
                        ? `No open tasks assigned to ${actingPerson.name}.`
                        : filterMode === 'ci-ready'
                        ? 'No tasks waiting for owner sign-off.'
                        : filterMode === 'verified'
                        ? `No completed deliverables in ${yard.name} yet.`
                        : `No tasks scoped in ${yard.name} yet.`}
                    </p>
                    {deliverableQuery.trim() ? (
                      <button
                        type="button"
                        onClick={() => setDeliverableQuery('')}
                        className="mt-4 inline-flex h-8 items-center gap-1.5 border border-white/[0.14] bg-white/[0.04] px-3 text-[12.5px] font-medium text-[#FAFAFA] hover:bg-white/[0.08]"
                      >
                        Clear filter
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenAssignModal}
                        className="mt-4 inline-flex h-8 items-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3.5 text-[12.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Create first task
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {visibleWorkflows.map((wf, idx) => {
                      const assignee = people.find(
                        (p) => p.id === wf.assigneePersonId
                      );
                      const stagesDone = wf.stages.filter((s) => s.completed).length;
                      const stagePct =
                        wf.stages.length > 0
                          ? Math.round((stagesDone / wf.stages.length) * 100)
                          : 0;
                      const isCiRunning = ciRunningId === wf.id;
                      const isGraduated = graduatedWorkflowIds.includes(
                        `grad-${yard.id}-${wf.id}`
                      );
                      const nextAction = getNextDeliverableAction(
                        wf,
                        isCiRunning,
                        isGraduated
                      );

                      return (
                        <motion.div
                          key={wf.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.24,
                            delay: Math.min(idx * 0.035, 0.2),
                            ease: PRECISION_EASE,
                          }}
                          data-testid={`dashboard-task-${wf.id}`}
                          className="group relative flex flex-col justify-between gap-3 px-4 py-4 transition-colors duration-150 hover:bg-[#0D0D10] sm:flex-row sm:items-center"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectWorkflowId(wf.id)}
                            className="flex w-full min-w-0 items-start gap-3 text-left focus:outline-none sm:flex-1"
                          >
                            <span className="mt-0.5 shrink-0">
                              {wf.status === 'Verified' ? (
                                <ShieldCheck
                                  className="h-4 w-4 text-[#34D399]"
                                  aria-hidden="true"
                                />
                              ) : wf.status === 'Checks Passing' ? (
                                <CheckCircle2
                                  className="h-4 w-4 text-[#34D399]"
                                  aria-hidden="true"
                                />
                              ) : wf.status === 'Executing' ? (
                                <Play
                                  className="h-4 w-4 text-[#F59E0B]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle
                                  className="h-4 w-4 text-[#52525B]"
                                  aria-hidden="true"
                                />
                              )}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-2.5">
                                <span className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#FAFAFA] transition-colors group-hover:text-white">
                                  {wf.title}
                                </span>
                                <span
                                  className={`font-mono-tabular text-[11.5px] font-medium ${statusColorClass(
                                    wf.status
                                  )}`}
                                >
                                  {humanStatusLabel(wf.status)}
                                </span>
                              </div>

                              <div className="font-mono-tabular mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-[#71717A]">
                                <code className="max-w-full truncate text-[#A1A1AA]">
                                  {wf.branchName}
                                </code>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
                                  <PrecisionProgressBar
                                    pct={stagePct}
                                    tone={
                                      wf.status === 'Verified' || stagePct === 100
                                        ? 'emerald'
                                        : wf.status === 'Executing'
                                        ? 'amber'
                                        : 'pearl'
                                    }
                                    heightClass="h-1"
                                    widthClass="w-12"
                                    className="shrink-0"
                                  />
                                  <span className="whitespace-nowrap">
                                    {stagesDone}/{wf.stages.length} steps
                                  </span>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {wf.commits.length} commit
                                  {wf.commits.length === 1 ? '' : 's'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {assignee?.name ?? 'Unassigned'} (
                                  {wf.assigneeRole})
                                </span>
                              </div>
                            </div>
                          </button>

                          <div className="flex shrink-0 flex-wrap items-center gap-2.5 pl-7 sm:flex-nowrap sm:gap-3 sm:pl-0">
                            <VerificationStatus
                              workflow={wf}
                              isRunning={isCiRunning}
                            />

                            {nextAction.kind === 'start-execution' && (
                              <button
                                type="button"
                                onClick={() => onAdvancePhase(wf.id, 'ai-execution')}
                                className="inline-flex h-7 shrink-0 items-center gap-1 border border-white/[0.16] bg-[#141418] px-2.5 text-[12px] font-medium whitespace-nowrap text-[#FAFAFA] transition-colors hover:border-white/[0.32]"
                              >
                                Start
                              </button>
                            )}

                            {nextAction.kind === 'run-ci' && (
                              <button
                                type="button"
                                disabled={isCiRunning}
                                onClick={() => onRunCiChecks(wf.id)}
                                className="inline-flex h-7 shrink-0 items-center gap-1 border border-[#FAFAFA] bg-[#FAFAFA] px-2.5 text-[12px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
                              >
                                {isCiRunning ? (
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Play className="h-3 w-3" aria-hidden="true" />
                                )}
                                Run checks
                              </button>
                            )}

                            {nextAction.kind === 'verify-ship' && (
                              <button
                                type="button"
                                onClick={() => onSelectWorkflowId(wf.id)}
                                className="inline-flex h-7 shrink-0 items-center gap-1 border border-[#FAFAFA] bg-[#FAFAFA] px-2.5 text-[12px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                              >
                                Review
                                <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                              </button>
                            )}

                            {nextAction.kind === 'graduate' && (
                              <button
                                type="button"
                                onClick={() => onGraduateWorkflow(wf.id)}
                                className="inline-flex h-7 shrink-0 items-center gap-1 border border-white/[0.16] bg-[#141418] px-2.5 text-[12px] font-medium whitespace-nowrap text-[#FAFAFA] transition-colors hover:border-white/[0.32]"
                              >
                                Publish
                              </button>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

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
          <AnimatePresence>
            {drawerWorkflow && viewMode !== 'list' && (
              <motion.div
                key="deliverable-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: PRECISION_EASE }}
                className="fixed inset-0 z-[60] flex justify-end bg-black/70 backdrop-blur-xs"
                onClick={() => setDrawerWorkflowId(null)}
              >
                <motion.div
                  key="deliverable-drawer-panel"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Inspect ${drawerWorkflow.title}`}
                  initial={{ x: '100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '100%' }}
                  transition={{ duration: 0.28, ease: PRECISION_EASE }}
                  onClick={(e) => e.stopPropagation()}
                  className="h-full w-full max-w-[780px] overflow-y-auto border-l border-white/[0.1] bg-[#09090B] shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0D0D10] px-5 py-3">
                    <span className="font-mono-tabular text-[12px] text-[#A1A1AA]">
                      {yard.name} · Deliverable contract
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
                  <div className="p-5">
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
                      onOpenAiStudio={(wfId) => {
                        setDrawerWorkflowId(null);
                        onOpenAiStudio?.(wfId);
                      }}
                      onOpenWorkGraph={(wfId) => {
                        setDrawerWorkflowId(null);
                        onOpenWorkGraph?.(wfId);
                      }}
                    />
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
    </div>
  );
}
