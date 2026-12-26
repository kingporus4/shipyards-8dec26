import {
  BUILDER_TRUST_TELEMETRY,
  type BuilderTrustTelemetry,
  type TroubleshootingEvent,
} from '../data/founderOnboardingData';
import type { BuilderProfile, YardProject } from '../data/shipyardsData';
import type {
  DeliverableReviewNote,
  DeliverableReviewVerdict,
  FounderSatisfactionReview,
  MilestoneStatus,
  PersonEntity,
  WorkflowCommit,
  WorkflowDeliverable,
  WorkflowRecoveryEntry,
  WorkflowStage,
  WorkflowStatus,
  YardActivityEvent,
  YardEscrowPhase,
  YardMilestone,
  YardWorkspace,
} from '../data/yardPipelineData';
import type { FounderSandboxDeal } from './founderOnboardingLogic';

export type PipelinePhaseId =
  | 'backlog'
  | 'ai-execution'
  | 'ci-review'
  | 'verification';

export interface PipelinePhaseDefinition {
  id: PipelinePhaseId;
  step: string;
  label: string;
  description: string;
  status: WorkflowStatus;
}

export const PIPELINE_PHASES: PipelinePhaseDefinition[] = [
  {
    id: 'backlog',
    step: '01',
    label: 'Backlog',
    description: 'Spec & domain constraints locked',
    status: 'Scoped',
  },
  {
    id: 'ai-execution',
    step: '02',
    label: 'AI Execution',
    description: 'Active Cursor / Claude stage loop',
    status: 'Executing',
  },
  {
    id: 'ci-review',
    step: '03',
    label: 'CI & Review',
    description: 'Branch commits & checks passing',
    status: 'Checks Passing',
  },
  {
    id: 'verification',
    step: '04',
    label: 'Verification',
    description: 'Owner sign-off & expertise logged',
    status: 'Verified',
  },
];

export type YardRole =
  | 'Founder / Product owner'
  | 'Software architect'
  | 'Frontend developer'
  | 'Backend developer'
  | 'Designer';

export interface CreateYardInput {
  name: string;
  domain: string;
  tagline: string;
  repoPath: string;
  creatorPersonId: string;
  creatorRole: YardRole;
}

export interface CreateWorkflowInput {
  title: string;
  domainConstraint: string;
  architecturalContract: string;
  definitionOfDone: string;
  assigneePersonId: string;
  aiTool: string;
}

export interface PersonExpertiseSummary {
  personId: string;
  yardsCount: number;
  rolesHeld: Array<{ yardName: string; domain: string; role: YardRole }>;
  verifiedCount: number;
  activeCount: number;
  domainsProven: string[];
  scores: {
    domain: number;
    direction: number;
    verification: number;
  };
}

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'yard-item';
}

function deterministicSha(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(7, '0').slice(0, 7);
}

export function createYardWorkspace(
  input: CreateYardInput,
  creatorName: string
): { error?: string; yard?: YardWorkspace } {
  const name = input.name.trim();
  const domain = input.domain.trim();
  const tagline = input.tagline.trim();
  if (!name) {
    return { error: 'Enter a project name for the Yard.' };
  }
  if (!tagline) {
    return { error: 'Describe what this Yard is building.' };
  }

  const slug = slugify(name);
  const cleanRepo =
    input.repoPath.trim() || `github.com/shipyards-org/${slug}`;

  const yard: YardWorkspace = {
    id: `${slug}-${Date.now().toString(36)}`,
    name,
    domain: domain || 'SaaS',
    tagline,
    repoPath: cleanRepo,
    createdByPersonId: input.creatorPersonId,
    createdAt: 'Just now',
    members: [
      {
        personId: input.creatorPersonId,
        role: input.creatorRole,
        joinedAt: 'Just now',
      },
    ],
    workflows: [],
    milestones: [
      {
        id: `ms-${slug}-1`,
        title: `M1 · ${name} architecture & first verified build`,
        targetWindow: 'Sprint 1 · Active',
        status: 'In Progress',
        ownerRole: input.creatorRole,
        linkedWorkflowIds: [],
        summary: `Scope initial deliverables, push verified branch commits, and establish team cadence in ${name}.`,
      },
    ],
    activityLog: [
      {
        id: `act-${Date.now().toString(36)}`,
        timestamp: 'Just now',
        actorName: creatorName,
        kind: 'yard',
        summary: `Created Yard ${name} (${domain || 'SaaS'}) as ${input.creatorRole}`,
      },
    ],
  };

  return { yard };
}

export function inviteCollaboratorToYard(
  yard: YardWorkspace,
  person: PersonEntity,
  role: YardRole,
  actorName: string
): YardWorkspace {
  const existingIdx = yard.members.findIndex((m) => m.personId === person.id);
  const nextMembers =
    existingIdx >= 0
      ? yard.members.map((m, idx) =>
          idx === existingIdx ? { ...m, role } : m
        )
      : [...yard.members, { personId: person.id, role, joinedAt: 'Just now' }];

  const event: YardActivityEvent = {
    id: `act-${Date.now().toString(36)}-${person.id}`,
    timestamp: 'Just now',
    actorName,
    kind: 'member',
    summary:
      existingIdx >= 0
        ? `Updated ${person.name}'s role in ${yard.name} to ${role}`
        : `Invited ${person.name} to ${yard.name} as ${role}`,
  };

  return {
    ...yard,
    members: nextMembers,
    activityLog: [event, ...yard.activityLog],
  };
}

export function createWorkflowDeliverable(
  yard: YardWorkspace,
  input: CreateWorkflowInput,
  actorName: string
): { error?: string; yard?: YardWorkspace; workflowId?: string } {
  const title = input.title.trim();
  const domainConstraint = input.domainConstraint.trim();
  const architecturalContract = input.architecturalContract.trim();
  const definitionOfDone = input.definitionOfDone.trim();

  if (!title) {
    return { error: 'Give the deliverable a concise title.' };
  }
  if (!domainConstraint) {
    return { error: 'Specify the domain constraint or real-world failure mode.' };
  }
  if (!definitionOfDone) {
    return { error: 'Specify the Definition of Done verification gate.' };
  }

  const member = yard.members.find((m) => m.personId === input.assigneePersonId);
  const assigneeRole: YardRole = member?.role ?? 'Frontend developer';
  const branchSlug = slugify(title).slice(0, 28);
  const workflowId = `wf-${Date.now().toString(36)}`;

  const workflow: WorkflowDeliverable = {
    id: workflowId,
    title,
    domainConstraint,
    architecturalContract:
      architecturalContract ||
      'Isolate core domain invariants in pure TypeScript modules before UI integration.',
    definitionOfDone,
    assigneePersonId: input.assigneePersonId,
    assigneeRole,
    branchName: `feat/${branchSlug}`,
    aiTool: input.aiTool.trim() || 'Claude + Cursor',
    stages: [
      { id: 's1', label: '01. Lock schema & domain constraints', completed: false, aiAssisted: false },
      { id: 's2', label: '02. Execute AI-assisted implementation + tests', completed: false, aiAssisted: true, aiNote: `${input.aiTool.trim() || 'Claude + Cursor'} implementation & unit suite` },
      { id: 's3', label: '03. Verify preview & CI integration suite', completed: false, aiAssisted: true, aiNote: 'AI-assisted regression fixture sweep' },
    ],
    commits: [],
    ciStatus: 'Pending',
    status: 'Scoped',
    previewUrl: `preview.${slugify(yard.name)}.yard/${branchSlug}`,
  };

  const event: YardActivityEvent = {
    id: `act-${workflowId}`,
    timestamp: 'Just now',
    actorName,
    kind: 'workflow',
    summary: `Assigned scoped deliverable "${title}" (${assigneeRole}) on ${workflow.branchName}`,
  };

  return {
    workflowId,
    yard: {
      ...yard,
      workflows: [workflow, ...yard.workflows],
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function delegateWorkflowTask(
  yard: YardWorkspace,
  workflowId: string,
  assigneePersonId: string,
  assigneeName: string,
  actorName: string
): { error?: string; yard?: YardWorkspace } {
  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable not found.' };
  }
  if (target.status === 'Verified') {
    return { error: 'Verified deliverables cannot be reassigned.' };
  }

  const member = yard.members.find((m) => m.personId === assigneePersonId);
  if (!member) {
    return { error: 'Selected collaborator is not a member of this Yard.' };
  }

  if (target.assigneePersonId === assigneePersonId) {
    return { yard };
  }

  const event: YardActivityEvent = {
    id: `act-delegate-${workflowId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: 'workflow',
    summary: `Delegated "${target.title}" to ${assigneeName} (${member.role})`,
  };

  return {
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) =>
        wf.id === workflowId
          ? {
              ...wf,
              assigneePersonId,
              assigneeRole: member.role,
            }
          : wf
      ),
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function toggleWorkflowStage(
  yard: YardWorkspace,
  workflowId: string,
  stageId: string
): YardWorkspace {
  return {
    ...yard,
    workflows: yard.workflows.map((wf) => {
      if (wf.id !== workflowId || wf.status === 'Verified') return wf;
      const stages = wf.stages.map((s) =>
        s.id === stageId ? { ...s, completed: !s.completed } : s
      );
      const anyDone = stages.some((s) => s.completed);
      const nextStatus =
        wf.ciStatus === 'Passed'
          ? 'Checks Passing'
          : anyDone
          ? 'Executing'
          : 'Scoped';
      return {
        ...wf,
        stages,
        status: nextStatus,
      };
    }),
  };
}

export function pushCommitSignal(
  yard: YardWorkspace,
  workflowId: string,
  rawMessage: string,
  authorName: string
): { error?: string; yard?: YardWorkspace } {
  const message = rawMessage.trim();
  if (!message) {
    return { error: 'Enter a commit summary to record the signal.' };
  }

  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable not found.' };
  }

  const commit: WorkflowCommit = {
    sha: deterministicSha(`${workflowId}-${message}-${target.commits.length}`),
    message,
    authorName,
    timeAgo: 'Just now',
    check: 'Tests passed',
  };

  const event: YardActivityEvent = {
    id: `act-commit-${commit.sha}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName: authorName,
    kind: 'commit',
    summary: `Pushed commit ${commit.sha} on ${target.branchName}: ${message}`,
  };

  return {
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) => {
        if (wf.id !== workflowId) return wf;
        const firstIncomplete = wf.stages.find((s) => !s.completed);
        const stages = firstIncomplete
          ? wf.stages.map((s) =>
              s.id === firstIncomplete.id ? { ...s, completed: true } : s
            )
          : wf.stages;

        return {
          ...wf,
          stages,
          commits: [...wf.commits, commit],
          status: wf.ciStatus === 'Passed' ? 'Checks Passing' : 'Executing',
        };
      }),
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function completeCiVerification(
  yard: YardWorkspace,
  workflowId: string,
  actorName: string
): YardWorkspace {
  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) return yard;

  const hadOpenRecovery = (target.recoveryLog ?? []).some((r) => !r.ciRestored);

  const event: YardActivityEvent = {
    id: `act-ci-${workflowId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: hadOpenRecovery ? 'recovery' : 'ci',
    summary: hadOpenRecovery
      ? `Regression resolved & CI passed on ${target.branchName} (${target.title})`
      : `Automated CI suite passed on ${target.branchName} (${target.title})`,
  };

  const nextEscrow = yard.escrow
    ? {
        ...yard.escrow,
        screenshotCaptured: true,
        sandboxHealth: 'Live 200 OK' as const,
        phases: yard.escrow.phases.map((phase) => {
          if (
            yard.escrow!.escrowStatus === 'Dispute Hold · Funds Protected' ||
            phase.state === 'Released'
          ) {
            return phase;
          }
          if (phase.phase === 2 || phase.phase === 3) {
            return { ...phase, state: 'Ready for Sign-off' as const };
          }
          return phase;
        }),
      }
    : undefined;

  return {
    ...yard,
    workflows: yard.workflows.map((wf) => {
      if (wf.id !== workflowId) return wf;
      const nextRecoveryLog = (wf.recoveryLog ?? []).map((entry) =>
        entry.ciRestored
          ? entry
          : {
              ...entry,
              resolution:
                entry.resolution && !entry.resolution.startsWith('Awaiting')
                  ? entry.resolution
                  : 'Recovery commit verified; regression suite & build green.',
              resolvedByName: actorName,
              ciRestored: true,
            }
      );

      return {
        ...wf,
        stages: wf.stages.map((s) => ({ ...s, completed: true })),
        ciStatus: 'Passed',
        sandboxProbeStatus: 'Live 200 OK',
        recoveryLog: nextRecoveryLog,
        status: wf.status === 'Verified' ? 'Verified' : 'Checks Passing',
      };
    }),
    escrow: nextEscrow,
    activityLog: [event, ...yard.activityLog],
  };
}

export function verifyAndShipWorkflow(
  yard: YardWorkspace,
  workflowId: string,
  verifierName: string,
  review?: { rating?: 1 | 2 | 3 | 4 | 5; quote?: string }
): { error?: string; yard?: YardWorkspace } {
  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable not found.' };
  }
  if (target.ciStatus !== 'Passed') {
    return {
      error:
        'Verification gate blocked: automated CI checks must pass before shipping.',
    };
  }
  if (target.status === 'Verified') {
    return { yard };
  }

  const trimmedQuote = review?.quote?.trim();
  const founderReview: FounderSatisfactionReview | undefined =
    trimmedQuote || review?.rating
      ? {
          rating: review?.rating ?? 5,
          quote:
            trimmedQuote ||
            `Verified "${target.title}" cleanly against spec with passing CI gates.`,
          reviewerName: verifierName,
          recordedAt: 'Just now',
        }
      : target.founderReview;

  const events: YardActivityEvent[] = [
    {
      id: `act-verify-${workflowId}-${Date.now().toString(36)}`,
      timestamp: 'Just now',
      actorName: verifierName,
      kind: 'verified',
      summary: `Verified & shipped "${target.title}" (${target.assigneeRole}) into ${yard.name} history`,
    },
  ];

  if (founderReview) {
    events.unshift({
      id: `act-rev-${workflowId}-${Date.now().toString(36)}`,
      timestamp: 'Just now',
      actorName: verifierName,
      kind: 'review',
      summary: `Recorded ${founderReview.rating}/5 founder sign-off review on "${target.title}"`,
    });
  }

  return {
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) =>
        wf.id === workflowId
          ? {
              ...wf,
              status: 'Verified',
              sandboxProbeStatus: 'Live 200 OK',
              verifiedByName: verifierName,
              verifiedAt: 'Just now',
              founderReview,
            }
          : wf
      ),
      activityLog: [...events, ...yard.activityLog],
    },
  };
}

export function computePersonExpertise(
  person: PersonEntity,
  yards: YardWorkspace[]
): PersonExpertiseSummary {
  const rolesHeld: PersonExpertiseSummary['rolesHeld'] = [];
  const domainsSet = new Set<string>();
  let verifiedCount = 0;
  let activeCount = 0;

  for (const yard of yards) {
    const member = yard.members.find((m) => m.personId === person.id);
    if (member) {
      rolesHeld.push({
        yardName: yard.name,
        domain: yard.domain,
        role: member.role,
      });
    }

    for (const wf of yard.workflows) {
      if (wf.assigneePersonId === person.id) {
        if (wf.status === 'Verified') {
          verifiedCount += 1;
          domainsSet.add(yard.domain);
        } else {
          activeCount += 1;
        }
      }
    }
  }

  const boost = Math.min(verifiedCount * 2, 6);
  return {
    personId: person.id,
    yardsCount: rolesHeld.length,
    rolesHeld,
    verifiedCount,
    activeCount,
    domainsProven: Array.from(domainsSet),
    scores: {
      domain: Math.min(99, person.baseScores.domain + (verifiedCount > 0 ? 1 : 0)),
      direction: Math.min(99, person.baseScores.direction + Math.min(verifiedCount, 3)),
      verification: Math.min(99, person.baseScores.verification + boost),
    },
  };
}

export function mapStatusToPhase(status: WorkflowStatus): PipelinePhaseId {
  switch (status) {
    case 'Scoped':
      return 'backlog';
    case 'Executing':
      return 'ai-execution';
    case 'Checks Passing':
      return 'ci-review';
    case 'Verified':
      return 'verification';
  }
}

export function isStageAiAssisted(stage: WorkflowStage): boolean {
  if (typeof stage.aiAssisted === 'boolean') {
    return stage.aiAssisted;
  }
  const lower = stage.label.toLowerCase();
  return (
    lower.includes('ai') ||
    lower.includes('implement') ||
    lower.includes('parser') ||
    lower.includes('test') ||
    lower.includes('build') ||
    lower.includes('synthesize') ||
    lower.includes('generate')
  );
}

export function groupWorkflowsByPhase(
  workflows: WorkflowDeliverable[]
): Record<PipelinePhaseId, WorkflowDeliverable[]> {
  const grouped: Record<PipelinePhaseId, WorkflowDeliverable[]> = {
    backlog: [],
    'ai-execution': [],
    'ci-review': [],
    verification: [],
  };

  for (const wf of workflows) {
    grouped[mapStatusToPhase(wf.status)].push(wf);
  }
  return grouped;
}

export function moveWorkflowToPhase(
  yard: YardWorkspace,
  workflowId: string,
  targetPhase: PipelinePhaseId,
  actorName: string
): { error?: string; yard?: YardWorkspace } {
  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable not found.' };
  }

  const currentPhase = mapStatusToPhase(target.status);
  if (currentPhase === targetPhase) {
    return { yard };
  }

  if (target.status === 'Verified') {
    return {
      error: 'Verified deliverables are sealed in Yard history.',
    };
  }

  if (targetPhase === 'verification') {
    return verifyAndShipWorkflow(yard, workflowId, actorName);
  }

  if (targetPhase === 'ci-review') {
    return { yard: completeCiVerification(yard, workflowId, actorName) };
  }

  if (targetPhase === 'ai-execution') {
    const firstAiStage = target.stages.find((s) => isStageAiAssisted(s)) ?? target.stages[0];
    const event: YardActivityEvent = {
      id: `act-phase-${workflowId}-${Date.now().toString(36)}`,
      timestamp: 'Just now',
      actorName,
      kind: 'workflow',
      summary: `Moved "${target.title}" into AI Execution (${target.aiTool})`,
    };
    return {
      yard: {
        ...yard,
        workflows: yard.workflows.map((wf) => {
          if (wf.id !== workflowId) return wf;
          const anyCompleted = wf.stages.some((s) => s.completed);
          const nextStages = anyCompleted
            ? wf.stages
            : wf.stages.map((s) =>
                s.id === firstAiStage?.id ? { ...s, completed: true } : s
              );
          return {
            ...wf,
            stages: nextStages,
            ciStatus: wf.ciStatus === 'Passed' ? 'Pending' : wf.ciStatus,
            status: 'Executing',
          };
        }),
        activityLog: [event, ...yard.activityLog],
      },
    };
  }

  // targetPhase === 'backlog'
  const event: YardActivityEvent = {
    id: `act-backlog-${workflowId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: 'workflow',
    summary: `Returned "${target.title}" to Backlog phase`,
  };
  return {
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) =>
        wf.id === workflowId
          ? {
              ...wf,
              stages: wf.stages.map((s) => ({ ...s, completed: false })),
              ciStatus: 'Pending',
              status: 'Scoped',
            }
          : wf
      ),
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export type VerificationBadgeState =
  | 'passed'
  | 'running'
  | 'attention'
  | 'pending';

export type VerificationAccentTone = 'emerald' | 'amber';

export interface VerificationStatusInfo {
  state: VerificationBadgeState;
  tone: VerificationAccentTone;
  label: string;
  pipelineDetail: string;
  checksCompleted: number;
  checksTotal: number;
}

export function deriveVerificationStatus(
  workflow: WorkflowDeliverable,
  isCiRunning = false
): VerificationStatusInfo {
  if (isCiRunning) {
    return {
      state: 'running',
      tone: 'amber',
      label: 'CI Running',
      pipelineDetail: 'Executing tests & build gate…',
      checksCompleted: workflow.commits.length > 0 ? 1 : 0,
      checksTotal: 2,
    };
  }

  if (workflow.status === 'Verified') {
    return {
      state: 'passed',
      tone: 'emerald',
      label: 'CI Verified',
      pipelineDetail: workflow.verifiedByName
        ? `Pipeline green · Signed off by ${workflow.verifiedByName}`
        : 'All CI/CD pipeline gates verified',
      checksCompleted: 2,
      checksTotal: 2,
    };
  }

  if (workflow.ciStatus === 'Passed') {
    return {
      state: 'passed',
      tone: 'emerald',
      label: 'CI Passed',
      pipelineDetail: 'Tests & build green · Ready for sign-off',
      checksCompleted: 2,
      checksTotal: 2,
    };
  }

  const allStagesDone =
    workflow.stages.length > 0 && workflow.stages.every((s) => s.completed);

  if (workflow.status === 'Executing' && allStagesDone) {
    return {
      state: 'attention',
      tone: 'amber',
      label: 'Attention · Run CI',
      pipelineDetail: 'All stages complete · Trigger CI verification gate',
      checksCompleted: 1,
      checksTotal: 2,
    };
  }

  if (workflow.status === 'Executing') {
    return {
      state: 'pending',
      tone: 'amber',
      label: 'CI Pending',
      pipelineDetail:
        workflow.commits.length > 0
          ? 'Commits pushed · Awaiting full CI run'
          : 'AI execution active · Awaiting CI run',
      checksCompleted: workflow.commits.length > 0 ? 1 : 0,
      checksTotal: 2,
    };
  }

  return {
    state: 'pending',
    tone: 'amber',
    label: 'CI Queued',
    pipelineDetail: 'Scoped in backlog · CI starts in execution',
    checksCompleted: 0,
    checksTotal: 2,
  };
}

export interface DashboardCommitItem extends WorkflowCommit {
  workflowId: string;
  workflowTitle: string;
  branchName: string;
}

export interface DashboardMilestoneSummary {
  milestone: YardMilestone;
  effectiveStatus: MilestoneStatus;
  linkedTotal: number;
  linkedVerified: number;
  progressPct: number;
}

export interface YardDashboardSummary {
  activeTasks: WorkflowDeliverable[];
  myActiveTasks: WorkflowDeliverable[];
  verifiedTasks: WorkflowDeliverable[];
  ciPassedCount: number;
  ciPendingCount: number;
  recentCommits: DashboardCommitItem[];
  milestones: DashboardMilestoneSummary[];
  completedMilestones: number;
  overallMilestonePct: number;
}

export interface CreateMilestoneInput {
  title: string;
  targetWindow: string;
  ownerRole: YardRole;
  summary: string;
  linkedWorkflowId?: string;
}

export function buildYardDashboardSummary(
  yard: YardWorkspace,
  actingPersonId: string
): YardDashboardSummary {
  const activeTasks = yard.workflows.filter((w) => w.status !== 'Verified');
  const myActiveTasks = activeTasks.filter(
    (w) => w.assigneePersonId === actingPersonId
  );
  const verifiedTasks = yard.workflows.filter((w) => w.status === 'Verified');
  const ciPassedCount = yard.workflows.filter(
    (w) => w.ciStatus === 'Passed' || w.status === 'Verified'
  ).length;
  const ciPendingCount = yard.workflows.length - ciPassedCount;

  const recentCommits: DashboardCommitItem[] = [];
  for (const wf of yard.workflows) {
    for (let i = wf.commits.length - 1; i >= 0; i -= 1) {
      const c = wf.commits[i];
      recentCommits.push({
        ...c,
        workflowId: wf.id,
        workflowTitle: wf.title,
        branchName: wf.branchName,
      });
    }
  }

  // Prioritize freshest signals ("Just now", hours, then days)
  recentCommits.sort((a, b) => {
    const score = (t: string) => {
      if (t === 'Just now') return 0;
      const num = Number.parseInt(t, 10) || 99;
      if (t.includes('h')) return num;
      if (t.includes('d')) return num * 24;
      return 999;
    };
    return score(a.timeAgo) - score(b.timeAgo);
  });

  const rawMilestones = yard.milestones ?? [];
  const milestones: DashboardMilestoneSummary[] = rawMilestones.map((m) => {
    const linked = yard.workflows.filter((w) =>
      m.linkedWorkflowIds.includes(w.id)
    );
    const linkedTotal = linked.length;
    const linkedVerified = linked.filter((w) => w.status === 'Verified').length;

    let progressPct = 0;
    let effectiveStatus: MilestoneStatus = m.status;

    if (m.status === 'Completed') {
      progressPct = 100;
      effectiveStatus = 'Completed';
    } else if (linkedTotal > 0) {
      progressPct = Math.round((linkedVerified / linkedTotal) * 100);
      if (linkedVerified === linkedTotal) {
        effectiveStatus = 'Completed';
      } else if (
        linked.some(
          (w) => w.status === 'Executing' || w.status === 'Checks Passing'
        ) ||
        linkedVerified > 0
      ) {
        effectiveStatus = 'In Progress';
      }
    }

    return {
      milestone: m,
      effectiveStatus,
      linkedTotal,
      linkedVerified,
      progressPct,
    };
  });

  const completedMilestones = milestones.filter(
    (m) => m.effectiveStatus === 'Completed'
  ).length;

  const overallMilestonePct =
    milestones.length === 0
      ? 0
      : Math.round(
          milestones.reduce((acc, m) => acc + m.progressPct, 0) /
            milestones.length
        );

  return {
    activeTasks,
    myActiveTasks,
    verifiedTasks,
    ciPassedCount,
    ciPendingCount,
    recentCommits,
    milestones,
    completedMilestones,
    overallMilestonePct,
  };
}

export function createYardMilestone(
  yard: YardWorkspace,
  input: CreateMilestoneInput,
  actorName: string
): { error?: string; yard?: YardWorkspace } {
  const title = input.title.trim();
  const targetWindow = input.targetWindow.trim() || 'Target · Next sprint';
  const summary = input.summary.trim();

  if (!title) {
    return { error: 'Enter a milestone title.' };
  }
  if (!summary) {
    return { error: 'Summarize what this milestone ships.' };
  }

  const nextMilestone: YardMilestone = {
    id: `ms-${Date.now().toString(36)}`,
    title,
    targetWindow,
    status: 'In Progress',
    ownerRole: input.ownerRole,
    linkedWorkflowIds: input.linkedWorkflowId ? [input.linkedWorkflowId] : [],
    summary,
  };

  const event: YardActivityEvent = {
    id: `act-ms-${nextMilestone.id}`,
    timestamp: 'Just now',
    actorName,
    kind: 'workflow',
    summary: `Added project milestone "${title}" (${targetWindow})`,
  };

  return {
    yard: {
      ...yard,
      milestones: [...(yard.milestones ?? []), nextMilestone],
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function toggleMilestoneStatus(
  yard: YardWorkspace,
  milestoneId: string,
  actorName: string
): YardWorkspace {
  const existing = (yard.milestones ?? []).find((m) => m.id === milestoneId);
  if (!existing) return yard;

  const nextStatus: MilestoneStatus =
    existing.status === 'Completed' ? 'In Progress' : 'Completed';

  const event: YardActivityEvent = {
    id: `act-ms-toggle-${milestoneId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: nextStatus === 'Completed' ? 'verified' : 'workflow',
    summary:
      nextStatus === 'Completed'
        ? `Marked milestone "${existing.title}" completed`
        : `Reopened milestone "${existing.title}"`,
  };

  return {
    ...yard,
    milestones: (yard.milestones ?? []).map((m) =>
      m.id === milestoneId ? { ...m, status: nextStatus } : m
    ),
    activityLog: [event, ...yard.activityLog],
  };
}

export function flagDeliverableRegression(
  yard: YardWorkspace,
  workflowId: string,
  rawTrigger: string,
  actorName: string,
  rawDiagnosis?: string
): { error?: string; yard?: YardWorkspace } {
  const trigger = rawTrigger.trim();
  if (!trigger) {
    return {
      error: 'Describe the failing invariant or regression before flagging.',
    };
  }

  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable not found.' };
  }
  if (target.status === 'Verified') {
    return { error: 'Verified deliverables are sealed in Yard history.' };
  }

  const diagnosis =
    rawDiagnosis?.trim() ||
    `Flagged during CI/review pass on ${target.branchName}; isolated root cause before re-running gate.`;

  const recoveryEntry: WorkflowRecoveryEntry = {
    id: `rec-${workflowId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    trigger,
    diagnosis,
    resolution: 'Awaiting recovery commit & green CI sweep',
    resolvedByName: actorName,
    ciRestored: false,
  };

  const reviewNote: DeliverableReviewNote = {
    id: `rev-${workflowId}-${Date.now().toString(36)}`,
    authorName: actorName,
    role: 'Founder',
    verdict: 'changes-requested',
    note: `Regression flagged: ${trigger}`,
    timestamp: 'Just now',
  };

  const event: YardActivityEvent = {
    id: `act-reg-${workflowId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: 'recovery',
    summary: `Flagged regression on "${target.title}": ${trigger} — returned to AI Execution`,
  };

  return {
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) => {
        if (wf.id !== workflowId) return wf;
        const lastIdx = wf.stages.length - 1;
        return {
          ...wf,
          stages: wf.stages.map((s, idx) =>
            idx === lastIdx ? { ...s, completed: false } : s
          ),
          ciStatus: 'Pending',
          status: 'Executing',
          sandboxProbeStatus: 'Degraded',
          recoveryLog: [recoveryEntry, ...(wf.recoveryLog ?? [])],
          reviewNotes: [reviewNote, ...(wf.reviewNotes ?? [])],
        };
      }),
      escrow: yard.escrow
        ? {
            ...yard.escrow,
            sandboxHealth: 'Demo Screenshot Ready',
          }
        : undefined,
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function addDeliverableReviewNote(
  yard: YardWorkspace,
  workflowId: string,
  input: {
    authorName: string;
    role: YardRole | 'Founder';
    verdict: DeliverableReviewVerdict;
    note: string;
  }
): { error?: string; yard?: YardWorkspace } {
  const note = input.note.trim();
  if (!note) {
    return { error: 'Enter a review comment or architectural sign-off note.' };
  }

  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Deliverable not found.' };
  }

  if (input.verdict === 'changes-requested' && target.status !== 'Verified') {
    return flagDeliverableRegression(yard, workflowId, note, input.authorName);
  }

  const entry: DeliverableReviewNote = {
    id: `rev-${workflowId}-${Date.now().toString(36)}`,
    authorName: input.authorName,
    role: input.role,
    verdict: input.verdict,
    note,
    timestamp: 'Just now',
  };

  const event: YardActivityEvent = {
    id: `act-review-${workflowId}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName: input.authorName,
    kind: 'review',
    summary:
      input.verdict === 'approved'
        ? `Approved spec/PR review on "${target.title}": ${note}`
        : `Review note on "${target.title}": ${note}`,
  };

  return {
    yard: {
      ...yard,
      workflows: yard.workflows.map((wf) =>
        wf.id === workflowId
          ? { ...wf, reviewNotes: [entry, ...(wf.reviewNotes ?? [])] }
          : wf
      ),
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function releaseYardEscrowPhase(
  yard: YardWorkspace,
  phaseNumber: 1 | 2 | 3,
  actorName: string
): { error?: string; yard?: YardWorkspace } {
  const escrow = yard.escrow;
  if (!escrow) {
    return { error: 'No escrow schedule attached to this Yard.' };
  }
  if (escrow.escrowStatus === 'Dispute Hold · Funds Protected') {
    return {
      error:
        'Payout blocked: funds are frozen under Dispute Hold until verification gates pass and the hold is cleared.',
    };
  }

  const targetPhase = escrow.phases.find((p) => p.phase === phaseNumber);
  if (!targetPhase) {
    return { error: 'Escrow phase not found.' };
  }
  if (targetPhase.state === 'Released') {
    return { yard };
  }

  const hasGreenCi = yard.workflows.some(
    (w) => w.ciStatus === 'Passed' || w.status === 'Verified'
  );

  if (phaseNumber === 2 && !escrow.screenshotCaptured && !hasGreenCi) {
    return {
      error:
        'Phase 2 blocked: automated CI checks & build screenshot verification must pass before releasing funds.',
    };
  }

  if (
    phaseNumber === 3 &&
    (!hasGreenCi || escrow.sandboxHealth !== 'Live 200 OK')
  ) {
    return {
      error:
        'Phase 3 blocked: live sandbox URL must probe 200 OK with green CI before final payout release.',
    };
  }

  const nextPhases: YardEscrowPhase[] = escrow.phases.map((p) =>
    p.phase === phaseNumber ? { ...p, state: 'Released' } : p
  );
  const allReleased = nextPhases.every((p) => p.state === 'Released');

  const event: YardActivityEvent = {
    id: `act-escrow-${phaseNumber}-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: 'escrow',
    summary: `Released Phase ${phaseNumber} (${targetPhase.title}) escrow — $${targetPhase.amountUsd}`,
  };

  return {
    yard: {
      ...yard,
      escrow: {
        ...escrow,
        escrowStatus: allReleased
          ? 'All 3 Phases Released'
          : escrow.escrowStatus,
        phases: nextPhases,
      },
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function raiseYardDisputeHold(
  yard: YardWorkspace,
  rawReason: string,
  actorName: string
): { error?: string; yard?: YardWorkspace } {
  if (!yard.escrow) {
    return { error: 'No escrow account attached to this Yard.' };
  }
  const reason =
    rawReason.trim() ||
    'Verification gate discrepancy flagged by owner — holding remaining escrow.';

  const event: YardActivityEvent = {
    id: `act-disp-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: 'dispute',
    summary: `Dispute Hold activated: unreleased escrow frozen (${reason})`,
  };

  return {
    yard: {
      ...yard,
      escrow: {
        ...yard.escrow,
        escrowStatus: 'Dispute Hold · Funds Protected',
        disputeReason: reason,
        phases: yard.escrow.phases.map((p) =>
          p.state === 'Released' ? p : { ...p, state: 'Frozen · Dispute Hold' }
        ),
      },
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function clearYardDisputeHold(
  yard: YardWorkspace,
  actorName: string
): { error?: string; yard?: YardWorkspace } {
  const escrow = yard.escrow;
  if (!escrow) {
    return { error: 'No escrow account attached to this Yard.' };
  }
  const hasGreenCi = yard.workflows.some(
    (w) => w.ciStatus === 'Passed' || w.status === 'Verified'
  );
  if (!hasGreenCi || escrow.sandboxHealth !== 'Live 200 OK') {
    return {
      error:
        'Cannot clear Dispute Hold yet: automated CI checks and Live 200 OK probe must pass first.',
    };
  }

  const event: YardActivityEvent = {
    id: `act-disp-clear-${Date.now().toString(36)}`,
    timestamp: 'Just now',
    actorName,
    kind: 'dispute',
    summary:
      'Verification gates passed (CI + Live 200 OK) — Dispute Hold cleared cleanly',
  };

  return {
    yard: {
      ...yard,
      escrow: {
        ...escrow,
        escrowStatus: 'Escrow Funded · Active',
        disputeReason: null,
        phases: escrow.phases.map((p) => {
          if (p.state === 'Released') return p;
          if (p.phase === 1) return { ...p, state: 'Ready for Sign-off' };
          return {
            ...p,
            state: escrow.screenshotCaptured
              ? 'Ready for Sign-off'
              : 'Held in Escrow',
          };
        }),
      },
      activityLog: [event, ...yard.activityLog],
    },
  };
}

export function promoteSandboxDealToYard(
  yards: YardWorkspace[],
  deal: FounderSandboxDeal
): { yards: YardWorkspace[]; targetYardId: string; alreadyExisted: boolean } {
  const existingByDeal = yards.find((y) => y.sourceDealId === deal.id);
  if (existingByDeal) {
    const updated = {
      ...existingByDeal,
      escrow: {
        founderEmail: deal.founderEmail,
        totalBudgetUsd: deal.spec.estimatedBudgetUsd,
        timelineWeeks: deal.spec.timelineWeeks,
        escrowStatus: deal.escrowState,
        disputeReason: deal.disputeReason,
        sandboxUrl: deal.sandboxUrl,
        sandboxHealth: deal.sandboxHealth,
        screenshotCaptured: deal.screenshotCaptured,
        templateName: deal.templateName,
        phases: deal.milestones,
      },
      workflows: existingByDeal.workflows.map((w) =>
        w.id === deal.workflow.id
          ? {
              ...deal.workflow,
              sandboxProbeStatus:
                deal.sandboxHealth === 'Live 200 OK'
                  ? ('Live 200 OK' as const)
                  : ('Building' as const),
            }
          : w
      ),
    };
    return {
      yards: yards.map((y) => (y.id === existingByDeal.id ? updated : y)),
      targetYardId: existingByDeal.id,
      alreadyExisted: true,
    };
  }

  const slug = slugify(deal.spec.concreteDomain).slice(0, 22);
  const yardId = `yard-${deal.id}`;

  const promotedYard: YardWorkspace = {
    id: yardId,
    name: deal.templateName,
    domain: deal.spec.domainKey,
    tagline: deal.spec.scopeSummary,
    repoPath: `github.com/${slugify(deal.builderName)}/${slug}`,
    createdByPersonId: deal.builderId,
    createdAt: 'Just now',
    sourceDealId: deal.id,
    members: [
      {
        personId: deal.builderId,
        role: 'Backend developer',
        joinedAt: 'Just now',
      },
    ],
    workflows: [
      {
        ...deal.workflow,
        sandboxProbeStatus:
          deal.sandboxHealth === 'Live 200 OK' ? 'Live 200 OK' : 'Building',
      },
    ],
    milestones: deal.milestones.map((m, idx) => ({
      id: `ms-${deal.id}-${m.phase}`,
      title: `Phase ${m.phase} · ${m.title} (${m.pct}%)`,
      targetWindow:
        idx === 0
          ? '5-min concept gate'
          : `Week ${Math.min(deal.spec.timelineWeeks, idx + 1)}`,
      status:
        m.state === 'Released'
          ? 'Completed'
          : idx === 0
          ? 'In Progress'
          : 'Upcoming',
      ownerRole: 'Founder / Product owner',
      linkedWorkflowIds: [deal.workflow.id],
      summary: `${m.deliverableProof} · Escrow tranche $${m.amountUsd}`,
    })),
    escrow: {
      founderEmail: deal.founderEmail,
      totalBudgetUsd: deal.spec.estimatedBudgetUsd,
      timelineWeeks: deal.spec.timelineWeeks,
      escrowStatus: deal.escrowState,
      disputeReason: deal.disputeReason,
      sandboxUrl: deal.sandboxUrl,
      sandboxHealth: deal.sandboxHealth,
      screenshotCaptured: deal.screenshotCaptured,
      templateName: deal.templateName,
      phases: deal.milestones,
    },
    activityLog: [
      {
        id: `act-promote-${deal.id}`,
        timestamp: 'Just now',
        actorName: deal.founderEmail,
        kind: 'escrow',
        summary: `Promoted 5-min sandbox "${deal.templateName}" into live Yard with $${deal.spec.estimatedBudgetUsd} 3-phase escrow`,
      },
      {
        id: `act-sbx-init-${deal.id}`,
        timestamp: 'Just now',
        actorName: deal.builderName,
        kind: 'workflow',
        summary: `Initialized ${deal.workflow.branchName} on Berth #${deal.builderBerth}`,
      },
    ],
  };

  return {
    yards: [promotedYard, ...yards],
    targetYardId: promotedYard.id,
    alreadyExisted: false,
  };
}

export interface YardCliTelemetrySummary {
  liveSandboxesCount: number;
  maxSafeSlots: number;
  commitsPerHour: number;
  aiAssistedPct: number;
  connectedTools: string[];
  openRegressions: number;
  recoveredCount: number;
  memberActiveCounts: Record<string, number>;
}

export function computeYardCliTelemetry(
  yard: YardWorkspace
): YardCliTelemetrySummary {
  const memberActiveCounts: Record<string, number> = {};
  for (const m of yard.members) {
    memberActiveCounts[m.personId] = 0;
  }

  let liveSandboxesCount = 0;
  let totalCommits = 0;
  let totalAiStages = 0;
  let completedAiStages = 0;
  let openRegressions = 0;
  let recoveredCount = 0;
  const tools = new Set<string>();

  for (const wf of yard.workflows) {
    if (wf.status !== 'Verified') {
      memberActiveCounts[wf.assigneePersonId] =
        (memberActiveCounts[wf.assigneePersonId] ?? 0) + 1;
    }
    if (
      wf.sandboxProbeStatus === 'Live 200 OK' ||
      wf.ciStatus === 'Passed' ||
      wf.status === 'Verified'
    ) {
      liveSandboxesCount += 1;
    }
    totalCommits += wf.commits.length;
    if (wf.aiTool) tools.add(wf.aiTool);

    for (const st of wf.stages) {
      if (isStageAiAssisted(st)) {
        totalAiStages += 1;
        if (st.completed) completedAiStages += 1;
      }
    }

    for (const rec of wf.recoveryLog ?? []) {
      if (rec.ciRestored) recoveredCount += 1;
      else openRegressions += 1;
    }
  }

  const maxSafeSlots = Math.max(3, yard.members.length);
  const commitsPerHour = Number(
    Math.max(1.2, Math.min(8.4, totalCommits * 0.65 + yard.workflows.length * 0.4)).toFixed(1)
  );
  const aiAssistedPct =
    totalAiStages === 0 ? 0 : Math.round((completedAiStages / totalAiStages) * 100);

  return {
    liveSandboxesCount,
    maxSafeSlots,
    commitsPerHour,
    aiAssistedPct,
    connectedTools: Array.from(tools),
    openRegressions,
    recoveredCount,
    memberActiveCounts,
  };
}

function mapDomainToCategory(domain: string): YardProject['category'] {
  const lower = domain.toLowerCase();
  if (lower.includes('fintech')) return 'fintech';
  if (lower.includes('health')) return 'health';
  if (lower.includes('commerce') || lower.includes('retail')) return 'commerce';
  if (lower.includes('ai')) return 'ai';
  return 'saas';
}

export function buildGraduatedShowcaseProject(
  yard: YardWorkspace,
  workflow: WorkflowDeliverable,
  people: PersonEntity[],
  builders: BuilderProfile[]
): YardProject {
  const person = people.find((p) => p.id === workflow.assigneePersonId);
  const builder = builders.find((b) => b.id === workflow.assigneePersonId);

  const cleanTitle = workflow.title
    .toLowerCase()
    .startsWith(yard.name.toLowerCase())
    ? workflow.title
    : `${yard.name} · ${workflow.title}`;

  return {
    id: `grad-${yard.id}-${workflow.id}`,
    berthNo: builder?.berth ?? '24',
    title: cleanTitle,
    category: mapDomainToCategory(yard.domain),
    categoryLabel: yard.domain,
    description:
      workflow.founderReview?.quote ??
      `${yard.tagline} Verified & shipped with passing CI checks.`,
    builderName: person?.name ?? builder?.name ?? 'ShipYards Builder',
    builderBerth: builder?.berth ?? '024',
    stack: person?.primaryStack ?? workflow.aiTool,
    state: 'Launched',
    warn: false,
    repoPath: yard.repoPath,
    livePreviewLabel: `${workflow.commits.length} commits verified · ${workflow.previewUrl}`,
    domainNote: workflow.domainConstraint,
    directionNote: workflow.architecturalContract,
    commits:
      workflow.commits.length > 0
        ? workflow.commits.map((c) => ({
            sha: c.sha,
            message: c.message,
            timeAgo: c.timeAgo,
            check: c.check,
          }))
        : [
            {
              sha: deterministicSha(workflow.id),
              message: `Verify & ship ${workflow.title}`,
              timeAgo: workflow.verifiedAt ?? 'Just now',
              check: 'Tests passed',
            },
          ],
  };
}

export type StructuredCliEventKind = 'ci-commit' | 'ci-probe' | 'regression';

export function triggerStructuredCliSignal(
  yard: YardWorkspace,
  workflowId: string,
  kind: StructuredCliEventKind,
  actorName: string
): { error?: string; yard?: YardWorkspace; summary?: string } {
  const target = yard.workflows.find((w) => w.id === workflowId);
  if (!target) {
    return { error: 'Select an active deliverable branch first.' };
  }
  if (target.status === 'Verified') {
    return { error: 'Verified deliverables are sealed; select an active branch.' };
  }

  if (kind === 'ci-commit') {
    const res = pushCommitSignal(
      yard,
      workflowId,
      `CLI verified patch: ${target.title.slice(0, 44)} edge tests`,
      actorName
    );
    if (res.error || !res.yard) return { error: res.error };
    return {
      yard: res.yard,
      summary: `CLI commit pushed to ${target.branchName} with unit checks green.`,
    };
  }

  if (kind === 'ci-probe') {
    const nextYard = completeCiVerification(yard, workflowId, actorName);
    return {
      yard: nextYard,
      summary: `Automated CI & Live 200 OK probe passed for ${target.branchName}.`,
    };
  }

  // regression
  const res = flagDeliverableRegression(
    yard,
    workflowId,
    `CLI regression probe failed on ${target.branchName}`,
    actorName,
    `Isolated edge-case failure via shipyards-cli watch on ${target.previewUrl}`
  );
  if (res.error || !res.yard) return { error: res.error };
  return {
    yard: res.yard,
    summary: `Regression simulated on ${target.branchName} — logged to Troubleshooting Timeline.`,
  };
}

export function syncYardTelemetryWithCustomMap(
  yards: YardWorkspace[],
  baseCustomTelemetry: Record<string, BuilderTrustTelemetry>,
  builders: BuilderProfile[]
): Record<string, BuilderTrustTelemetry> {
  const result: Record<string, BuilderTrustTelemetry> = {};

  const allIds = new Set<string>([
    ...Object.keys(BUILDER_TRUST_TELEMETRY),
    ...Object.keys(baseCustomTelemetry),
    ...builders.map((b) => b.id),
  ]);

  for (const id of allIds) {
    const source = baseCustomTelemetry[id] ?? BUILDER_TRUST_TELEMETRY[id];
    if (!source) continue;
    result[id] = {
      ...source,
      rawMetrics: { ...source.rawMetrics },
      scalabilityTrust: { ...source.scalabilityTrust },
      customerSatisfaction: { ...source.customerSatisfaction },
      cliTracker: {
        ...source.cliTracker,
        liveSandboxUrls: [...source.cliTracker.liveSandboxUrls],
        aiIntegrationDepth: { ...source.cliTracker.aiIntegrationDepth },
        errorHandling: { ...source.cliTracker.errorHandling },
      },
      identityStamp: {
        ...source.identityStamp,
        troubleshootingTimeline: [
          ...source.identityStamp.troubleshootingTimeline,
        ],
      },
    };
  }

  for (const yard of yards) {
    for (const wf of yard.workflows) {
      const telemetry = result[wf.assigneePersonId];
      if (!telemetry) continue;

      // Sync newly shipped / reviewed deliverables into builder trust metrics & satisfaction
      const isLiveShipped =
        wf.status === 'Verified' &&
        (wf.verifiedAt === 'Just now' ||
          Boolean(wf.founderReview) ||
          Boolean(yard.sourceDealId));

      if (isLiveShipped) {
        telemetry.rawMetrics.completedSandboxes += 1;
        telemetry.reliabilityPct = Math.min(99, telemetry.reliabilityPct + 1);
      }

      const approvedReviews = (wf.reviewNotes ?? []).filter(
        (n) => n.verdict === 'approved'
      ).length;
      if (approvedReviews > 0) {
        telemetry.rawMetrics.codeReviewsAccepted += approvedReviews;
      }

      if (wf.founderReview) {
        const prevCount = telemetry.customerSatisfaction.reviewCount;
        const nextCount = prevCount + 1;
        const weightedRating =
          (telemetry.customerSatisfaction.rating * prevCount +
            wf.founderReview.rating) /
          nextCount;
        telemetry.customerSatisfaction = {
          rating: Number(Math.min(5, weightedRating).toFixed(1)),
          reviewCount: nextCount,
          latestQuote: wf.founderReview.quote,
          latestFounder: `${wf.founderReview.reviewerName} · ${yard.name}`,
        };
      }

      // Sync regression recovery entries directly into Professional Identity Stamp timeline
      for (const rec of wf.recoveryLog ?? []) {
        const mappedId = `yard-rec-${rec.id}`;
        const alreadyExists = telemetry.identityStamp.troubleshootingTimeline.some(
          (t) =>
            t.id === mappedId ||
            t.symptom.trim().toLowerCase() === rec.trigger.trim().toLowerCase()
        );
        if (!alreadyExists) {
          const entry: TroubleshootingEvent = {
            id: mappedId,
            when: rec.ciRestored
              ? `${yard.name} · Restored`
              : `${yard.name} · Open`,
            symptom: rec.trigger,
            rootCause: rec.diagnosis,
            resolution: rec.resolution,
            fixSha:
              wf.commits[wf.commits.length - 1]?.sha ??
              deterministicSha(rec.id),
            recoveryMinutes: rec.ciRestored ? 11 : 18,
          };
          if (rec.timestamp === 'Just now') {
            telemetry.identityStamp.troubleshootingTimeline = [
              entry,
              ...telemetry.identityStamp.troubleshootingTimeline,
            ];
          } else {
            telemetry.identityStamp.troubleshootingTimeline = [
              ...telemetry.identityStamp.troubleshootingTimeline,
              entry,
            ];
          }
        }
      }

      // Sync live commits pushed during session into CLI pace
      const freshCommits = wf.commits.filter((c) => c.timeAgo === 'Just now');
      if (freshCommits.length > 0) {
        telemetry.cliTracker.commitsPerHour = Number(
          Math.min(
            9.5,
            telemetry.cliTracker.commitsPerHour + freshCommits.length * 0.2
          ).toFixed(1)
        );
      }

      // Sync live promoted or active 200 OK preview URLs
      if (
        (yard.sourceDealId || freshCommits.length > 0) &&
        (wf.sandboxProbeStatus === 'Live 200 OK' || wf.ciStatus === 'Passed') &&
        !telemetry.cliTracker.liveSandboxUrls.includes(wf.previewUrl)
      ) {
        telemetry.cliTracker.liveSandboxUrls = [
          wf.previewUrl,
          ...telemetry.cliTracker.liveSandboxUrls,
        ].slice(0, telemetry.cliTracker.maxSafeConcurrency);
        telemetry.cliTracker.activeConcurrency = Math.min(
          telemetry.cliTracker.maxSafeConcurrency,
          Math.max(
            telemetry.cliTracker.activeConcurrency,
            telemetry.cliTracker.liveSandboxUrls.length
          )
        );
      }
    }
  }

  return result;
}

export type DeliverableFilterMode = 'all' | 'mine' | 'ci-ready' | 'verified';

export function filterDeliverablesForView(
  workflows: WorkflowDeliverable[],
  filterMode: DeliverableFilterMode,
  actingPersonId: string,
  query = '',
  people: PersonEntity[] = []
): WorkflowDeliverable[] {
  let base: WorkflowDeliverable[];
  if (filterMode === 'mine') {
    base = workflows.filter(
      (w) => w.assigneePersonId === actingPersonId && w.status !== 'Verified'
    );
  } else if (filterMode === 'ci-ready') {
    base = workflows.filter((w) => w.status === 'Checks Passing');
  } else if (filterMode === 'verified') {
    base = workflows.filter((w) => w.status === 'Verified');
  } else {
    base = [
      ...workflows.filter((w) => w.status !== 'Verified'),
      ...workflows.filter((w) => w.status === 'Verified'),
    ];
  }

  const q = query.trim().toLowerCase();
  if (!q) return base;

  return base.filter((w) => {
    const ownerName =
      people.find((p) => p.id === w.assigneePersonId)?.name ?? '';
    const haystack = [
      w.title,
      w.branchName,
      w.domainConstraint,
      w.aiTool,
      w.assigneeRole,
      w.status,
      ownerName,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export type ActivityCategoryFilter =
  | 'all'
  | 'engineering'
  | 'reviews'
  | 'operations';

export function filterYardActivity(
  events: YardActivityEvent[],
  category: ActivityCategoryFilter
): YardActivityEvent[] {
  if (category === 'all') return events;
  if (category === 'engineering') {
    return events.filter(
      (e) =>
        e.kind === 'commit' ||
        e.kind === 'ci' ||
        e.kind === 'recovery' ||
        e.kind === 'workflow'
    );
  }
  if (category === 'reviews') {
    return events.filter((e) => e.kind === 'verified' || e.kind === 'review');
  }
  return events.filter(
    (e) =>
      e.kind === 'yard' ||
      e.kind === 'member' ||
      e.kind === 'escrow' ||
      e.kind === 'dispute'
  );
}

export interface NextDeliverableAction {
  kind: 'start-execution' | 'run-ci' | 'verify-ship' | 'graduate' | 'none';
  label: string;
}

export function getNextDeliverableAction(
  workflow: WorkflowDeliverable,
  isCiRunning = false,
  isGraduated = false
): NextDeliverableAction {
  if (workflow.status === 'Scoped') {
    return { kind: 'start-execution', label: 'Start build' };
  }
  if (workflow.status === 'Executing') {
    return {
      kind: 'run-ci',
      label: isCiRunning ? 'Running CI…' : 'Run CI checks',
    };
  }
  if (workflow.status === 'Checks Passing') {
    return { kind: 'verify-ship', label: 'Review & ship' };
  }
  if (!isGraduated) {
    return { kind: 'graduate', label: 'Publish to showcase' };
  }
  return { kind: 'none', label: 'In showcase' };
}

export interface DeliverablePreviewAudit {
  endpointUrl: string;
  httpStatus: '200 OK · TLS Verified' | '412 Awaiting Green CI' | 'Queued';
  isLive: boolean;
  latencyMs: number;
  headSha: string;
  suiteSummary: string;
  assertions: Array<{ label: string; detail: string; passed: boolean }>;
}

export function buildDeliverablePreviewAudit(
  workflow: WorkflowDeliverable,
  yardName: string
): DeliverablePreviewAudit {
  const isLive =
    workflow.status === 'Verified' ||
    workflow.status === 'Checks Passing' ||
    workflow.sandboxProbeStatus === 'Live 200 OK';
  const headSha =
    workflow.commits[workflow.commits.length - 1]?.sha ??
    deterministicSha(`${yardName}-${workflow.id}`);
  const latencySeed = parseInt(headSha.slice(0, 2), 16) || 28;
  const latencyMs = 19 + (latencySeed % 42);
  const completedStages = workflow.stages.filter((s) => s.completed).length;

  return {
    endpointUrl: workflow.previewUrl,
    httpStatus: isLive
      ? '200 OK · TLS Verified'
      : workflow.status === 'Executing'
      ? '412 Awaiting Green CI'
      : 'Queued',
    isLive,
    latencyMs,
    headSha,
    suiteSummary: isLive
      ? `All checks passed on ${workflow.branchName}`
      : `${completedStages}/${workflow.stages.length} execution steps completed`,
    assertions: [
      {
        label: 'Domain invariant fixture',
        detail: workflow.domainConstraint,
        passed: completedStages >= 1 && workflow.status !== 'Scoped',
      },
      {
        label: 'Architecture boundary check',
        detail: workflow.architecturalContract,
        passed: completedStages >= 2 && workflow.commits.length > 0,
      },
      {
        label: 'Definition of Done contract',
        detail: workflow.definitionOfDone,
        passed: workflow.ciStatus === 'Passed' || workflow.status === 'Verified',
      },
    ],
  };
}

export function suggestRoleForBuilder(builder: BuilderProfile): YardRole {
  const text = `${builder.domain} ${builder.stackSummary}`.toLowerCase();
  if (text.includes('design') || text.includes('ui')) return 'Designer';
  if (text.includes('architect') || text.includes('infra')) {
    return 'Software architect';
  }
  if (
    text.includes('node') ||
    text.includes('postgres') ||
    text.includes('fastapi') ||
    text.includes('python') ||
    text.includes('ledger')
  ) {
    return 'Backend developer';
  }
  return 'Frontend developer';
}

export function resolvePersonForBuilder(
  builder: BuilderProfile,
  people: PersonEntity[]
): PersonEntity {
  const existing = people.find(
    (p) =>
      p.id === builder.id ||
      p.name.toLowerCase() === builder.name.toLowerCase()
  );
  if (existing) return existing;

  return {
    id: builder.id,
    name: builder.name,
    handle: builder.latestLaunch.repo.split('/')[1] || slugify(builder.name),
    initials: builder.initials,
    location: builder.location,
    primaryStack: builder.stackSummary,
    defaultTools: builder.tools,
    baseScores: builder.scores,
  };
}



