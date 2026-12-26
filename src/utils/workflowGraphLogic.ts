import type {
  PersonEntity,
  WorkflowDeliverable,
  WorkflowStatus,
  YardActivityEvent,
  YardMilestone,
  YardWorkspace,
} from '../data/yardPipelineData';
import type { YardRole } from './yardPipelineLogic';

export type GraphScopeMode = 'snippet' | 'full';

export type WorkGraphNodeKind =
  | 'milestone'
  | 'deliverable'
  | 'stage'
  | 'gate';

export type WorkGraphEdgeTone = 'verified' | 'active' | 'pending';

export interface RoleGrowthSummary {
  role: YardRole;
  deliverablesCount: number;
  verifiedCount: number;
  activeCount: number;
  scopedCount: number;
  completedStages: number;
  totalStages: number;
  remainingStages: number;
  completionPct: number;
  commitsCount: number;
  members: PersonEntity[];
}

export interface MilestoneProgressSummary {
  milestoneId: string;
  title: string;
  targetWindow: string;
  status: YardMilestone['status'];
  ownerRole: YardRole;
  linkedDeliverablesCount: number;
  verifiedDeliverablesCount: number;
  completedStages: number;
  totalStages: number;
  remainingStages: number;
  completionPct: number;
}

export interface WorkGraphMetrics {
  totalDeliverables: number;
  verifiedDeliverables: number;
  remainingDeliverables: number;
  deliverableCompletionPct: number;
  totalStages: number;
  completedStages: number;
  remainingStages: number;
  stageCompletionPct: number;
  totalCommits: number;
  ciPassedCount: number;
  roleSummaries: RoleGrowthSummary[];
  milestoneSummaries: MilestoneProgressSummary[];
}

export interface WorkGraphNode {
  id: string;
  kind: WorkGraphNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  subtitle: string;
  meta: string;
  status: 'verified' | 'active' | 'pending';
  role?: YardRole;
  workflowId?: string;
  stageId?: string;
  milestoneId?: string;
  aiAssisted?: boolean;
  progressPct?: number;
}

export interface WorkGraphEdge {
  id: string;
  fromId: string;
  toId: string;
  path: string;
  tone: WorkGraphEdgeTone;
  animated: boolean;
}

export interface WorkGraphLaneHeader {
  role: YardRole;
  y: number;
  height: number;
  completedStages: number;
  totalStages: number;
  deliverablesCount: number;
}

export interface HiddenRoleStub {
  role: YardRole;
  deliverablesCount: number;
  completedStages: number;
  totalStages: number;
}

export interface ContextualWorkGraph {
  scopeMode: GraphScopeMode;
  focusedRole: YardRole | null;
  width: number;
  height: number;
  lanes: WorkGraphLaneHeader[];
  nodes: WorkGraphNode[];
  edges: WorkGraphEdge[];
  visibleDeliverablesCount: number;
  totalDeliverablesCount: number;
  hiddenRoles: HiddenRoleStub[];
}

export interface AddSubtaskStageInput {
  label: string;
  aiAssisted?: boolean;
  aiNote?: string;
}

export interface AddRoleDeliverableInput {
  title: string;
  role: YardRole;
  assigneePersonId?: string;
  milestoneId?: string;
  domainConstraint?: string;
  architecturalContract?: string;
  definitionOfDone?: string;
  subtasks?: string[];
  aiTool?: string;
}

const ROLE_ORDER: YardRole[] = [
  'Founder / Product owner',
  'Software architect',
  'Frontend developer',
  'Backend developer',
  'Designer',
];

function slugifyBranch(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'branch-item'
  );
}

function getBranchPrefixForRole(role: YardRole): string {
  switch (role) {
    case 'Software architect':
      return 'arch';
    case 'Backend developer':
      return 'api';
    case 'Designer':
      return 'ui';
    case 'Founder / Product owner':
      return 'scope';
    default:
      return 'feat';
  }
}

export function buildOrthogonalEdgePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  if (Math.abs(y1 - y2) < 2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const midX = Math.round(x1 + (x2 - x1) * 0.48);
  const dy = y2 - y1;
  const dir = dy > 0 ? 1 : -1;
  const radius = Math.min(10, Math.abs(dy) / 2, Math.abs(midX - x1), Math.abs(x2 - midX));
  if (radius < 2) {
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  }
  return [
    `M ${x1} ${y1}`,
    `L ${midX - radius} ${y1}`,
    `Q ${midX} ${y1} ${midX} ${y1 + dir * radius}`,
    `L ${midX} ${y2 - dir * radius}`,
    `Q ${midX} ${y2} ${midX + radius} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}

function mapWorkflowTone(status: WorkflowStatus): WorkGraphEdgeTone {
  if (status === 'Verified') return 'verified';
  if (status === 'Executing' || status === 'Checks Passing') return 'active';
  return 'pending';
}

export function computeWorkGraphMetrics(
  yard: YardWorkspace,
  people: PersonEntity[]
): WorkGraphMetrics {
  const totalDeliverables = yard.workflows.length;
  const verifiedDeliverables = yard.workflows.filter(
    (w) => w.status === 'Verified'
  ).length;
  const remainingDeliverables = totalDeliverables - verifiedDeliverables;
  const deliverableCompletionPct =
    totalDeliverables > 0
      ? Math.round((verifiedDeliverables / totalDeliverables) * 100)
      : 0;

  let totalStages = 0;
  let completedStages = 0;
  let totalCommits = 0;
  let ciPassedCount = 0;

  for (const wf of yard.workflows) {
    totalStages += wf.stages.length;
    completedStages += wf.stages.filter((s) => s.completed).length;
    totalCommits += wf.commits.length;
    if (wf.ciStatus === 'Passed') {
      ciPassedCount += 1;
    }
  }

  const remainingStages = totalStages - completedStages;
  const stageCompletionPct =
    totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;

  const activeRoles = new Set<YardRole>();
  for (const m of yard.members) activeRoles.add(m.role);
  for (const wf of yard.workflows) activeRoles.add(wf.assigneeRole);

  const roleSummaries: RoleGrowthSummary[] = ROLE_ORDER.filter((role) =>
    activeRoles.has(role)
  ).map((role) => {
    const roleWfs = yard.workflows.filter((w) => w.assigneeRole === role);
    const verifiedCount = roleWfs.filter((w) => w.status === 'Verified').length;
    const activeCount = roleWfs.filter(
      (w) => w.status === 'Executing' || w.status === 'Checks Passing'
    ).length;
    const scopedCount = roleWfs.filter((w) => w.status === 'Scoped').length;
    const roleTotalStages = roleWfs.reduce((sum, w) => sum + w.stages.length, 0);
    const roleCompletedStages = roleWfs.reduce(
      (sum, w) => sum + w.stages.filter((s) => s.completed).length,
      0
    );
    const commitsCount = roleWfs.reduce((sum, w) => sum + w.commits.length, 0);
    const memberIds = yard.members
      .filter((m) => m.role === role)
      .map((m) => m.personId);
    const members = memberIds
      .map((id) => people.find((p) => p.id === id))
      .filter((p): p is PersonEntity => Boolean(p));

    return {
      role,
      deliverablesCount: roleWfs.length,
      verifiedCount,
      activeCount,
      scopedCount,
      completedStages: roleCompletedStages,
      totalStages: roleTotalStages,
      remainingStages: roleTotalStages - roleCompletedStages,
      completionPct:
        roleTotalStages > 0
          ? Math.round((roleCompletedStages / roleTotalStages) * 100)
          : roleWfs.length > 0
          ? Math.round((verifiedCount / roleWfs.length) * 100)
          : 0,
      commitsCount,
      members,
    };
  });

  const milestoneSummaries: MilestoneProgressSummary[] = (
    yard.milestones ?? []
  ).map((ms) => {
    const linkedWfs = ms.linkedWorkflowIds
      .map((id) => yard.workflows.find((w) => w.id === id))
      .filter((w): w is WorkflowDeliverable => Boolean(w));
    const verifiedCount = linkedWfs.filter(
      (w) => w.status === 'Verified'
    ).length;
    const msTotalStages = linkedWfs.reduce((s, w) => s + w.stages.length, 0);
    const msDoneStages = linkedWfs.reduce(
      (s, w) => s + w.stages.filter((st) => st.completed).length,
      0
    );
    return {
      milestoneId: ms.id,
      title: ms.title,
      targetWindow: ms.targetWindow,
      status: ms.status,
      ownerRole: ms.ownerRole,
      linkedDeliverablesCount: linkedWfs.length,
      verifiedDeliverablesCount: verifiedCount,
      completedStages: msDoneStages,
      totalStages: msTotalStages,
      remainingStages: msTotalStages - msDoneStages,
      completionPct:
        msTotalStages > 0
          ? Math.round((msDoneStages / msTotalStages) * 100)
          : ms.status === 'Completed'
          ? 100
          : 0,
    };
  });

  return {
    totalDeliverables,
    verifiedDeliverables,
    remainingDeliverables,
    deliverableCompletionPct,
    totalStages,
    completedStages,
    remainingStages,
    stageCompletionPct,
    totalCommits,
    ciPassedCount,
    roleSummaries,
    milestoneSummaries,
  };
}

export function buildContextualWorkGraph(
  yard: YardWorkspace,
  people: PersonEntity[],
  options: {
    scopeMode: GraphScopeMode;
    focusedRole: YardRole | null;
    includeStageBranches: boolean;
  }
): ContextualWorkGraph {
  const { scopeMode, focusedRole, includeStageBranches } = options;
  const metrics = computeWorkGraphMetrics(yard, people);

  const candidateRoles = metrics.roleSummaries.filter(
    (rs) => rs.deliverablesCount > 0
  );

  const effectiveFocusedRole =
    focusedRole && candidateRoles.some((r) => r.role === focusedRole)
      ? focusedRole
      : candidateRoles[0]?.role ?? focusedRole ?? null;

  const visibleRoles =
    scopeMode === 'snippet' && effectiveFocusedRole
      ? candidateRoles.filter((r) => r.role === effectiveFocusedRole)
      : candidateRoles;

  const hiddenRoles: HiddenRoleStub[] =
    scopeMode === 'snippet' && effectiveFocusedRole
      ? candidateRoles
          .filter((r) => r.role !== effectiveFocusedRole)
          .map((r) => ({
            role: r.role,
            deliverablesCount: r.deliverablesCount,
            completedStages: r.completedStages,
            totalStages: r.totalStages,
          }))
      : [];

  const COL_MILESTONE_X = 20;
  const MILESTONE_W = 184;
  const MILESTONE_H = 88;

  const COL_DELIVERABLE_X = 232;
  const DELIVERABLE_W = 216;
  const DELIVERABLE_H = 108;

  const COL_STAGE_X = 476;
  const STAGE_W = 204;
  const STAGE_H = 52;
  const STAGE_GAP_Y = 10;

  const COL_GATE_X = includeStageBranches ? 708 : 476;
  const GATE_W = 180;
  const GATE_H = 96;

  const CANVAS_WIDTH = COL_GATE_X + GATE_W + 20;

  const nodes: WorkGraphNode[] = [];
  const edges: WorkGraphEdge[] = [];
  const lanes: WorkGraphLaneHeader[] = [];

  let cursorY = 24;
  const deliverableAnchorCenters = new Map<
    string,
    { xLeft: number; yCenter: number; status: WorkflowStatus }
  >();

  for (const roleSummary of visibleRoles) {
    const roleWfs = yard.workflows.filter(
      (w) => w.assigneeRole === roleSummary.role
    );
    const laneTop = cursorY;
    cursorY += 40; // Reserve crisp swimlane header band

    for (const wf of roleWfs) {
      const stagesCount = includeStageBranches ? wf.stages.length : 0;
      const stagesStackHeight =
        stagesCount > 0
          ? stagesCount * STAGE_H + (stagesCount - 1) * STAGE_GAP_Y
          : 0;
      const bandHeight = Math.max(DELIVERABLE_H, GATE_H, stagesStackHeight);
      const bandTop = cursorY;

      const delivY = Math.round(bandTop + (bandHeight - DELIVERABLE_H) / 2);
      const owner = people.find((p) => p.id === wf.assigneePersonId);
      const doneStages = wf.stages.filter((s) => s.completed).length;
      const totalStages = wf.stages.length;
      const delivPct =
        totalStages > 0 ? Math.round((doneStages / totalStages) * 100) : 0;

      const delivNodeId = `node-wf-${wf.id}`;
      const delivStatus: WorkGraphNode['status'] =
        wf.status === 'Verified'
          ? 'verified'
          : wf.status === 'Scoped'
          ? 'pending'
          : 'active';

      nodes.push({
        id: delivNodeId,
        kind: 'deliverable',
        x: COL_DELIVERABLE_X,
        y: delivY,
        width: DELIVERABLE_W,
        height: DELIVERABLE_H,
        title: wf.title,
        subtitle: `${owner?.name ?? 'Unassigned'} · ${wf.branchName}`,
        meta: `${wf.status} · ${doneStages}/${totalStages} stages`,
        status: delivStatus,
        role: wf.assigneeRole,
        workflowId: wf.id,
        progressPct: delivPct,
      });

      const delivCenterY = Math.round(delivY + DELIVERABLE_H / 2);
      deliverableAnchorCenters.set(wf.id, {
        xLeft: COL_DELIVERABLE_X,
        yCenter: delivCenterY,
        status: wf.status,
      });

      const gateNodeId = `node-gate-${wf.id}`;
      const gateY = Math.round(bandTop + (bandHeight - GATE_H) / 2);
      const gateCenterY = Math.round(gateY + GATE_H / 2);
      const gateStatus: WorkGraphNode['status'] =
        wf.status === 'Verified'
          ? 'verified'
          : wf.ciStatus === 'Passed' || wf.commits.length > 0
          ? 'active'
          : 'pending';

      nodes.push({
        id: gateNodeId,
        kind: 'gate',
        x: COL_GATE_X,
        y: gateY,
        width: GATE_W,
        height: GATE_H,
        title:
          wf.status === 'Verified'
            ? 'Verified & Signed Off'
            : wf.ciStatus === 'Passed'
            ? 'Ready for Verification'
            : 'CI & Commit Gate',
        subtitle: `${wf.commits.length} commit${
          wf.commits.length === 1 ? '' : 's'
        } · CI ${wf.ciStatus}`,
        meta:
          wf.status === 'Verified'
            ? `Shipped · ${wf.verifiedByName ?? 'Owner'}`
            : wf.aiTool,
        status: gateStatus,
        role: wf.assigneeRole,
        workflowId: wf.id,
      });

      if (includeStageBranches && stagesCount > 0) {
        const stackTop = Math.round(bandTop + (bandHeight - stagesStackHeight) / 2);
        wf.stages.forEach((stage, sIdx) => {
          const stageY = stackTop + sIdx * (STAGE_H + STAGE_GAP_Y);
          const stageCenterY = Math.round(stageY + STAGE_H / 2);
          const stageNodeId = `node-stage-${wf.id}-${stage.id}`;
          const stageTone: WorkGraphEdgeTone = stage.completed
            ? 'verified'
            : wf.status === 'Executing' || wf.status === 'Checks Passing'
            ? 'active'
            : 'pending';

          nodes.push({
            id: stageNodeId,
            kind: 'stage',
            x: COL_STAGE_X,
            y: stageY,
            width: STAGE_W,
            height: STAGE_H,
            title: stage.label,
            subtitle: stage.completed ? 'Completed' : 'Remaining task',
            meta: stage.aiAssisted ? 'AI-assisted' : 'Manual step',
            status: stage.completed
              ? 'verified'
              : wf.status === 'Scoped'
              ? 'pending'
              : 'active',
            workflowId: wf.id,
            stageId: stage.id,
            role: wf.assigneeRole,
            aiAssisted: stage.aiAssisted,
          });

          edges.push({
            id: `edge-${delivNodeId}-${stageNodeId}`,
            fromId: delivNodeId,
            toId: stageNodeId,
            path: buildOrthogonalEdgePath(
              COL_DELIVERABLE_X + DELIVERABLE_W,
              delivCenterY,
              COL_STAGE_X,
              stageCenterY
            ),
            tone: stageTone,
            animated: !stage.completed && stageTone === 'active',
          });

          edges.push({
            id: `edge-${stageNodeId}-${gateNodeId}`,
            fromId: stageNodeId,
            toId: gateNodeId,
            path: buildOrthogonalEdgePath(
              COL_STAGE_X + STAGE_W,
              stageCenterY,
              COL_GATE_X,
              gateCenterY
            ),
            tone: stage.completed
              ? wf.ciStatus === 'Passed'
                ? 'verified'
                : 'active'
              : 'pending',
            animated: stage.completed && wf.status !== 'Verified',
          });
        });
      } else {
        edges.push({
          id: `edge-${delivNodeId}-${gateNodeId}`,
          fromId: delivNodeId,
          toId: gateNodeId,
          path: buildOrthogonalEdgePath(
            COL_DELIVERABLE_X + DELIVERABLE_W,
            delivCenterY,
            COL_GATE_X,
            gateCenterY
          ),
          tone: mapWorkflowTone(wf.status),
          animated: wf.status === 'Executing' || wf.status === 'Checks Passing',
        });
      }

      cursorY += bandHeight + 22;
    }

    lanes.push({
      role: roleSummary.role,
      y: laneTop,
      height: cursorY - laneTop,
      completedStages: roleSummary.completedStages,
      totalStages: roleSummary.totalStages,
      deliverablesCount: roleSummary.deliverablesCount,
    });

    cursorY += 16;
  }

  // Place Milestone Anchor nodes aligned vertically to the centroid of their visible deliverables
  const visibleDeliverableIds = new Set(deliverableAnchorCenters.keys());
  const relevantMilestones = metrics.milestoneSummaries.filter((msSummary) => {
    const rawMs = (yard.milestones ?? []).find(
      (m) => m.id === msSummary.milestoneId
    );
    return rawMs?.linkedWorkflowIds.some((id) => visibleDeliverableIds.has(id));
  });

  // Also check if any visible deliverables have no milestone yet
  const linkedByAnyMilestone = new Set(
    (yard.milestones ?? []).flatMap((m) => m.linkedWorkflowIds)
  );
  const unlinkedVisibleIds = Array.from(visibleDeliverableIds).filter(
    (id) => !linkedByAnyMilestone.has(id)
  );

  interface MilestonePlacement {
    id: string;
    milestoneId?: string;
    title: string;
    subtitle: string;
    meta: string;
    status: WorkGraphNode['status'];
    progressPct: number;
    linkedIds: string[];
    idealY: number;
  }

  const milestonePlacements: MilestonePlacement[] = relevantMilestones.map(
    (msSummary, idx) => {
      const rawMs = (yard.milestones ?? []).find(
        (m) => m.id === msSummary.milestoneId
      )!;
      const linkedVisible = rawMs.linkedWorkflowIds.filter((id) =>
        visibleDeliverableIds.has(id)
      );
      const ys = linkedVisible
        .map((id) => deliverableAnchorCenters.get(id)?.yCenter)
        .filter((y): y is number => typeof y === 'number');
      const avgY =
        ys.length > 0
          ? ys.reduce((a, b) => a + b, 0) / ys.length - MILESTONE_H / 2
          : 40 + idx * (MILESTONE_H + 24);
      return {
        id: `node-ms-${msSummary.milestoneId}`,
        milestoneId: msSummary.milestoneId,
        title: msSummary.title,
        subtitle: `${msSummary.targetWindow} · ${msSummary.ownerRole}`,
        meta: `${msSummary.completedStages}/${msSummary.totalStages} stages · ${msSummary.completionPct}%`,
        status:
          msSummary.status === 'Completed'
            ? 'verified'
            : msSummary.status === 'In Progress'
            ? 'active'
            : 'pending',
        progressPct: msSummary.completionPct,
        linkedIds: linkedVisible,
        idealY: avgY,
      };
    }
  );

  if (unlinkedVisibleIds.length > 0) {
    const ys = unlinkedVisibleIds
      .map((id) => deliverableAnchorCenters.get(id)?.yCenter)
      .filter((y): y is number => typeof y === 'number');
    const avgY =
      ys.length > 0
        ? ys.reduce((a, b) => a + b, 0) / ys.length - MILESTONE_H / 2
        : 40;
    milestonePlacements.push({
      id: 'node-ms-yard-root',
      title: `${yard.name} Root Scope`,
      subtitle: `${yard.domain} · Active branch root`,
      meta: `${unlinkedVisibleIds.length} unlinked branch${
        unlinkedVisibleIds.length === 1 ? '' : 'es'
      }`,
      status: 'active',
      progressPct: metrics.stageCompletionPct,
      linkedIds: unlinkedVisibleIds,
      idealY: avgY,
    });
  }

  milestonePlacements.sort((a, b) => a.idealY - b.idealY);

  let lastMsBottom = 24;
  for (const mp of milestonePlacements) {
    const finalY = Math.max(lastMsBottom, Math.round(mp.idealY));
    lastMsBottom = finalY + MILESTONE_H + 18;

    nodes.push({
      id: mp.id,
      kind: 'milestone',
      x: COL_MILESTONE_X,
      y: finalY,
      width: MILESTONE_W,
      height: MILESTONE_H,
      title: mp.title,
      subtitle: mp.subtitle,
      meta: mp.meta,
      status: mp.status,
      milestoneId: mp.milestoneId,
      progressPct: mp.progressPct,
    });

    const msCenterY = Math.round(finalY + MILESTONE_H / 2);
    for (const wfId of mp.linkedIds) {
      const target = deliverableAnchorCenters.get(wfId);
      if (!target) continue;
      edges.push({
        id: `edge-${mp.id}-wf-${wfId}`,
        fromId: mp.id,
        toId: `node-wf-${wfId}`,
        path: buildOrthogonalEdgePath(
          COL_MILESTONE_X + MILESTONE_W,
          msCenterY,
          target.xLeft,
          target.yCenter
        ),
        tone: mapWorkflowTone(target.status),
        animated:
          target.status === 'Executing' || target.status === 'Checks Passing',
      });
    }
  }

  const totalHeight = Math.max(320, cursorY + 12, lastMsBottom + 16);

  return {
    scopeMode,
    focusedRole: effectiveFocusedRole,
    width: CANVAS_WIDTH,
    height: totalHeight,
    lanes,
    nodes,
    edges,
    visibleDeliverablesCount: visibleDeliverableIds.size,
    totalDeliverablesCount: yard.workflows.length,
    hiddenRoles,
  };
}

export function addContextualSubtaskStage(
  yard: YardWorkspace,
  workflowId: string,
  input: AddSubtaskStageInput,
  actorName: string
): { error?: string; yard?: YardWorkspace; stageId?: string } {
  const rawLabel = input.label.trim();
  if (!rawLabel) {
    return { error: 'Enter a task title for this workflow branch.' };
  }

  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable branch not found.' };
  }
  if (target.status === 'Verified') {
    return {
      error:
        'This deliverable is already signed off. Flag a regression before branching additional tasks.',
    };
  }

  const nextIndex = target.stages.length + 1;
  const formattedPrefix = String(nextIndex).padStart(2, '0');
  const label = /^\d+\./.test(rawLabel)
    ? rawLabel
    : `${formattedPrefix}. ${rawLabel}`;
  const stageId = `s${nextIndex}-${Date.now().toString(36).slice(-4)}`;

  const nextStage = {
    id: stageId,
    label,
    completed: false,
    aiAssisted: Boolean(input.aiAssisted),
    aiNote: input.aiNote?.trim() || undefined,
  };

  const event: YardActivityEvent = {
    id: `act-subbranch-${workflowId}-${stageId}`,
    timestamp: 'Just now',
    actorName,
    kind: 'workflow',
    summary: `Added branch step "${label}" into ${target.title} (${target.assigneeRole})`,
  };

  return {
    stageId,
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) => {
        if (wf.id !== workflowId) return wf;
        return {
          ...wf,
          stages: [...wf.stages, nextStage],
          ciStatus: wf.ciStatus === 'Passed' ? 'Pending' : wf.ciStatus,
          status: wf.status === 'Scoped' ? 'Scoped' : 'Executing',
        };
      }),
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function addContextualRoleDeliverable(
  yard: YardWorkspace,
  input: AddRoleDeliverableInput,
  actorName: string
): { error?: string; yard?: YardWorkspace; workflowId?: string } {
  const title = input.title.trim();
  if (!title) {
    return { error: 'Enter a title for the new workflow branch.' };
  }

  const matchingMember =
    (input.assigneePersonId
      ? yard.members.find((m) => m.personId === input.assigneePersonId)
      : undefined) ??
    yard.members.find((m) => m.role === input.role) ??
    yard.members[0];

  const assigneePersonId =
    input.assigneePersonId || matchingMember?.personId || yard.createdByPersonId;
  const role: YardRole = input.role;
  const branchSlug = slugifyBranch(title).slice(0, 28);
  const branchPrefix = getBranchPrefixForRole(role);
  const workflowId = `wf-${Date.now().toString(36)}-${branchSlug.slice(0, 6)}`;
  const aiTool = input.aiTool?.trim() || 'Gemini 4 Hydrogen + Cursor';

  const cleanSubtasks = (input.subtasks ?? [])
    .map((s) => s.trim())
    .filter(Boolean);

  const stages =
    cleanSubtasks.length > 0
      ? cleanSubtasks.map((taskLabel, idx) => ({
          id: `s${idx + 1}`,
          label: /^\d+\./.test(taskLabel)
            ? taskLabel
            : `${String(idx + 1).padStart(2, '0')}. ${taskLabel}`,
          completed: false,
          aiAssisted: idx > 0,
        }))
      : [
          {
            id: 's1',
            label: `01. Lock ${role.toLowerCase()} contract & acceptance boundaries`,
            completed: false,
            aiAssisted: false,
          },
          {
            id: 's2',
            label: `02. Build contextual implementation + unit assertions`,
            completed: false,
            aiAssisted: true,
            aiNote: `${aiTool} scoped implementation`,
          },
          {
            id: 's3',
            label: `03. Verify preview integration & CI checks`,
            completed: false,
            aiAssisted: true,
            aiNote: 'Automated CI sweep before sign-off',
          },
        ];

  const newWorkflow: WorkflowDeliverable = {
    id: workflowId,
    title,
    domainConstraint:
      input.domainConstraint?.trim() ||
      `Contextual ${role} branch scoped inside ${yard.name} without regressing adjacent milestones.`,
    architecturalContract:
      input.architecturalContract?.trim() ||
      `Decouple deterministic logic from view bindings on ${branchPrefix}/${branchSlug}.`,
    definitionOfDone:
      input.definitionOfDone?.trim() ||
      `All ${stages.length} branch checks complete and CI passes green before owner sign-off.`,
    assigneePersonId,
    assigneeRole: role,
    branchName: `${branchPrefix}/${branchSlug}`,
    aiTool,
    stages,
    commits: [],
    ciStatus: 'Pending',
    status: 'Scoped',
    previewUrl: `preview.${slugifyBranch(yard.name)}.yard/${branchSlug}`,
  };

  const targetMilestoneId =
    input.milestoneId ||
    yard.milestones?.find((m) => m.status === 'In Progress')?.id ||
    yard.milestones?.[0]?.id;

  const updatedMilestones = (yard.milestones ?? []).map((ms) => {
    if (ms.id !== targetMilestoneId) return ms;
    return {
      ...ms,
      linkedWorkflowIds: [...ms.linkedWorkflowIds, workflowId],
      status: ms.status === 'Completed' ? ('In Progress' as const) : ms.status,
    };
  });

  const event: YardActivityEvent = {
    id: `act-branch-${workflowId}`,
    timestamp: 'Just now',
    actorName,
    kind: 'workflow',
    summary: `Branched "${title}" into ${role} lane (${newWorkflow.branchName})`,
  };

  return {
    workflowId,
    yard: {
      ...yard,
      workflows: [...yard.workflows, newWorkflow],
      milestones: yard.milestones ? updatedMilestones : undefined,
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export interface GraphViewportTransform {
  x: number;
  y: number;
  scale: number;
}

export const GRAPH_MIN_SCALE = 0.4;
export const GRAPH_MAX_SCALE = 1.6;

export function clampGraphScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(GRAPH_MAX_SCALE, Math.max(GRAPH_MIN_SCALE, Number(scale.toFixed(3))));
}

export function clampGraphTranslation(
  x: number,
  y: number,
  scale: number,
  graphWidth: number,
  graphHeight: number,
  containerWidth: number,
  containerHeight: number
): { x: number; y: number } {
  const scaledW = graphWidth * scale;
  const scaledH = graphHeight * scale;
  const visibleMargin = 96;
  const minX = Math.min(0, visibleMargin - scaledW);
  const maxX = Math.max(visibleMargin, containerWidth - visibleMargin);
  const minY = Math.min(0, visibleMargin - scaledH);
  const maxY = Math.max(visibleMargin, containerHeight - visibleMargin);
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, x))),
    y: Math.round(Math.min(maxY, Math.max(minY, y))),
  };
}

export function computeFitGraphViewport(
  graphWidth: number,
  graphHeight: number,
  containerWidth: number,
  containerHeight: number,
  padding = 24
): GraphViewportTransform {
  if (
    graphWidth <= 0 ||
    graphHeight <= 0 ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return { x: 16, y: 16, scale: 0.9 };
  }
  const availW = Math.max(120, containerWidth - padding * 2);
  const availH = Math.max(120, containerHeight - padding * 2);
  const rawScale = Math.min(availW / graphWidth, availH / graphHeight, 1.05);
  const scale = clampGraphScale(rawScale);
  const x = Math.round((containerWidth - graphWidth * scale) / 2);
  const y = Math.max(
    padding,
    Math.round((containerHeight - graphHeight * scale) / 2)
  );
  return { x, y, scale };
}

export function zoomGraphAtPoint(
  current: GraphViewportTransform,
  nextScaleRaw: number,
  anchorX: number,
  anchorY: number
): GraphViewportTransform {
  const nextScale = clampGraphScale(nextScaleRaw);
  const ratio = nextScale / current.scale;
  const nextX = Math.round(anchorX - (anchorX - current.x) * ratio);
  const nextY = Math.round(anchorY - (anchorY - current.y) * ratio);
  return { x: nextX, y: nextY, scale: nextScale };
}

export function panGraphByDelta(
  current: GraphViewportTransform,
  dx: number,
  dy: number,
  graphWidth: number,
  graphHeight: number,
  containerWidth: number,
  containerHeight: number
): GraphViewportTransform {
  const clamped = clampGraphTranslation(
    current.x + dx,
    current.y + dy,
    current.scale,
    graphWidth,
    graphHeight,
    containerWidth,
    containerHeight
  );
  return { ...current, ...clamped };
}

export interface MinimapMetrics {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  viewRect: { x: number; y: number; width: number; height: number };
}

export function computeMinimapMetrics(params: {
  graphWidth: number;
  graphHeight: number;
  containerWidth: number;
  containerHeight: number;
  viewport: GraphViewportTransform;
  minimapWidth?: number;
  minimapHeight?: number;
  padding?: number;
}): MinimapMetrics {
  const width = params.minimapWidth ?? 164;
  const height = params.minimapHeight ?? 100;
  const padding = params.padding ?? 8;
  const scale = Math.min(
    (width - padding * 2) / Math.max(1, params.graphWidth),
    (height - padding * 2) / Math.max(1, params.graphHeight)
  );
  const offsetX = (width - params.graphWidth * scale) / 2;
  const offsetY = (height - params.graphHeight * scale) / 2;

  const safeScale = Math.max(0.05, params.viewport.scale);
  const rawLeft = (-params.viewport.x / safeScale) * scale + offsetX;
  const rawTop = (-params.viewport.y / safeScale) * scale + offsetY;
  const rawW = (params.containerWidth / safeScale) * scale;
  const rawH = (params.containerHeight / safeScale) * scale;

  const clampedW = Math.min(width - 2, Math.max(14, rawW));
  const clampedH = Math.min(height - 2, Math.max(10, rawH));
  const clampedX = Math.max(1, Math.min(width - clampedW - 1, rawLeft));
  const clampedY = Math.max(1, Math.min(height - clampedH - 1, rawTop));

  return {
    width,
    height,
    scale,
    offsetX,
    offsetY,
    viewRect: {
      x: clampedX,
      y: clampedY,
      width: clampedW,
      height: clampedH,
    },
  };
}

export function computeViewportForMinimapPoint(params: {
  minimapX: number;
  minimapY: number;
  metrics: MinimapMetrics;
  graphWidth: number;
  graphHeight: number;
  containerWidth: number;
  containerHeight: number;
  viewport: GraphViewportTransform;
}): GraphViewportTransform {
  const worldX =
    (params.minimapX - params.metrics.offsetX) /
    Math.max(0.0001, params.metrics.scale);
  const worldY =
    (params.minimapY - params.metrics.offsetY) /
    Math.max(0.0001, params.metrics.scale);

  const desiredX = params.containerWidth / 2 - worldX * params.viewport.scale;
  const desiredY = params.containerHeight / 2 - worldY * params.viewport.scale;

  const clamped = clampGraphTranslation(
    desiredX,
    desiredY,
    params.viewport.scale,
    params.graphWidth,
    params.graphHeight,
    params.containerWidth,
    params.containerHeight
  );

  return {
    ...params.viewport,
    ...clamped,
  };
}
