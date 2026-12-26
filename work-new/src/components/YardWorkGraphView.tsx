import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  GitBranch,
  Lock,
  Maximize2,
  Minus,
  Move,
  Plus,
  RotateCcw,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import type { PersonEntity, YardWorkspace } from '../data/yardPipelineData';
import {
  YARD_ROLES,
  type YardWorkspace as YardWorkspaceType,
} from '../data/yardPipelineData';
import {
  buildContextualWorkGraph,
  computeFitGraphViewport,
  computeWorkGraphMetrics,
  panGraphByDelta,
  zoomGraphAtPoint,
  type AddRoleDeliverableInput,
  type AddSubtaskStageInput,
  type GraphScopeMode,
  type GraphViewportTransform,
} from '../utils/workflowGraphLogic';
import { getNextDeliverableAction, type PipelinePhaseId, type YardRole } from '../utils/yardPipelineLogic';
import {
  AnimatedCounter,
  CaliperFrame,
  PRECISION_EASE,
  PRECISION_SPRING,
  PrecisionProgressBar,
} from './PrecisionPrimitives';

interface YardWorkGraphViewProps {
  yard: YardWorkspace;
  people: PersonEntity[];
  actingPerson: PersonEntity;
  actingRole: YardRole | null;
  ciRunningId: string | null;
  initialWorkflowId?: string | null;
  onToggleStage: (workflowId: string, stageId: string) => void;
  onRunCiChecks: (workflowId: string) => void;
  onAdvancePhase: (workflowId: string, targetPhase: PipelinePhaseId) => void;
  onAddSubtaskStage: (
    workflowId: string,
    input: AddSubtaskStageInput
  ) => { error?: string; stageId?: string };
  onAddRoleDeliverable: (
    input: AddRoleDeliverableInput
  ) => { error?: string; workflowId?: string };
  onInspectDeliverableInList: (workflowId: string) => void;
  onOpenAiStudio: (workflowId: string) => void;
}

function getDefaultFocusedRole(
  yard: YardWorkspaceType,
  actingRole: YardRole | null,
  initialWorkflowId: string | null
): YardRole {
  if (initialWorkflowId) {
    const initialWf = yard.workflows.find((w) => w.id === initialWorkflowId);
    if (initialWf) {
      return initialWf.assigneeRole;
    }
  }
  if (
    actingRole &&
    yard.workflows.some((wf) => wf.assigneeRole === actingRole)
  ) {
    return actingRole;
  }
  const activeWf =
    yard.workflows.find((w) => w.status === 'Executing') ??
    yard.workflows.find((w) => w.status === 'Checks Passing') ??
    yard.workflows[0];
  return activeWf?.assigneeRole ?? 'Frontend developer';
}

function shortRoleName(role: YardRole): string {
  switch (role) {
    case 'Founder / Product owner':
      return 'Founder';
    case 'Software architect':
      return 'Architect';
    case 'Frontend developer':
      return 'Frontend';
    case 'Backend developer':
      return 'Backend';
    default:
      return role;
  }
}

function statusTextColor(status: 'verified' | 'active' | 'pending'): string {
  if (status === 'verified') return 'text-[#34D399]';
  if (status === 'active') return 'text-[#F59E0B]';
  return 'text-[#A1A1AA]';
}

function edgeStrokeColor(tone: 'verified' | 'active' | 'pending'): string {
  if (tone === 'verified') return '#34D399';
  if (tone === 'active') return '#F59E0B';
  return 'rgba(255,255,255,0.18)';
}

export function YardWorkGraphView({
  yard,
  people,
  actingPerson,
  actingRole,
  ciRunningId,
  initialWorkflowId = null,
  onToggleStage,
  onRunCiChecks,
  onAdvancePhase,
  onAddSubtaskStage,
  onAddRoleDeliverable,
  onInspectDeliverableInList,
  onOpenAiStudio,
}: YardWorkGraphViewProps) {
  const [scopeMode, setScopeMode] = useState<GraphScopeMode>('snippet');
  const [focusedRole, setFocusedRole] = useState<YardRole>(() =>
    getDefaultFocusedRole(yard, actingRole, initialWorkflowId)
  );
  const [includeStageBranches, setIncludeStageBranches] = useState(true);
  const [viewport, setViewport] = useState<GraphViewportTransform>({
    x: 16,
    y: 16,
    scale: 0.9,
  });
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 560,
  });
  const [isPanning, setIsPanning] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    hasMoved: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  }>({
    active: false,
    hasMoved: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
  });
  const swallowNextClickRef = useRef(false);

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>(() => {
    if (initialWorkflowId) return initialWorkflowId;
    const defaultRole = getDefaultFocusedRole(yard, actingRole, initialWorkflowId);
    return (
      yard.workflows.find((w) => w.assigneeRole === defaultRole)?.id ??
      yard.workflows[0]?.id ??
      ''
    );
  });

  // Contextual sub-task form state
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskAiAssisted, setSubtaskAiAssisted] = useState(true);
  const [subtaskError, setSubtaskError] = useState<string | null>(null);
  const [graphNotice, setGraphNotice] = useState<string | null>(null);

  // Contextual new role branch form state
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [newBranchRole, setNewBranchRole] = useState<YardRole>('Frontend developer');
  const [newBranchTitle, setNewBranchTitle] = useState('');
  const [newBranchMilestoneId, setNewBranchMilestoneId] = useState<string>(
    () =>
      yard.milestones?.find((m) => m.status === 'In Progress')?.id ??
      yard.milestones?.[0]?.id ??
      ''
  );
  const [newBranchSubtasks, setNewBranchSubtasks] = useState('');
  const [newBranchError, setNewBranchError] = useState<string | null>(null);

  const metrics = useMemo(
    () => computeWorkGraphMetrics(yard, people),
    [yard, people]
  );

  const graph = useMemo(
    () =>
      buildContextualWorkGraph(yard, people, {
        scopeMode,
        focusedRole,
        includeStageBranches,
      }),
    [yard, people, scopeMode, focusedRole, includeStageBranches]
  );

  // Measure canvas viewport reliably
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const handleFitToView = useCallback(() => {
    const el = canvasRef.current;
    const rect = el?.getBoundingClientRect();
    const cw = rect && rect.width > 0 ? rect.width : canvasSize.width;
    const ch = rect && rect.height > 0 ? rect.height : canvasSize.height;
    setViewport(
      computeFitGraphViewport(graph.width, graph.height, cw, ch, 24)
    );
  }, [graph.width, graph.height, canvasSize.width, canvasSize.height]);

  const handleZoomStep = useCallback(
    (delta: number) => {
      const el = canvasRef.current;
      const rect = el?.getBoundingClientRect();
      const cw = rect && rect.width > 0 ? rect.width : canvasSize.width;
      const ch = rect && rect.height > 0 ? rect.height : canvasSize.height;
      setViewport((prev) =>
        zoomGraphAtPoint(prev, prev.scale + delta, cw / 2, ch / 2)
      );
    },
    [canvasSize.width, canvasSize.height]
  );

  const handleResetOneToOne = useCallback(() => {
    const el = canvasRef.current;
    const rect = el?.getBoundingClientRect();
    const cw = rect && rect.width > 0 ? rect.width : canvasSize.width;
    const centeredX = Math.max(16, Math.round((cw - graph.width) / 2));
    setViewport({ x: centeredX, y: 20, scale: 1 });
  }, [canvasSize.width, graph.width]);

  const handleNudgePan = useCallback(
    (dx: number, dy: number) => {
      setViewport((prev) =>
        panGraphByDelta(
          prev,
          dx,
          dy,
          graph.width,
          graph.height,
          canvasSize.width,
          canvasSize.height
        )
      );
    },
    [graph.width, graph.height, canvasSize.width, canvasSize.height]
  );

  // Auto-frame cleanly by width (min 78% scale so tall multi-lane trees remain crisp & pannable)
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const el = canvasRef.current;
      const rect = el?.getBoundingClientRect();
      const cw = rect && rect.width > 0 ? rect.width : canvasSize.width;
      const ch = rect && rect.height > 0 ? rect.height : canvasSize.height;
      if (graph.height <= ch - 32) {
        setViewport(
          computeFitGraphViewport(graph.width, graph.height, cw, ch, 24)
        );
      } else {
        const widthScale = Math.max(
          0.78,
          Math.min(0.92, (cw - 40) / Math.max(1, graph.width))
        );
        const scale = Number(widthScale.toFixed(3));
        const x = Math.round((cw - graph.width * scale) / 2);
        setViewport({ x, y: 14, scale });
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [
    yard.id,
    scopeMode,
    focusedRole,
    includeStageBranches,
    graph.width,
    graph.height,
    canvasSize.width,
    canvasSize.height,
  ]);

  // Smooth wheel zoom centered at cursor position (plus two-finger trackpad pan)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (!el) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchorX = e.clientX - rect.left;
      const anchorY = e.clientY - rect.top;

      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > 4) {
        setViewport((prev) =>
          panGraphByDelta(
            prev,
            -e.deltaX,
            -e.deltaY,
            graph.width,
            graph.height,
            rect.width,
            rect.height
          )
        );
        return;
      }

      const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;
      setViewport((prev) =>
        zoomGraphAtPoint(prev, prev.scale * zoomFactor, anchorX, anchorY)
      );
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [graph.width, graph.height]);

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      hasMoved: false,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: viewport.x,
      originY: viewport.y,
    };
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (!drag.hasMoved && Math.hypot(dx, dy) > 5) {
      drag.hasMoved = true;
      swallowNextClickRef.current = true;
      setIsPanning(true);
      try {
        canvasRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture edge cases
      }
    }

    if (drag.hasMoved) {
      setViewport((prev) => ({
        ...prev,
        ...panGraphByDelta(
          { ...prev, x: drag.originX, y: drag.originY },
          dx,
          dy,
          graph.width,
          graph.height,
          canvasSize.width,
          canvasSize.height
        ),
      }));
    }
  }

  function handleCanvasPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    drag.active = false;
    setIsPanning(false);
    if (drag.hasMoved) {
      window.setTimeout(() => {
        swallowNextClickRef.current = false;
      }, 40);
      try {
        if (canvasRef.current?.hasPointerCapture(e.pointerId)) {
          canvasRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
  }

  function handleCanvasClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (swallowNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      swallowNextClickRef.current = false;
    }
  }

  function handleCanvasKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.target !== canvasRef.current) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      handleZoomStep(0.15);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      handleZoomStep(-0.15);
    } else if (e.key === '0') {
      e.preventDefault();
      handleResetOneToOne();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      handleFitToView();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleNudgePan(72, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNudgePan(-72, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleNudgePan(0, 72);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleNudgePan(0, -72);
    }
  }

  const selectedWorkflow = useMemo(() => {
    const byId = yard.workflows.find((w) => w.id === selectedWorkflowId);
    if (byId) return byId;
    const firstVisibleNode = graph.nodes.find((n) => n.workflowId);
    return (
      yard.workflows.find((w) => w.id === firstVisibleNode?.workflowId) ??
      yard.workflows[0] ??
      null
    );
  }, [yard.workflows, selectedWorkflowId, graph.nodes]);

  const selectedOwner = selectedWorkflow
    ? people.find((p) => p.id === selectedWorkflow.assigneePersonId) ?? null
    : null;

  const nextAction = selectedWorkflow
    ? getNextDeliverableAction(selectedWorkflow)
    : null;

  const activeMilestone =
    metrics.milestoneSummaries.find((m) => m.status === 'In Progress') ??
    metrics.milestoneSummaries[0] ??
    null;

  function openBranchComposer(presetRole: YardRole) {
    setNewBranchRole(presetRole);
    setNewBranchTitle('');
    setNewBranchSubtasks('');
    setNewBranchMilestoneId(
      yard.milestones?.find((m) => m.status === 'In Progress')?.id ??
        yard.milestones?.[0]?.id ??
        ''
    );
    setNewBranchError(null);
    setBranchModalOpen(true);
  }

  function handleSelectRoleFocus(role: YardRole) {
    setFocusedRole(role);
    const matchingWf = yard.workflows.find((w) => w.assigneeRole === role);
    if (matchingWf) {
      setSelectedWorkflowId(matchingWf.id);
    }
    setGraphNotice(null);
  }

  function handleSubtaskSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedWorkflow) return;
    const res = onAddSubtaskStage(selectedWorkflow.id, {
      label: subtaskTitle,
      aiAssisted: subtaskAiAssisted,
    });
    if (res.error) {
      setSubtaskError(res.error);
      return;
    }
    setSubtaskTitle('');
    setSubtaskError(null);
    setGraphNotice(
      `Branched new step into "${selectedWorkflow.title}" (${selectedWorkflow.assigneeRole}).`
    );
  }

  function handleBranchCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const subtasks = newBranchSubtasks
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = onAddRoleDeliverable({
      title: newBranchTitle,
      role: newBranchRole,
      milestoneId: newBranchMilestoneId || undefined,
      subtasks: subtasks.length > 0 ? subtasks : undefined,
    });
    if (res.error || !res.workflowId) {
      setNewBranchError(res.error ?? 'Could not create branch.');
      return;
    }
    setFocusedRole(newBranchRole);
    setSelectedWorkflowId(res.workflowId);
    setBranchModalOpen(false);
    setGraphNotice(
      `Added contextual branch "${newBranchTitle.trim()}" to ${newBranchRole} lane.`
    );
  }

  if (yard.workflows.length === 0) {
    return (
      <div
        data-testid="yard-work-graph"
        className="border border-white/[0.08] bg-[#0D0D10] p-10 text-center"
      >
        <GitBranch
          className="mx-auto h-6 w-6 text-[#A1A1AA]"
          aria-hidden="true"
        />
        <h3 className="mt-3 text-[16px] font-semibold text-[#FAFAFA]">
          No active workflow branches in {yard.name} yet
        </h3>
        <p className="mx-auto mt-1.5 max-w-[460px] text-[13px] leading-relaxed text-[#A1A1AA]">
          Branch the first contextual role workflow below to visualize how work
          flows from milestone scope through sub-tasks and CI verification.
        </p>
        <button
          type="button"
          onClick={() => openBranchComposer('Frontend developer')}
          className="mt-5 inline-flex h-9 items-center gap-1.5 bg-[#FAFAFA] px-4 text-[12.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Branch First Workflow
        </button>
      </div>
    );
  }

  const verifiedMilestonesCount = metrics.milestoneSummaries.filter(
    (m) => m.status === 'Completed' || m.completionPct === 100
  ).length;

  return (
    <div data-testid="yard-work-graph" className="space-y-4">
      {/* 1. Real Growth & Remaining Work Summary Strip */}
      <section
        aria-label="Workflow completion and remaining progress"
        className="relative grid divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <CaliperFrame />
        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            Overall progress
          </div>
          <div className="font-mono-tabular mt-1 flex items-baseline gap-2">
            <AnimatedCounter
              value={metrics.stageCompletionPct}
              suffix="%"
              className="text-[22px] font-semibold tracking-tight text-[#34D399]"
            />
            <span className="text-[12px] text-[#71717A]">
              {metrics.completedStages}/{metrics.totalStages} steps done
            </span>
          </div>
          <PrecisionProgressBar
            pct={metrics.stageCompletionPct}
            tone="emerald"
            heightClass="h-1"
            className="mt-2"
          />
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            Remaining
          </div>
          <div className="font-mono-tabular mt-1 flex items-baseline gap-2">
            <AnimatedCounter
              value={metrics.remainingStages}
              suffix=" steps"
              className="text-[22px] font-semibold tracking-tight text-[#FAFAFA]"
            />
            <span className="text-[12px] text-[#71717A]">
              {metrics.remainingDeliverables} open task
              {metrics.remainingDeliverables === 1 ? '' : 's'}
            </span>
          </div>
          <div className="font-mono-tabular mt-1.5 text-[11px] text-[#71717A]">
            {metrics.verifiedDeliverables}/{metrics.totalDeliverables} done
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            Checks passing
          </div>
          <div className="font-mono-tabular mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
              <AnimatedCounter value={metrics.ciPassedCount} />/{metrics.totalDeliverables}
            </span>
            <span className="text-[12px] text-[#34D399]">passing</span>
          </div>
          <div className="font-mono-tabular mt-1.5 text-[11px] text-[#71717A]">
            {metrics.totalCommits} commits in {yard.name}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11.5px] font-medium text-[#A1A1AA]">
            Milestones
          </div>
          <div className="font-mono-tabular mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
              <AnimatedCounter value={verifiedMilestonesCount} />/{metrics.milestoneSummaries.length}
            </span>
            <span className="text-[12px] text-[#71717A]">complete</span>
          </div>
          <div className="font-mono-tabular mt-1.5 truncate text-[11px] text-[#71717A]">
            {activeMilestone
              ? `${activeMilestone.title} (${activeMilestone.completionPct}%)`
              : `${yard.domain} project`}
          </div>
        </div>
      </section>

      {/* 2. Top Graph Controls: Role Snippet vs Unlock Full Flowchart + Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border border-white/[0.08] bg-[#0D0D10] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Workflow graph scope mode"
            className="inline-flex border border-white/[0.08] bg-[#09090B] p-0.5"
          >
            <button
              type="button"
              aria-pressed={scopeMode === 'snippet'}
              data-testid="graph-mode-snippet"
              onClick={() => setScopeMode('snippet')}
              className={`relative inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                scopeMode === 'snippet'
                  ? 'font-semibold text-[#09090B]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {scopeMode === 'snippet' && (
                <motion.span
                  layoutId="graph-scope-pill"
                  transition={PRECISION_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#FAFAFA]"
                />
              )}
              <Lock className="relative z-10 h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="relative z-10">Role Snippet</span>
            </button>
            <button
              type="button"
              aria-pressed={scopeMode === 'full'}
              data-testid="graph-mode-full"
              onClick={() => setScopeMode('full')}
              className={`relative inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                scopeMode === 'full'
                  ? 'font-semibold text-[#09090B]'
                  : 'text-[#D4D4D8] hover:text-[#FAFAFA]'
              }`}
            >
              {scopeMode === 'full' && (
                <motion.span
                  layoutId="graph-scope-pill"
                  transition={PRECISION_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#34D399]"
                />
              )}
              <Unlock className="relative z-10 h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="relative z-10">Full Flowchart</span>
            </button>
          </div>

          {scopeMode === 'snippet' && (
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="graph-role-focus"
                className="sr-only"
              >
                Role
              </label>
              <select
                id="graph-role-focus"
                aria-label="Focus role snippet"
                value={graph.focusedRole ?? focusedRole}
                onChange={(e) =>
                  handleSelectRoleFocus(e.target.value as YardRole)
                }
                className="h-8 max-w-[168px] border border-white/[0.1] bg-[#09090B] pr-7 pl-2.5 text-[12px] font-medium text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
              >
                {metrics.roleSummaries
                  .filter((r) => r.deliverablesCount > 0)
                  .map((r) => (
                    <option key={r.role} value={r.role} className="bg-[#111114]">
                      {shortRoleName(r.role)} ({r.completedStages}/{r.totalStages})
                    </option>
                  ))}
              </select>
            </div>
          )}

          <button
            type="button"
            aria-pressed={includeStageBranches}
            onClick={() => setIncludeStageBranches((prev) => !prev)}
            className={`inline-flex h-8 shrink-0 items-center border px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
              includeStageBranches
                ? 'border-white/[0.2] bg-[#16161B] text-[#FAFAFA]'
                : 'border-white/[0.1] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            {includeStageBranches ? 'Steps: On' : 'Steps: Compact'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Graph zoom controls"
            className="inline-flex h-8 items-center border border-white/[0.1] bg-[#09090B]"
          >
            <button
              type="button"
              aria-label="Zoom out flowchart"
              onClick={() => handleZoomStep(-0.12)}
              className="grid h-full w-7 place-items-center text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              <Minus className="h-3 w-3" aria-hidden="true" />
            </button>
            <span
              data-testid="graph-zoom-readout"
              className="font-mono-tabular border-x border-white/[0.08] px-2 text-[11px] text-[#D4D4D8]"
            >
              {Math.round(viewport.scale * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in flowchart"
              onClick={() => handleZoomStep(0.12)}
              className="grid h-full w-7 place-items-center text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Fit flowchart to view"
              title="Fit full tree inside viewport"
              onClick={handleFitToView}
              className="font-mono-tabular h-full border-l border-white/[0.08] px-2 text-[10.5px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              Fit
            </button>
            <button
              type="button"
              aria-label="Reset zoom to 100%"
              title="Reset zoom to 100% and center"
              onClick={handleResetOneToOne}
              className="grid h-full w-7 place-items-center border-l border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            data-testid="graph-add-role-branch-btn"
            onClick={() =>
              openBranchComposer(graph.focusedRole ?? 'Frontend developer')
            }
            className="inline-flex h-8 shrink-0 items-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3 text-[12px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Add Branch
          </button>
        </div>
      </div>

      {/* 3. Role-by-Role Growth & Contextual Snippet Switcher */}
      <div
        aria-label="Per-role workflow growth"
        className="grid divide-y divide-white/[0.06] border border-white/[0.08] bg-[#0D0D10] sm:grid-cols-2 sm:divide-x lg:grid-cols-4"
      >
        {metrics.roleSummaries
          .filter((r) => r.deliverablesCount > 0)
          .map((roleItem) => {
            const isFocused =
              scopeMode === 'snippet' &&
              (graph.focusedRole ?? focusedRole) === roleItem.role;
            return (
              <div
                key={roleItem.role}
                className={`flex flex-col justify-between p-3.5 transition-colors ${
                  isFocused ? 'bg-[#16161B]' : 'bg-[#0D0D10]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('snippet');
                      handleSelectRoleFocus(roleItem.role);
                    }}
                    className="min-w-0 text-left"
                  >
                    <div className="truncate text-[12.5px] font-semibold text-[#FAFAFA] hover:underline">
                      {shortRoleName(roleItem.role)}
                    </div>
                    <div className="font-mono-tabular truncate text-[11px] text-[#71717A]">
                      {roleItem.members.map((m) => m.name).join(', ') || roleItem.role}
                    </div>
                  </button>

                  <AnimatedCounter
                    value={roleItem.completionPct}
                    suffix="%"
                    className="shrink-0 text-[12px] font-semibold text-[#34D399]"
                  />
                </div>

                <div className="mt-2.5">
                  <PrecisionProgressBar
                    pct={roleItem.completionPct}
                    tone="emerald"
                    heightClass="h-1"
                  />
                  <div className="font-mono-tabular mt-2 flex items-center justify-between text-[11px] text-[#A1A1AA]">
                    <span>
                      {roleItem.completedStages}/{roleItem.totalStages} steps ·{' '}
                      {roleItem.remainingStages} left
                    </span>
                    <button
                      type="button"
                      onClick={() => openBranchComposer(roleItem.role)}
                      className="text-[#D4D4D8] underline decoration-white/25 underline-offset-4 hover:text-[#FAFAFA]"
                    >
                      + Branch
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {graphNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border border-[#34D399]/30 bg-[#10B981]/[0.07] px-3.5 py-2 text-[12px] text-[#34D399]"
        >
          <span className="flex items-center gap-1.5 font-medium">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {graphNotice}
          </span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setGraphNotice(null)}
            className="text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4. Interactive Architectural Flow Graph Canvas + Right Contextual Branch Inspector */}
      <div className="relative grid grid-cols-1 divide-y divide-white/[0.08] border border-white/[0.08] bg-[#09090B] xl:grid-cols-[minmax(0,1fr)_296px] xl:divide-x xl:divide-y-0">
        <CaliperFrame />
        {/* Left Interactive SVG + DOM Flowchart Viewport */}
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5 text-[11.5px]">
            <span className="font-mono-tabular min-w-0 truncate text-[#A1A1AA]">
              {scopeMode === 'snippet'
                ? `Role view · ${graph.focusedRole} (${graph.visibleDeliverablesCount}/${graph.totalDeliverablesCount} tasks)`
                : `Full flowchart · All ${graph.lanes.length} role lanes (${graph.visibleDeliverablesCount} tasks)`}
            </span>
            <span className="font-mono-tabular hidden shrink-0 items-center gap-1.5 whitespace-nowrap text-[#71717A] sm:inline-flex">
              <Move className="h-3 w-3" aria-hidden="true" />
              Drag canvas to pan · Scroll to zoom · Click step to toggle
            </span>
          </div>

          <div
            ref={canvasRef}
            tabIndex={0}
            aria-label="Interactive flowchart canvas. Drag to pan, scroll to zoom, or use arrow keys."
            data-testid="work-graph-canvas"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerEnd}
            onPointerCancel={handleCanvasPointerEnd}
            onClickCapture={handleCanvasClickCapture}
            onKeyDown={handleCanvasKeyDown}
            className={`relative h-[430px] select-none overflow-hidden bg-[#070709] focus:outline-none sm:h-[470px] ${
              isPanning ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.065) 1px, transparent 1px)',
              backgroundSize: `${Math.max(12, Math.round(20 * viewport.scale))}px ${Math.max(
                12,
                Math.round(20 * viewport.scale)
              )}px`,
              backgroundPosition: `${viewport.x}px ${viewport.y}px`,
              touchAction: 'none',
            }}
          >
            {/* Hardware-Accelerated Smooth Pan & Zoom Transform Layer */}
            <div
              data-testid="work-graph-transform-layer"
              className="relative origin-top-left"
              style={{
                width: `${graph.width}px`,
                height: `${graph.height}px`,
                transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.scale})`,
                transition: isPanning
                  ? 'none'
                  : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
                willChange: 'transform',
              }}
            >
                {/* Subtle Column Header Axis Strip */}
                <div className="pointer-events-none absolute top-2 right-0 left-0 flex text-[10.5px] font-medium text-[#71717A]">
                  <span className="font-mono-tabular absolute left-[20px] whitespace-nowrap">
                    01. Milestones
                  </span>
                  <span className="font-mono-tabular absolute left-[232px] whitespace-nowrap">
                    02. Role Tasks
                  </span>
                  {includeStageBranches && (
                    <span className="font-mono-tabular absolute left-[476px] whitespace-nowrap">
                      03. Steps
                    </span>
                  )}
                  <span
                    className="font-mono-tabular absolute whitespace-nowrap"
                    style={{
                      left: `${includeStageBranches ? 708 : 476}px`,
                    }}
                  >
                    {includeStageBranches ? '04. Checks' : '03. Checks'}
                  </span>
                </div>

                {/* Swimlane Bands */}
                {graph.lanes.map((lane) => (
                  <div
                    key={lane.role}
                    style={{
                      top: `${lane.y}px`,
                      height: `${lane.height}px`,
                      left: '218px',
                      width: `${graph.width - 230}px`,
                    }}
                    className="absolute border border-white/[0.06] bg-white/[0.015]"
                  >
                  <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#0D0D10]/90 px-3.5 py-2">
                    <div className="flex items-center gap-2 text-[11.5px]">
                      <span className="font-semibold text-[#FAFAFA]">
                        {lane.role}
                      </span>
                      <span aria-hidden="true" className="text-[#52525B]">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[#A1A1AA]">
                        {lane.completedStages}/{lane.totalStages} steps complete
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openBranchComposer(lane.role)}
                      className="font-mono-tabular inline-flex items-center gap-1 border border-white/[0.12] bg-[#09090B] px-2 py-0.5 text-[10.5px] font-medium text-[#D4D4D8] hover:border-white/[0.3] hover:text-[#FAFAFA]"
                    >
                      <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                      Branch {shortRoleName(lane.role)}
                    </button>
                  </div>
                </div>
              ))}

              {/* Orthogonal Flow Edges SVG */}
              <svg
                width={graph.width}
                height={graph.height}
                viewBox={`0 0 ${graph.width} ${graph.height}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
              >
                <defs>
                  <marker
                    id="arrow-verified"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 1 L 7 4 L 0 7 z" fill="#34D399" />
                  </marker>
                  <marker
                    id="arrow-active"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 1 L 7 4 L 0 7 z" fill="#F59E0B" />
                  </marker>
                  <marker
                    id="arrow-pending"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path
                      d="M 0 1 L 7 4 L 0 7 z"
                      fill="rgba(255,255,255,0.28)"
                    />
                  </marker>
                </defs>

                {graph.edges.map((edge) => {
                  const stroke = edgeStrokeColor(edge.tone);
                  const markerId =
                    edge.tone === 'verified'
                      ? 'url(#arrow-verified)'
                      : edge.tone === 'active'
                      ? 'url(#arrow-active)'
                      : 'url(#arrow-pending)';
                  return (
                    <g key={edge.id}>
                      <path
                        d={edge.path}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={edge.tone === 'pending' ? 1.25 : 1.75}
                        strokeDasharray={edge.tone === 'pending' ? '4 4' : undefined}
                        markerEnd={markerId}
                        opacity={edge.tone === 'pending' ? 0.55 : 0.42}
                      />
                      {edge.tone !== 'pending' && (
                        <path
                          d={edge.path}
                          fill="none"
                          stroke={edge.tone === 'verified' ? '#6EE7B7' : '#FCD34D'}
                          strokeWidth={1.75}
                          strokeLinecap="round"
                          className={
                            edge.tone === 'verified'
                              ? 'signal-edge-flow'
                              : 'signal-edge-flow-active'
                          }
                          opacity={0.95}
                        />
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Clickable Graph Nodes */}
              {graph.nodes.map((node) => {
                const isSelectedWf =
                  Boolean(node.workflowId) &&
                  node.workflowId === selectedWorkflow?.id;

                if (node.kind === 'milestone') {
                  return (
                    <div
                      key={node.id}
                      style={{
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.width}px`,
                        height: `${node.height}px`,
                      }}
                      className="absolute flex flex-col justify-between border border-white/[0.14] bg-[#0D0D10] p-3"
                    >
                      <div>
                        <div className="font-mono-tabular flex items-center justify-between text-[10.5px]">
                          <span className={statusTextColor(node.status)}>
                            {node.meta}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-[12px] leading-snug font-semibold text-[#FAFAFA]">
                          {node.title}
                        </div>
                      </div>
                      <div className="h-1 w-full bg-white/[0.08]">
                        <div
                          className="h-full bg-[#34D399]"
                          style={{ width: `${node.progressPct ?? 0}%` }}
                        />
                      </div>
                    </div>
                  );
                }

                if (node.kind === 'deliverable') {
                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-testid={`graph-node-wf-${node.workflowId}`}
                      onClick={() =>
                        node.workflowId && setSelectedWorkflowId(node.workflowId)
                      }
                      style={{
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.width}px`,
                        height: `${node.height}px`,
                      }}
                      className={`absolute flex flex-col justify-between border p-3 text-left transition-colors ${
                        isSelectedWf
                          ? 'border-[#FAFAFA] bg-[#18181D]'
                          : 'border-white/[0.12] bg-[#0D0D10] hover:border-white/[0.26]'
                      }`}
                    >
                      <div className="w-full">
                        <div className="font-mono-tabular flex items-center justify-between gap-2 text-[10.5px]">
                          <span className={statusTextColor(node.status)}>
                            {node.meta}
                          </span>
                          <span className="text-[#71717A]">
                            {node.progressPct ?? 0}%
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-[12.5px] leading-snug font-semibold text-[#FAFAFA]">
                          {node.title}
                        </div>
                        <div className="font-mono-tabular mt-1 truncate text-[10.5px] text-[#71717A]">
                          {node.subtitle}
                        </div>
                      </div>

                      <div className="h-1 w-full bg-white/[0.06]">
                        <div
                          className={`h-full transition-all duration-300 ${
                            node.status === 'verified'
                              ? 'bg-[#34D399]'
                              : 'bg-[#FAFAFA]'
                          }`}
                          style={{ width: `${node.progressPct ?? 0}%` }}
                        />
                      </div>
                    </button>
                  );
                }

                if (node.kind === 'stage') {
                  const isDone = node.status === 'verified';
                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-testid={`graph-stage-${node.workflowId}-${node.stageId}`}
                      onClick={() => {
                        if (node.workflowId) {
                          setSelectedWorkflowId(node.workflowId);
                          if (node.stageId) {
                            onToggleStage(node.workflowId, node.stageId);
                          }
                        }
                      }}
                      style={{
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.width}px`,
                        height: `${node.height}px`,
                      }}
                      className={`absolute flex items-center gap-2.5 border px-3 py-2 text-left transition-colors ${
                        isDone
                          ? 'border-[#34D399]/40 bg-[#10B981]/[0.07]'
                          : isSelectedWf
                          ? 'border-white/[0.2] bg-[#141418] hover:border-white/[0.35]'
                          : 'border-white/[0.1] bg-[#0D0D10] hover:border-white/[0.24]'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[#34D399]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="h-3.5 w-3.5 shrink-0 text-[#71717A]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate text-[11.5px] font-medium ${
                            isDone ? 'text-[#FAFAFA]' : 'text-[#D4D4D8]'
                          }`}
                        >
                          {node.title}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-[#71717A]">
                          {node.subtitle} · {node.meta}
                        </div>
                      </div>
                    </button>
                  );
                }

                // Gate Node
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() =>
                      node.workflowId && setSelectedWorkflowId(node.workflowId)
                    }
                    style={{
                      left: `${node.x}px`,
                      top: `${node.y}px`,
                      width: `${node.width}px`,
                      height: `${node.height}px`,
                    }}
                    className={`absolute flex flex-col justify-between border p-3 text-left transition-colors ${
                      node.status === 'verified'
                        ? 'border-[#34D399]/45 bg-[#10B981]/[0.08]'
                        : isSelectedWf
                        ? 'border-white/[0.22] bg-[#141418]'
                        : 'border-white/[0.1] bg-[#0D0D10] hover:border-white/[0.24]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold">
                        <span className="truncate text-[#FAFAFA]">
                          {node.title}
                        </span>
                        <ShieldCheck
                          className={`h-3.5 w-3.5 shrink-0 ${statusTextColor(
                            node.status
                          )}`}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="font-mono-tabular mt-1 text-[11px] text-[#A1A1AA]">
                        {node.subtitle}
                      </div>
                    </div>
                    <div className="font-mono-tabular truncate text-[10.5px] text-[#71717A]">
                      {node.meta}
                    </div>
                  </button>
                );
              })}
              </div>

            {/* Bottom-Left Compact Nudge & Zoom HUD */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 left-3 z-20 hidden items-center gap-1 border border-white/[0.12] bg-[#0D0D10]/95 p-1 backdrop-blur-xs sm:inline-flex"
            >
              <button
                type="button"
                aria-label="Pan left"
                onClick={() => handleNudgePan(120, 0)}
                className="grid h-6 w-6 place-items-center text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Pan up"
                onClick={() => handleNudgePan(0, 120)}
                className="grid h-6 w-6 place-items-center text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
              >
                <ArrowUp className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Pan down"
                onClick={() => handleNudgePan(0, -120)}
                className="grid h-6 w-6 place-items-center text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
              >
                <ArrowDown className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Pan right"
                onClick={() => handleNudgePan(-120, 0)}
                className="grid h-6 w-6 place-items-center text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
              >
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/[0.1]" />
              <button
                type="button"
                aria-label="Center and fit full tree"
                onClick={handleFitToView}
                className="inline-flex h-6 items-center gap-1 px-1.5 text-[10.5px] font-medium text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
              >
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                Fit
              </button>
            </div>

            {/* Bottom-Right Interactive Minimap for Large Trees */}
            {(() => {
              const miniW = 148;
              const miniH = 92;
              const miniScale = Math.min(
                (miniW - 12) / Math.max(1, graph.width),
                (miniH - 12) / Math.max(1, graph.height)
              );
              const offsetX = (miniW - graph.width * miniScale) / 2;
              const offsetY = (miniH - graph.height * miniScale) / 2;

              const viewLeft = (-viewport.x / viewport.scale) * miniScale + offsetX;
              const viewTop = (-viewport.y / viewport.scale) * miniScale + offsetY;
              const viewW = (canvasSize.width / viewport.scale) * miniScale;
              const viewH = (canvasSize.height / viewport.scale) * miniScale;

              return (
                <div
                  data-testid="work-graph-minimap"
                  aria-label="Flowchart minimap — click to jump to area"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const clickX = e.clientX - rect.left - offsetX;
                    const clickY = e.clientY - rect.top - offsetY;
                    const worldX = clickX / miniScale;
                    const worldY = clickY / miniScale;
                    setViewport((prev) => ({
                      ...prev,
                      x: Math.round(canvasSize.width / 2 - worldX * prev.scale),
                      y: Math.round(canvasSize.height / 2 - worldY * prev.scale),
                    }));
                  }}
                  style={{ width: `${miniW}px`, height: `${miniH}px` }}
                  className="absolute right-3 bottom-3 z-20 hidden cursor-crosshair overflow-hidden border border-white/[0.14] bg-[#0D0D10]/95 backdrop-blur-xs sm:block"
                >
                  <svg
                    width={miniW}
                    height={miniH}
                    aria-hidden="true"
                    className="block"
                  >
                    {graph.nodes.map((node) => (
                      <rect
                        key={`mini-${node.id}`}
                        x={offsetX + node.x * miniScale}
                        y={offsetY + node.y * miniScale}
                        width={Math.max(3, node.width * miniScale)}
                        height={Math.max(2, node.height * miniScale)}
                        fill={
                          node.status === 'verified'
                            ? '#34D399'
                            : node.status === 'active'
                            ? '#F59E0B'
                            : '#52525B'
                        }
                        opacity={node.kind === 'stage' ? 0.6 : 0.85}
                      />
                    ))}
                    <rect
                      x={Math.max(1, viewLeft)}
                      y={Math.max(1, viewTop)}
                      width={Math.min(miniW - 2, Math.max(14, viewW))}
                      height={Math.min(miniH - 2, Math.max(10, viewH))}
                      fill="rgba(250, 250, 250, 0.08)"
                      stroke="#FAFAFA"
                      strokeWidth="1"
                    />
                  </svg>
                </div>
              );
            })()}
          </div>

          {/* Role Snippet Locked Lanes Footer */}
          {scopeMode === 'snippet' && graph.hiddenRoles.length > 0 && (
            <div
              data-testid="graph-unlock-banner"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#0D0D10] px-4 py-3"
            >
              <div className="space-y-0.5">
                <div className="text-[12.5px] font-semibold text-[#FAFAFA]">
                  {graph.hiddenRoles.length} other role lane
                  {graph.hiddenRoles.length === 1 ? '' : 's'} hidden in role snippet
                </div>
                <div className="font-mono-tabular flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#A1A1AA]">
                  {graph.hiddenRoles.map((stub) => (
                    <button
                      key={stub.role}
                      type="button"
                      onClick={() => handleSelectRoleFocus(stub.role)}
                      className="hover:text-[#FAFAFA] hover:underline"
                    >
                      {shortRoleName(stub.role)}: {stub.completedStages}/
                      {stub.totalStages} steps
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScopeMode('full')}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 bg-[#34D399] px-3.5 text-[12px] font-semibold whitespace-nowrap text-[#09090B] hover:bg-[#6EE7B7]"
              >
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                Show Full Flowchart
              </button>
            </div>
          )}
        </div>

        {/* Right Panel: Selected Deliverable Contextual Branch Inspector */}
        <aside
          aria-label="Selected branch details and subtask branching"
          className="flex min-w-0 flex-col justify-between bg-[#0D0D10]"
        >
          {selectedWorkflow ? (
            <div className="divide-y divide-white/[0.08]">
              <div className="p-4">
                <div className="font-mono-tabular flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#34D399]">
                    {selectedWorkflow.assigneeRole}
                  </span>
                  <span className="text-[#A1A1AA]">
                    {selectedWorkflow.status}
                  </span>
                </div>
                <h3 className="mt-1.5 text-[15px] leading-snug font-semibold text-[#FAFAFA]">
                  {selectedWorkflow.title}
                </h3>
                <div className="font-mono-tabular mt-1 text-[11px] text-[#71717A]">
                  {selectedOwner?.name ?? actingPerson.name} ·{' '}
                  <code>{selectedWorkflow.branchName}</code>
                </div>

                <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3 text-[12px] leading-relaxed text-[#A1A1AA]">
                  <div>
                    <span className="font-medium text-[#D4D4D8]">
                      Domain constraint:{' '}
                    </span>
                    {selectedWorkflow.domainConstraint}
                  </div>
                  <div>
                    <span className="font-medium text-[#D4D4D8]">
                      Definition of done:{' '}
                    </span>
                    {selectedWorkflow.definitionOfDone}
                  </div>
                </div>
              </div>

              {/* Live Sub-Task Branching Form */}
              <div className="p-4">
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#FAFAFA]">
                    Steps ({selectedWorkflow.stages.filter((s) => s.completed).length}/
                    {selectedWorkflow.stages.length})
                  </span>
                </div>

                <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B]">
                  {selectedWorkflow.stages.map((stage) => (
                    <button
                      key={stage.id}
                      type="button"
                      disabled={selectedWorkflow.status === 'Verified'}
                      onClick={() =>
                        onToggleStage(selectedWorkflow.id, stage.id)
                      }
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] transition-colors hover:bg-white/[0.03] disabled:opacity-75"
                    >
                      {stage.completed ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[#34D399]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="h-3.5 w-3.5 shrink-0 text-[#71717A]"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`min-w-0 flex-1 ${
                          stage.completed
                            ? 'text-[#FAFAFA]'
                            : 'text-[#A1A1AA]'
                        }`}
                      >
                        {stage.label}
                      </span>
                    </button>
                  ))}
                </div>

                <form
                  data-testid="graph-add-subtask-form"
                  onSubmit={handleSubtaskSubmit}
                  className="mt-3 space-y-2 border-t border-white/[0.06] pt-3"
                >
                  <label
                    htmlFor="graph-subtask-input"
                    className="block text-[11.5px] font-medium text-[#A1A1AA]"
                  >
                    Add contextual sub-task to this branch
                  </label>
                  <input
                    id="graph-subtask-input"
                    type="text"
                    value={subtaskTitle}
                    onChange={(e) => {
                      setSubtaskTitle(e.target.value);
                      if (subtaskError) setSubtaskError(null);
                    }}
                    placeholder="e.g. Add keyboard sort + CSV export"
                    className="h-8 w-full border border-white/[0.1] bg-[#09090B] px-2.5 text-[12px] text-[#FAFAFA] placeholder-[#71717A] focus:border-[hsl(var(--ring))] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#A1A1AA]">
                      <input
                        type="checkbox"
                        checked={subtaskAiAssisted}
                        onChange={(e) => setSubtaskAiAssisted(e.target.checked)}
                        className="accent-[#34D399]"
                      />
                      AI-assisted step
                    </label>
                    <button
                      type="submit"
                      data-testid="graph-subtask-submit"
                      disabled={selectedWorkflow.status === 'Verified'}
                      className="inline-flex h-8 shrink-0 items-center gap-1 bg-[#FAFAFA] px-3 text-[11.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7] disabled:opacity-45"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Add Step
                    </button>
                  </div>
                  {subtaskError && (
                    <p role="alert" className="text-[11px] text-[#F59E0B]">
                      {subtaskError}
                    </p>
                  )}
                </form>
              </div>

              {/* Direct Pipeline Controls + Jump Actions */}
              <div className="space-y-2.5 p-4">
                {nextAction && (
                  <div className="flex flex-wrap gap-2">
                    {nextAction.kind === 'start-execution' && (
                      <button
                        type="button"
                        onClick={() =>
                          onAdvancePhase(selectedWorkflow.id, 'ai-execution')
                        }
                        className="h-8 flex-1 border border-white/[0.14] bg-[#09090B] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-white/[0.28]"
                      >
                        Start build
                      </button>
                    )}
                    {nextAction.kind === 'run-ci' && (
                      <button
                        type="button"
                        disabled={ciRunningId === selectedWorkflow.id}
                        onClick={() => onRunCiChecks(selectedWorkflow.id)}
                        className="h-8 flex-1 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 text-[12px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15"
                      >
                        {ciRunningId === selectedWorkflow.id
                          ? 'Running CI…'
                          : 'Run CI checks'}
                      </button>
                    )}
                    {nextAction.kind === 'verify-ship' && (
                      <button
                        type="button"
                        onClick={() =>
                          onAdvancePhase(selectedWorkflow.id, 'verification')
                        }
                        className="h-8 flex-1 bg-[#34D399] px-3 text-[12px] font-semibold text-[#09090B] hover:bg-[#6EE7B7]"
                      >
                        Verify &amp; sign off
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onInspectDeliverableInList(selectedWorkflow.id)
                    }
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 border border-white/[0.12] bg-[#09090B] px-2.5 text-[11.5px] font-medium text-[#D4D4D8] hover:border-white/[0.24] hover:text-[#FAFAFA]"
                  >
                    Task Details
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAiStudio(selectedWorkflow.id)}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 border border-white/[0.12] bg-[#09090B] px-2.5 text-[11.5px] font-medium text-[#D4D4D8] hover:border-white/[0.24] hover:text-[#FAFAFA]"
                  >
                    Open AI Studio
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </aside>
      </div>

      {/* Contextual Role Branch Creation Modal */}
      <AnimatePresence>
        {branchModalOpen && (
          <motion.div
            key="branch-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: PRECISION_EASE }}
            className="fixed inset-0 z-[70] grid place-items-center bg-black/75 p-4 backdrop-blur-xs"
            onClick={() => setBranchModalOpen(false)}
          >
            <motion.div
              key="branch-modal-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="branch-workflow-modal-title"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: PRECISION_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[480px] border border-white/[0.12] bg-[#09090B] shadow-2xl"
            >
              <CaliperFrame />
              <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0D0D10] px-5 py-3.5">
                <h3
                  id="branch-workflow-modal-title"
                  className="text-[14px] font-semibold text-[#FAFAFA]"
                >
                  Add Branch to {yard.name}
                </h3>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setBranchModalOpen(false)}
                  className="text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form
                data-testid="graph-new-branch-form"
                onSubmit={handleBranchCreateSubmit}
                className="space-y-4 p-5"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="new-branch-role"
                      className="block text-[11.5px] font-medium text-[#A1A1AA]"
                    >
                      Role Lane
                    </label>
                    <select
                      id="new-branch-role"
                      value={newBranchRole}
                      onChange={(e) =>
                        setNewBranchRole(e.target.value as YardRole)
                      }
                      className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#0D0D10] px-2.5 text-[12.5px] text-[#FAFAFA] focus:outline-none"
                    >
                      {YARD_ROLES.map((r) => (
                        <option key={r.role} value={r.role} className="bg-[#111114]">
                          {r.role}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="new-branch-milestone"
                      className="block text-[11.5px] font-medium text-[#A1A1AA]"
                    >
                      Parent Milestone
                    </label>
                    <select
                      id="new-branch-milestone"
                      value={newBranchMilestoneId}
                      onChange={(e) => setNewBranchMilestoneId(e.target.value)}
                      className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#0D0D10] px-2.5 text-[12.5px] text-[#FAFAFA] focus:outline-none"
                    >
                      {(yard.milestones ?? []).map((ms) => (
                        <option key={ms.id} value={ms.id} className="bg-[#111114]">
                          {ms.title}
                        </option>
                      ))}
                      {(yard.milestones ?? []).length === 0 && (
                        <option value="">Workspace Root</option>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="new-branch-title"
                    className="block text-[11.5px] font-medium text-[#A1A1AA]"
                  >
                    Deliverable Branch Title
                  </label>
                  <input
                    id="new-branch-title"
                    type="text"
                    value={newBranchTitle}
                    onChange={(e) => {
                      setNewBranchTitle(e.target.value);
                      if (newBranchError) setNewBranchError(null);
                    }}
                    placeholder="e.g. Interactive lease clause comparison drawer"
                    className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#0D0D10] px-3 text-[13px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-branch-subtasks"
                    className="block text-[11.5px] font-medium text-[#A1A1AA]"
                  >
                    Initial Sub-Task Nodes (one per line, optional)
                  </label>
                  <textarea
                    id="new-branch-subtasks"
                    rows={3}
                    value={newBranchSubtasks}
                    onChange={(e) => setNewBranchSubtasks(e.target.value)}
                    placeholder={'Build clause diff table\nAdd keyboard navigation tests'}
                    className="mt-1.5 w-full border border-white/[0.1] bg-[#0D0D10] px-3 py-2 text-[12.5px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                  />
                </div>

                {newBranchError && (
                  <p role="alert" className="text-[12px] text-[#F59E0B]">
                    {newBranchError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={() => setBranchModalOpen(false)}
                    className="h-9 border border-white/[0.12] px-3.5 text-[12.5px] font-medium text-[#D4D4D8] hover:text-[#FAFAFA]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="graph-new-branch-submit"
                    className="inline-flex h-9 items-center gap-1.5 bg-[#FAFAFA] px-4 text-[12.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                  >
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    Create Branch in Graph
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
