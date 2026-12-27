import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  CircleDot,
  Copy,
  Cpu,
  ExternalLink,
  Flag,
  FolderGit2,
  GitBranch,
  History,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import {
  BUILDERS,
  type BuilderProfile,
  type YardProject,
} from '../data/shipyardsData';
import {
  INITIAL_YARDS,
  PEOPLE_DIRECTORY,
  YARD_ROLES,
  type DeliverableReviewVerdict,
  type YardWorkspace as YardWorkspaceModel,
} from '../data/yardPipelineData';
import {
  addDeliverableReviewNote,
  buildGraduatedShowcaseProject,
  clearYardDisputeHold,
  completeCiVerification,
  computePersonExpertise,
  createWorkflowDeliverable,
  createYardMilestone,
  createYardWorkspace,
  delegateWorkflowTask,
  filterYardActivity,
  flagDeliverableRegression,
  inviteCollaboratorToYard,
  moveWorkflowToPhase,
  pushCommitSignal,
  raiseYardDisputeHold,
  releaseYardEscrowPhase,
  resolvePersonForBuilder,
  toggleMilestoneStatus,
  toggleWorkflowStage,
  triggerStructuredCliSignal,
  verifyAndShipWorkflow,
  type ActivityCategoryFilter,
  type CreateMilestoneInput,
  type CreateWorkflowInput,
  type CreateYardInput,
  type PipelinePhaseId,
  type StructuredCliEventKind,
  type YardRole,
} from '../utils/yardPipelineLogic';
import {
  addContextualRoleDeliverable,
  addContextualSubtaskStage,
  computeWorkGraphMetrics,
  type AddRoleDeliverableInput,
  type AddSubtaskStageInput,
} from '../utils/workflowGraphLogic';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from '../utils/founderOnboardingLogic';
import type { PlatformSession } from '../utils/authLogic';
import { computeWorkspaceMomentum } from '../utils/yardMomentumLogic';
import {
  formatRelativeGitHubTimestamp,
  parseGitHubRepoSlug,
  type GitHubRepoStatusResult,
} from '../utils/githubStatusLogic';
import { computeYardSetupChecklist } from '../utils/yardOnboardingLogic';
import {
  YardDeliverablesView,
  type DeliverablesViewMode,
} from './YardDeliverablesView';
import { YardAiStudioView } from './YardAiStudioView';
import { YardWorkGraphView } from './YardWorkGraphView';
import { YardMilestonesView } from './YardMilestonesView';
import { AssignWorkflowModal, CreateYardModal } from './YardModals';
import {
  AnimatedCounter,
  ArchitecturalBackdrop,
  CaliperFrame,
  PRECISION_EASE,
  PRECISION_SPRING,
  PrecisionProgressBar,
  SpotlightSurface,
} from './PrecisionPrimitives';

type WorkspaceTab =
  | 'deliverables'
  | 'work-graph'
  | 'ai-studio'
  | 'milestones'
  | 'team'
  | 'activity';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export type YardExternalCommand =
  | {
      id: number;
      type:
        | 'new-deliverable'
        | 'new-yard'
        | 'tab-deliverables'
        | 'tab-work-graph'
        | 'tab-ai-studio'
        | 'tab-milestones'
        | 'tab-team'
        | 'tab-activity';
    }
  | null;

interface YardWorkspaceProps {
  session?: PlatformSession | null;
  yards: YardWorkspaceModel[];
  onYardsChange: React.Dispatch<React.SetStateAction<YardWorkspaceModel[]>>;
  activeYardId: string;
  onSelectYardId: (yardId: string) => void;
  graduatedProjects: YardProject[];
  builders?: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  externalCommand?: YardExternalCommand;
  showcaseCount?: number;
  onOpenShowcase?: () => void;
  onGraduateProject: (project: YardProject) => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onResetWorkspaceDemo: () => void;
}

export function YardWorkspace({
  session = null,
  yards,
  onYardsChange,
  activeYardId,
  onSelectYardId,
  graduatedProjects,
  builders = BUILDERS,
  customTelemetry,
  externalCommand = null,
  showcaseCount = 0,
  onOpenShowcase,
  onGraduateProject,
  onInspectBuilder,
  onResetWorkspaceDemo,
}: YardWorkspaceProps) {
  const [actingPersonId, setActingPersonId] = useState<string>(() => {
    if (session?.id && PEOPLE_DIRECTORY.some((p) => p.id === session.id)) {
      return session.id;
    }
    return PEOPLE_DIRECTORY[0].id;
  });

  useEffect(() => {
    if (session?.id && PEOPLE_DIRECTORY.some((p) => p.id === session.id)) {
      setActingPersonId(session.id);
    }
  }, [session?.id]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('deliverables');
  const [deliverablesViewMode, setDeliverablesViewMode] =
    useState<DeliverablesViewMode>('list');
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(
    null
  );
  const [activityFilter, setActivityFilter] =
    useState<ActivityCategoryFilter>('all');

  const [ciRunningId, setCiRunningId] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  // Team invite form state
  const [invitePersonId, setInvitePersonId] = useState<string>(
    PEOPLE_DIRECTORY[4].id
  );
  const [inviteRole, setInviteRole] = useState<YardRole>('Frontend developer');

  // Modals & local UI feedback
  const [createYardOpen, setCreateYardOpen] = useState(false);
  const [assignWorkflowOpen, setAssignWorkflowOpen] = useState(false);
  const [copiedRepo, setCopiedRepo] = useState(false);
  const [aiStudioWorkflowId, setAiStudioWorkflowId] = useState<string | null>(
    null
  );
  const [workGraphWorkflowId, setWorkGraphWorkflowId] = useState<string | null>(
    null
  );

  // Real-time GitHub repository status sync (server-side /api/github/repo-status)
  const [githubStatusByYard, setGithubStatusByYard] = useState<
    Record<string, GitHubRepoStatusResult>
  >({});
  const [githubRepoOverrideByYard, setGithubRepoOverrideByYard] = useState<
    Record<string, string>
  >({});
  const [githubCheckingYardId, setGithubCheckingYardId] = useState<string | null>(
    null
  );
  const [repoEditorOpen, setRepoEditorOpen] = useState(false);
  const [repoInputValue, setRepoInputValue] = useState('');
  const [repoInputError, setRepoInputError] = useState<string | null>(null);

  // Guided first-time setup checklist state (local UI preference persistence only)
  const [setupProgress, setSetupProgress] = useState<{
    githubCheckedYardIds: string[];
    visitedWorkGraphYardIds: string[];
    deliverableActivityYardIds: string[];
    dismissedYardIds: string[];
  }>(() => {
    try {
      const raw = window.localStorage.getItem('shipyards-setup-progress-v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            githubCheckedYardIds: Array.isArray(parsed.githubCheckedYardIds)
              ? parsed.githubCheckedYardIds
              : [],
            visitedWorkGraphYardIds: Array.isArray(parsed.visitedWorkGraphYardIds)
              ? parsed.visitedWorkGraphYardIds
              : [],
            deliverableActivityYardIds: Array.isArray(
              parsed.deliverableActivityYardIds
            )
              ? parsed.deliverableActivityYardIds
              : [],
            dismissedYardIds: Array.isArray(parsed.dismissedYardIds)
              ? parsed.dismissedYardIds
              : [],
          };
        }
      }
    } catch {
      // Ignore storage failures
    }
    return {
      githubCheckedYardIds: [],
      visitedWorkGraphYardIds: [],
      deliverableActivityYardIds: [],
      dismissedYardIds: [],
    };
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'shipyards-setup-progress-v1',
        JSON.stringify(setupProgress)
      );
    } catch {
      // Ignore storage failures
    }
  }, [setupProgress]);

  const mergedPeople = useMemo(() => {
    const existingIds = new Set(PEOPLE_DIRECTORY.map((p) => p.id));
    const additions = builders
      .filter((b) => !existingIds.has(b.id))
      .map((b) => resolvePersonForBuilder(b, PEOPLE_DIRECTORY));
    return [...PEOPLE_DIRECTORY, ...additions];
  }, [builders]);

  useEffect(() => {
    if (!externalCommand) return;
    if (externalCommand.type === 'new-deliverable') {
      setActiveTab('deliverables');
      setAssignWorkflowOpen(true);
    } else if (externalCommand.type === 'new-yard') {
      setCreateYardOpen(true);
    } else if (externalCommand.type === 'tab-deliverables') {
      setActiveTab('deliverables');
    } else if (externalCommand.type === 'tab-work-graph') {
      setActiveTab('work-graph');
    } else if (externalCommand.type === 'tab-ai-studio') {
      setActiveTab('ai-studio');
    } else if (externalCommand.type === 'tab-milestones') {
      setActiveTab('milestones');
    } else if (externalCommand.type === 'tab-team') {
      setActiveTab('team');
    } else if (externalCommand.type === 'tab-activity') {
      setActiveTab('activity');
    }
  }, [externalCommand]);

  const activeYard =
    yards.find((y) => y.id === activeYardId) ?? yards[0] ?? INITIAL_YARDS[0];

  const actingPerson =
    mergedPeople.find((p) => p.id === actingPersonId) ?? mergedPeople[0];

  const actingMembership = activeYard.members.find(
    (m) => m.personId === actingPerson.id
  );

  const expertiseList = useMemo(
    () =>
      mergedPeople
        .map((person) => ({
          person,
          summary: computePersonExpertise(person, yards),
        }))
        .sort((a, b) => b.summary.verifiedCount - a.summary.verifiedCount),
    [yards, mergedPeople]
  );

  const graduatedIds = useMemo(
    () => graduatedProjects.map((p) => p.id),
    [graduatedProjects]
  );

  const filteredActivity = useMemo(
    () => filterYardActivity(activeYard.activityLog, activityFilter),
    [activeYard.activityLog, activityFilter]
  );

  function updateActiveYard(
    updater: (yard: YardWorkspaceModel) => YardWorkspaceModel
  ) {
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? updater(y) : y))
    );
  }

  function markSetupFlag(
    field:
      | 'githubCheckedYardIds'
      | 'visitedWorkGraphYardIds'
      | 'deliverableActivityYardIds'
      | 'dismissedYardIds',
    yardId = activeYard.id
  ) {
    setSetupProgress((prev) => {
      if (prev[field].includes(yardId)) return prev;
      return { ...prev, [field]: [...prev[field], yardId] };
    });
  }

  useEffect(() => {
    if (activeTab === 'work-graph') {
      markSetupFlag('visitedWorkGraphYardIds', activeYard.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, activeYard.id]);

  const effectiveRepoPath =
    githubRepoOverrideByYard[activeYard.id] ?? activeYard.repoPath;
  const activeGithubStatus = githubStatusByYard[activeYard.id] ?? null;
  const isCheckingGithub = githubCheckingYardId === activeYard.id;

  const setupChecklist = useMemo(
    () =>
      computeYardSetupChecklist({
        githubChecked: setupProgress.githubCheckedYardIds.includes(
          activeYard.id
        ),
        visitedWorkGraph: setupProgress.visitedWorkGraphYardIds.includes(
          activeYard.id
        ),
        hasDeliverableActivity:
          setupProgress.deliverableActivityYardIds.includes(activeYard.id),
      }),
    [setupProgress, activeYard.id]
  );

  const isSetupDismissed = setupProgress.dismissedYardIds.includes(
    activeYard.id
  );

  async function handleCheckGitHubRepo(rawCandidate?: string) {
    const candidate = (rawCandidate ?? effectiveRepoPath).trim();
    const slug = parseGitHubRepoSlug(candidate);
    if (!slug) {
      setRepoEditorOpen(true);
      setRepoInputValue(candidate);
      setRepoInputError('Enter a valid owner/repo slug (for example: vercel/next.js).');
      return;
    }

    setRepoInputError(null);
    setGithubRepoOverrideByYard((prev) => ({
      ...prev,
      [activeYard.id]: `github.com/${slug}`,
    }));
    setGithubCheckingYardId(activeYard.id);
    markSetupFlag('githubCheckedYardIds', activeYard.id);

    try {
      const response = await fetch(
        `/api/github/repo-status?repo=${encodeURIComponent(slug)}`
      );
      const data = (await response.json()) as GitHubRepoStatusResult;
      setGithubStatusByYard((prev) => ({
        ...prev,
        [activeYard.id]: data,
      }));
      if (data.ok) {
        setRepoEditorOpen(false);
      }
    } catch {
      setGithubStatusByYard((prev) => ({
        ...prev,
        [activeYard.id]: {
          ok: false,
          status: 'error',
          repo: slug,
          htmlUrl: `https://github.com/${slug}`,
          defaultBranch: null,
          stars: null,
          openIssues: null,
          isPrivate: null,
          pushedAt: null,
          latestCommit: null,
          message: 'Could not reach the GitHub status endpoint.',
          checkedAt: new Date().toISOString(),
        },
      }));
    } finally {
      setGithubCheckingYardId((prev) => (prev === activeYard.id ? null : prev));
    }
  }

  function handleInspectPerson(personId: string) {
    const matched = builders.find((b) => b.id === personId);
    if (matched) {
      onInspectBuilder(matched);
    }
  }

  function handleCreateYard(input: CreateYardInput): { error?: string } {
    const result = createYardWorkspace(input, actingPerson.name);
    if (result.error || !result.yard) {
      return { error: result.error };
    }
    const createdYard = result.yard;
    onYardsChange((prev) => [createdYard, ...prev]);
    onSelectYardId(createdYard.id);
    setSelectedWorkflowId(null);
    setVerifyNotice(null);
    setActiveTab('deliverables');
    return {};
  }

  function handleAssignWorkflow(
    input: CreateWorkflowInput
  ): { error?: string; workflowId?: string } {
    const result = createWorkflowDeliverable(
      activeYard,
      input,
      actingPerson.name
    );
    if (result.error || !result.yard) {
      return { error: result.error };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? result.yard! : y))
    );
    if (result.workflowId) {
      setSelectedWorkflowId(result.workflowId);
    }
    markSetupFlag('deliverableActivityYardIds', activeYard.id);
    setVerifyNotice(null);
    return { workflowId: result.workflowId };
  }

  function handleLogAiActivity(summary: string) {
    updateActiveYard((y) => ({
      ...y,
      activityLog: [
        {
          id: `act-ai-${Date.now().toString(36)}`,
          timestamp: 'Just now',
          actorName: actingPerson.name,
          kind: 'workflow',
          summary,
        },
        ...y.activityLog,
      ],
    }));
  }

  function handleAddSubtaskStage(
    workflowId: string,
    input: AddSubtaskStageInput
  ): { error?: string; stageId?: string } {
    const result = addContextualSubtaskStage(
      activeYard,
      workflowId,
      input,
      actingPerson.name
    );
    if (result.error || !result.yard) {
      return { error: result.error };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? result.yard! : y))
    );
    return { stageId: result.stageId };
  }

  function handleAddRoleDeliverable(
    input: AddRoleDeliverableInput
  ): { error?: string; workflowId?: string } {
    const result = addContextualRoleDeliverable(
      activeYard,
      input,
      actingPerson.name
    );
    if (result.error || !result.yard) {
      return { error: result.error };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? result.yard! : y))
    );
    if (result.workflowId) {
      setSelectedWorkflowId(result.workflowId);
      setWorkGraphWorkflowId(result.workflowId);
    }
    return { workflowId: result.workflowId };
  }

  function handlePushCommit(
    workflowId: string,
    message: string
  ): { error?: string } {
    const res = pushCommitSignal(
      activeYard,
      workflowId,
      message,
      actingPerson.name
    );
    if (res.error || !res.yard) {
      return { error: res.error ?? 'Could not record commit signal.' };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    return {};
  }

  function handleRunCiChecks(workflowId: string) {
    markSetupFlag('deliverableActivityYardIds', activeYard.id);
    setVerifyNotice(null);
    setCiRunningId(workflowId);
    window.setTimeout(() => {
      onYardsChange((prev) =>
        prev.map((y) =>
          y.id === activeYard.id
            ? completeCiVerification(y, workflowId, 'CI Runner')
            : y
        )
      );
      setCiRunningId(null);
    }, 600);
  }

  function handleVerifyShip(
    workflowId: string,
    review?: { rating?: 1 | 2 | 3 | 4 | 5; quote?: string }
  ) {
    const res = verifyAndShipWorkflow(
      activeYard,
      workflowId,
      actingPerson.name,
      review
    );
    if (res.error || !res.yard) {
      setVerifyNotice(res.error ?? 'Verification blocked.');
      return;
    }
    const updatedYard = res.yard;
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? updatedYard : y))
    );
    const shippedWf = updatedYard.workflows.find((w) => w.id === workflowId);
    if (shippedWf && shippedWf.status === 'Verified') {
      const showcaseCard = buildGraduatedShowcaseProject(
        updatedYard,
        shippedWf,
        mergedPeople,
        builders
      );
      onGraduateProject(showcaseCard);
    }
    setVerifyNotice(
      `Verified by ${actingPerson.name} — published to Shipped Showcase.`
    );
  }

  function handleAdvancePhase(
    workflowId: string,
    targetPhase: PipelinePhaseId,
    review?: { rating?: 1 | 2 | 3 | 4 | 5; quote?: string }
  ) {
    if (targetPhase === 'verification') {
      handleVerifyShip(workflowId, review);
      return;
    }

    const res = moveWorkflowToPhase(
      activeYard,
      workflowId,
      targetPhase,
      actingPerson.name
    );
    if (res.error || !res.yard) {
      setVerifyNotice(res.error ?? 'Phase transition blocked.');
      return;
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    setVerifyNotice(null);
  }

  function handleFlagRegression(
    workflowId: string,
    trigger: string
  ): { error?: string } {
    const res = flagDeliverableRegression(
      activeYard,
      workflowId,
      trigger,
      actingPerson.name
    );
    if (res.error || !res.yard) {
      return { error: res.error ?? 'Could not log regression.' };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    setVerifyNotice(
      'Regression flagged — deliverable returned to Execution until CI re-passes.'
    );
    return {};
  }

  function handleAddReviewNote(
    workflowId: string,
    verdict: DeliverableReviewVerdict,
    note: string
  ): { error?: string } {
    const res = addDeliverableReviewNote(activeYard, workflowId, {
      authorName: actingPerson.name,
      role: actingMembership?.role ?? 'Founder',
      verdict,
      note,
    });
    if (res.error || !res.yard) {
      return { error: res.error ?? 'Could not add review note.' };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    if (verdict === 'changes-requested') {
      setVerifyNotice(
        'Changes requested — deliverable moved back to Execution until CI re-passes.'
      );
    }
    return {};
  }

  function handleStructuredCliEvent(
    workflowId: string,
    kind: StructuredCliEventKind
  ) {
    const res = triggerStructuredCliSignal(
      activeYard,
      workflowId,
      kind,
      actingPerson.name
    );
    if (res.error || !res.yard) {
      setVerifyNotice(res.error ?? 'Signal could not be recorded.');
      return;
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    setVerifyNotice(res.summary ?? null);
  }

  function handleCreateMilestone(
    input: CreateMilestoneInput
  ): { error?: string } {
    const res = createYardMilestone(activeYard, input, actingPerson.name);
    if (res.error || !res.yard) {
      return { error: res.error ?? 'Could not create milestone.' };
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    return {};
  }

  function handleToggleMilestone(milestoneId: string) {
    updateActiveYard((y) =>
      toggleMilestoneStatus(y, milestoneId, actingPerson.name)
    );
  }

  function handleDelegateTask(workflowId: string, assigneePersonId: string) {
    const assignee = mergedPeople.find((p) => p.id === assigneePersonId);
    if (!assignee) return;
    const res = delegateWorkflowTask(
      activeYard,
      workflowId,
      assignee.id,
      assignee.name,
      actingPerson.name
    );
    if (res.error || !res.yard) {
      setVerifyNotice(res.error ?? 'Could not reassign deliverable.');
      return;
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    const memberRole =
      activeYard.members.find((m) => m.personId === assignee.id)?.role ??
      'Collaborator';
    setVerifyNotice(`Assigned deliverable to ${assignee.name} (${memberRole}).`);
  }

  function handleReleaseEscrowPhase(phase: 1 | 2 | 3) {
    const res = releaseYardEscrowPhase(activeYard, phase, actingPerson.name);
    if (res.error || !res.yard) {
      setVerifyNotice(res.error ?? 'Escrow release blocked.');
      return;
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    setVerifyNotice(`Phase ${phase} tranche released by ${actingPerson.name}.`);
  }

  function handleRaiseDisputeHold(reason: string) {
    const res = raiseYardDisputeHold(activeYard, reason, actingPerson.name);
    if (res.yard) {
      onYardsChange((prev) =>
        prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
      );
      setVerifyNotice(
        'Dispute Hold active — remaining tranches frozen until CI & Live 200 OK gates pass.'
      );
    }
  }

  function handleClearDisputeHold() {
    const res = clearYardDisputeHold(activeYard, actingPerson.name);
    if (res.error || !res.yard) {
      setVerifyNotice(res.error ?? 'Verification gates have not passed yet.');
      return;
    }
    onYardsChange((prev) =>
      prev.map((y) => (y.id === activeYard.id ? res.yard! : y))
    );
    setVerifyNotice('Verification gates passed — Dispute Hold cleared.');
  }

  function handleGraduateWorkflow(workflowId: string) {
    const wf = activeYard.workflows.find((w) => w.id === workflowId);
    if (!wf || wf.status !== 'Verified') return;
    const card = buildGraduatedShowcaseProject(
      activeYard,
      wf,
      mergedPeople,
      builders
    );
    onGraduateProject(card);
    setVerifyNotice(`Published "${wf.title}" to Shipped Showcase.`);
  }

  function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    const person = mergedPeople.find((p) => p.id === invitePersonId);
    if (!person) return;
    updateActiveYard((y) =>
      inviteCollaboratorToYard(y, person, inviteRole, actingPerson.name)
    );
  }

  function handleResetDemo() {
    onResetWorkspaceDemo();
    setSelectedWorkflowId(null);
    setVerifyNotice(null);
  }

  const openDeliverablesCount = activeYard.workflows.filter(
    (w) => w.status !== 'Verified'
  ).length;
  const milestonesCount = (activeYard.milestones ?? []).length;

  const workspaceTabs: Array<{
    id: WorkspaceTab;
    label: string;
    count?: number;
    Icon: typeof CircleDot;
  }> = [
    {
      id: 'deliverables',
      label: 'Tasks',
      count: openDeliverablesCount,
      Icon: CircleDot,
    },
    {
      id: 'work-graph',
      label: 'Flowchart',
      count: activeYard.workflows.length,
      Icon: GitBranch,
    },
    {
      id: 'milestones',
      label: 'Milestones',
      count: milestonesCount,
      Icon: Flag,
    },
    { id: 'ai-studio', label: 'AI Studio', Icon: Cpu },
    { id: 'team', label: 'Team', count: activeYard.members.length, Icon: Users },
    {
      id: 'activity',
      label: 'Activity',
      count: activeYard.activityLog.length,
      Icon: History,
    },
  ];

  const momentum = useMemo(
    () => computeWorkspaceMomentum(activeYard),
    [activeYard]
  );

  const workGraphMetrics = useMemo(
    () => computeWorkGraphMetrics(activeYard, mergedPeople),
    [activeYard, mergedPeople]
  );

  const verifiedMilestonesCount = workGraphMetrics.milestoneSummaries.filter(
    (m) => m.status === 'Completed' || m.completionPct === 100
  ).length;

  const activeWorkGraphMilestone =
    workGraphMetrics.milestoneSummaries.find((m) => m.status === 'In Progress') ??
    workGraphMetrics.milestoneSummaries[0] ??
    null;

  const releasedUsd = momentum.escrowReleasedUsd;

  return (
    <div data-testid="yard-workspace-root" className="relative min-w-0">
      <ArchitecturalBackdrop />
      {/* ShipYards Architectural Studio Header */}
      <div className="border-b border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <Layers
                className="h-4 w-4 shrink-0 text-[#A1A1AA]"
                aria-hidden="true"
              />
              <label htmlFor="project-repo-switcher" className="sr-only">
                Select active project workspace
              </label>
              <select
                id="project-repo-switcher"
                aria-label="Select active project"
                value={activeYard.id}
                onChange={(e) => {
                  onSelectYardId(e.target.value);
                  setSelectedWorkflowId(null);
                  setVerifyNotice(null);
                }}
                className="h-8 border border-white/[0.12] bg-[#0D0D10] pr-7 pl-2.5 text-[13px] font-semibold text-[#FAFAFA] transition-colors hover:border-white/[0.26] focus:border-[hsl(var(--ring))] focus:outline-none"
              >
                {yards.map((y) => (
                  <option key={y.id} value={y.id} className="bg-[#111114]">
                    {y.name} · {y.domain}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setCreateYardOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1 border border-white/[0.12] bg-[#09090B] px-2.5 text-[12px] font-medium whitespace-nowrap text-[#D4D4D8] transition-colors hover:border-white/[0.26] hover:bg-[#111114] hover:text-[#FAFAFA]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              New project
            </button>

            <span aria-hidden="true" className="hidden text-[#52525B] sm:inline">
              ·
            </span>

            <div className="hidden items-center gap-2 sm:inline-flex">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(`https://${effectiveRepoPath}`)
                    .catch(() => {});
                  setCopiedRepo(true);
                  window.setTimeout(() => setCopiedRepo(false), 1600);
                }}
                title="Copy connected repository URL"
                className="font-mono-tabular inline-flex items-center gap-1.5 text-[11.5px] text-[#71717A] transition-colors hover:text-[#D4D4D8]"
              >
                <FolderGit2 className="h-3.5 w-3.5 text-[#52525B]" aria-hidden="true" />
                <code className="truncate text-[#A1A1AA]">
                  {effectiveRepoPath}
                </code>
                {copiedRepo ? (
                  <Check className="h-3 w-3 text-[#34D399]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                data-testid="github-sync-check-btn"
                onClick={() => void handleCheckGitHubRepo()}
                disabled={isCheckingGithub}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 border border-white/[0.12] bg-[#0D0D10] px-2.5 text-[11px] font-medium whitespace-nowrap text-[#D4D4D8] transition-colors hover:border-white/[0.26] hover:text-[#FAFAFA] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isCheckingGithub ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isCheckingGithub ? 'Checking…' : 'Check GitHub'}
              </button>
              <button
                type="button"
                data-testid="github-sync-edit-btn"
                onClick={() => {
                  setRepoEditorOpen((open) => !open);
                  setRepoInputValue(
                    parseGitHubRepoSlug(effectiveRepoPath) ?? effectiveRepoPath
                  );
                  setRepoInputError(null);
                }}
                className="text-[11px] text-[#71717A] transition-colors hover:text-[#D4D4D8]"
              >
                {repoEditorOpen ? 'Close' : 'Switch'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px]">
            {activeYard.escrow && (
              <button
                type="button"
                onClick={() => setActiveTab('milestones')}
                className="font-mono-tabular inline-flex items-center gap-1.5 text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
              >
                <span>Escrow</span>
                <span className="text-[#34D399]">
                  ${releasedUsd.toLocaleString()}
                </span>
                <span className="text-[#52525B]">/</span>
                <span>${activeYard.escrow.totalBudgetUsd.toLocaleString()}</span>
              </button>
            )}
            {onOpenShowcase && (
              <button
                type="button"
                onClick={onOpenShowcase}
                className="font-mono-tabular inline-flex items-center gap-1 text-[12px] font-medium whitespace-nowrap text-[#D4D4D8] transition-colors hover:text-[#FAFAFA]"
              >
                <span>Production Archive ({showcaseCount})</span>
                <ArrowUpRight className="h-3 w-3 text-[#71717A]" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Inline Live GitHub Repository Status & Switcher */}
        {(repoEditorOpen || activeGithubStatus) && (
          <div
            data-testid="github-status-strip"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 border border-white/[0.08] bg-[#0D0D10]/90 px-3.5 py-2 text-[12px]"
          >
            {repoEditorOpen ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCheckGitHubRepo(repoInputValue);
                }}
                className="flex w-full flex-wrap items-center gap-2"
              >
                <label htmlFor="github-repo-slug-input" className="sr-only">
                  GitHub repository owner and name
                </label>
                <input
                  id="github-repo-slug-input"
                  data-testid="github-repo-slug-input"
                  type="text"
                  value={repoInputValue}
                  onChange={(e) => {
                    setRepoInputValue(e.target.value);
                    setRepoInputError(null);
                  }}
                  placeholder="owner/repo (e.g. vercel/next.js)"
                  className="font-mono-tabular h-8 min-w-[220px] flex-1 border border-white/[0.14] bg-[#09090B] px-2.5 text-[12px] text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/[0.32] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isCheckingGithub}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 bg-[#FAFAFA] px-3 text-[12px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isCheckingGithub ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  Verify repo
                </button>
                {repoInputError && (
                  <span className="w-full text-[11.5px] text-[#FCA5A5]">
                    {repoInputError}
                  </span>
                )}
              </form>
            ) : activeGithubStatus ? (
              <>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span
                    className={`font-mono-tabular text-[11px] font-medium uppercase ${
                      activeGithubStatus.status === 'live'
                        ? 'text-[#34D399]'
                        : activeGithubStatus.status === 'not_found'
                        ? 'text-[#F59E0B]'
                        : 'text-[#FCA5A5]'
                    }`}
                  >
                    {activeGithubStatus.status === 'live'
                      ? 'GitHub live'
                      : activeGithubStatus.status === 'not_found'
                      ? 'Private or not found'
                      : activeGithubStatus.status === 'rate_limited'
                      ? 'Rate limited'
                      : 'Sync unavailable'}
                  </span>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  {activeGithubStatus.status === 'live' &&
                  activeGithubStatus.latestCommit ? (
                    <span className="min-w-0 truncate text-[#D4D4D8]">
                      <span className="font-mono-tabular text-[#A1A1AA]">
                        {activeGithubStatus.defaultBranch}
                      </span>{' '}
                      ·{' '}
                      <span className="font-mono-tabular text-[#FAFAFA]">
                        {activeGithubStatus.latestCommit.shortSha}
                      </span>{' '}
                      · {activeGithubStatus.latestCommit.message}
                    </span>
                  ) : (
                    <span className="text-[#A1A1AA]">
                      {activeGithubStatus.message}
                    </span>
                  )}
                </div>
                <div className="font-mono-tabular flex shrink-0 items-center gap-3 text-[11px] text-[#71717A]">
                  {activeGithubStatus.latestCommit?.date && (
                    <span>
                      {formatRelativeGitHubTimestamp(
                        activeGithubStatus.latestCommit.date
                      )}
                    </span>
                  )}
                  {activeGithubStatus.htmlUrl &&
                    activeGithubStatus.status === 'live' && (
                      <a
                        href={activeGithubStatus.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#D4D4D8] hover:text-[#FAFAFA]"
                      >
                        GitHub
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      setRepoEditorOpen(true);
                      setRepoInputValue(
                        parseGitHubRepoSlug(effectiveRepoPath) ?? effectiveRepoPath
                      );
                      setRepoInputError(null);
                    }}
                    className="text-[#A1A1AA] hover:text-[#FAFAFA]"
                  >
                    Change repo
                  </button>
                </div>
              </>
            ) : null}
          </div>
        )}

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <motion.div
            key={`yard-title-${activeYard.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: PRECISION_EASE }}
            className="min-w-0"
          >
            <h1
              className="text-[22px] font-semibold tracking-[-0.025em] text-[#FAFAFA] sm:text-[26px]"
              style={{ textWrap: 'balance' }}
            >
              {activeYard.name}
            </h1>
            <p className="mt-1 max-w-[740px] text-[13.5px] leading-relaxed text-[#A1A1AA]">
              {activeYard.tagline}
            </p>
          </motion.div>

          <div className="font-mono-tabular flex shrink-0 items-center gap-3 text-[11.5px] text-[#A1A1AA]">
            <span
              className={
                momentum.readinessTone === 'emerald'
                  ? 'text-[#34D399]'
                  : momentum.readinessTone === 'amber'
                  ? 'text-[#F59E0B]'
                  : 'text-[#A1A1AA]'
              }
            >
              {momentum.readinessLabel}
            </span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span>{activeYard.members.length} contributors</span>
          </div>
        </div>

        {/* Live Animated Summary Banner — Flowchart replaces Execution progress with Overall progress in this exact slot */}
        {activeTab === 'work-graph' ? (
          <motion.section
            key={`flowchart-progress-${activeYard.id}`}
            aria-label="Workflow completion and remaining progress"
            data-testid="flowchart-overall-progress-strip"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, delay: 0.04, ease: PRECISION_EASE }}
            className="relative mt-4 border border-white/[0.08] bg-[#0D0D10]/90"
          >
            <CaliperFrame />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex min-w-0 flex-col justify-between border-b border-white/[0.06] px-4 py-2.5 sm:border-r lg:border-b-0">
                <div>
                  <div className="text-[11px] text-[#71717A]">Overall progress</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <AnimatedCounter
                      value={workGraphMetrics.stageCompletionPct}
                      suffix="%"
                      className="text-[18px] font-semibold tracking-tight text-[#34D399]"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#71717A]">
                      {workGraphMetrics.completedStages}/{workGraphMetrics.totalStages} steps done
                    </span>
                  </div>
                </div>
                <PrecisionProgressBar
                  pct={workGraphMetrics.stageCompletionPct}
                  tone="emerald"
                  className="mt-2"
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between border-b border-white/[0.06] px-4 py-2.5 lg:border-r lg:border-b-0">
                <div>
                  <div className="text-[11px] text-[#71717A]">Remaining</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <AnimatedCounter
                      value={workGraphMetrics.remainingStages}
                      suffix=" steps"
                      className="text-[18px] font-semibold tracking-tight text-[#FAFAFA]"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#71717A]">
                      {workGraphMetrics.remainingDeliverables} open task
                      {workGraphMetrics.remainingDeliverables === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
                <div className="font-mono-tabular mt-1.5 truncate text-[11px] text-[#71717A]">
                  {workGraphMetrics.verifiedDeliverables}/{workGraphMetrics.totalDeliverables} done
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between border-b border-white/[0.06] px-4 py-2.5 sm:border-r sm:border-b-0">
                <div>
                  <div className="text-[11px] text-[#71717A]">Checks passing</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="font-mono-tabular text-[18px] font-semibold tracking-tight text-[#FAFAFA]">
                      <AnimatedCounter value={workGraphMetrics.ciPassedCount} />/{workGraphMetrics.totalDeliverables}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#34D399]">passing</span>
                  </div>
                </div>
                <div className="font-mono-tabular mt-1.5 truncate text-[11px] text-[#71717A]">
                  {workGraphMetrics.totalCommits} commits in {activeYard.name}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between px-4 py-2.5">
                <div>
                  <div className="text-[11px] text-[#71717A]">Milestones</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="font-mono-tabular text-[18px] font-semibold tracking-tight text-[#FAFAFA]">
                      <AnimatedCounter value={verifiedMilestonesCount} />/{workGraphMetrics.milestoneSummaries.length}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#71717A]">complete</span>
                  </div>
                </div>
                <div className="font-mono-tabular mt-1.5 truncate text-[11px] text-[#71717A]">
                  {activeWorkGraphMilestone
                    ? `${activeWorkGraphMilestone.title} (${activeWorkGraphMilestone.completionPct}%)`
                    : `${activeYard.domain} project`}
                </div>
              </div>
            </div>
          </motion.section>
        ) : (
          <motion.div
            key={`momentum-${activeYard.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, delay: 0.04, ease: PRECISION_EASE }}
            data-testid="workspace-momentum-strip"
            className="relative mt-4 border border-white/[0.08] bg-[#0D0D10]/90"
          >
            <CaliperFrame />
            <div className="grid grid-cols-2 sm:grid-cols-4">
              <div className="flex min-w-0 flex-col justify-between border-r border-b border-white/[0.06] px-4 py-2.5 sm:border-b-0">
                <div>
                  <div className="text-[11px] text-[#71717A]">Execution progress</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <AnimatedCounter
                      value={momentum.completionPct}
                      suffix="%"
                      className="text-[18px] font-semibold tracking-tight text-[#FAFAFA]"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#71717A]">
                      {momentum.stepsDone}/{momentum.stepsTotal} steps
                    </span>
                  </div>
                </div>
                <PrecisionProgressBar
                  pct={momentum.completionPct}
                  tone={momentum.completionPct === 100 ? 'emerald' : 'pearl'}
                  className="mt-2"
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between border-b border-white/[0.06] px-4 py-2.5 sm:border-r sm:border-b-0">
                <div>
                  <div className="text-[11px] text-[#71717A]">Deliverables verified</div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <AnimatedCounter
                      value={momentum.verifiedCount}
                      className="text-[18px] font-semibold tracking-tight text-[#34D399]"
                    />
                    <span className="font-mono-tabular text-[12px] text-[#71717A]">
                      / {momentum.totalDeliverables}
                    </span>
                  </div>
                </div>
                <div className="font-mono-tabular mt-1.5 truncate text-[11px] text-[#71717A]">
                  {momentum.ciPassingCount} CI passed · {momentum.inBuildCount} in build
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between border-r border-white/[0.06] px-4 py-2.5">
                <div>
                  <div className="text-[11px] text-[#71717A]">Escrow settled</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <AnimatedCounter
                      value={momentum.escrowReleasedUsd}
                      prefix="$"
                      className="text-[18px] font-semibold tracking-tight text-[#FAFAFA]"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#71717A]">
                      of ${momentum.escrowTotalUsd.toLocaleString()}
                    </span>
                  </div>
                </div>
                <PrecisionProgressBar
                  pct={momentum.escrowPct}
                  tone="emerald"
                  className="mt-2"
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between px-4 py-2.5">
                <div>
                  <div className="text-[11px] text-[#71717A]">Current gate</div>
                  <div
                    className={`mt-1 text-[13.5px] font-semibold tracking-[0.01em] ${
                      momentum.readinessTone === 'emerald'
                        ? 'text-[#34D399]'
                        : momentum.readinessTone === 'amber'
                        ? 'text-[#F59E0B]'
                        : 'text-[#FAFAFA]'
                    }`}
                  >
                    {momentum.readinessLabel}
                  </div>
                </div>
                <div className="font-mono-tabular mt-1.5 truncate text-[11px] text-[#71717A]">
                  {activeYard.workflows.reduce((acc, w) => acc + w.commits.length, 0)} synced commits
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* Compact Workspace Setup Strip (project-level, sits above tabs so every tab stays flush with its content) */}
        {!isSetupDismissed && !setupChecklist.allDone && activeTab !== 'work-graph' && (
          <section
            data-testid="yard-guided-setup"
            aria-label="Workspace setup guide"
            className="relative mt-3 flex flex-col divide-y divide-white/[0.06] border border-white/[0.08] bg-[#0D0D10]/85 lg:flex-row lg:items-center lg:divide-x lg:divide-y-0"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 px-3.5 py-2.5 pr-11 lg:w-[208px] lg:pr-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-[12px] font-semibold whitespace-nowrap text-[#FAFAFA]">
                    First-time setup
                  </h2>
                  <span className="font-mono-tabular text-[11px] whitespace-nowrap text-[#34D399]">
                    {setupChecklist.completedCount}/{setupChecklist.totalCount}
                  </span>
                </div>
                <PrecisionProgressBar
                  pct={setupChecklist.progressPct}
                  tone="emerald"
                  className="mt-1.5"
                />
              </div>
            </div>

            <div className="grid min-w-0 flex-1 grid-cols-1 divide-y divide-white/[0.06] md:grid-cols-3 md:divide-x md:divide-y-0 lg:pr-10">
              {setupChecklist.steps.map((step, idx) => (
                <button
                  key={step.id}
                  type="button"
                  data-testid={`setup-step-${step.id}`}
                  disabled={step.done}
                  onClick={() => {
                    if (step.id === 'github') {
                      void handleCheckGitHubRepo();
                    } else if (step.id === 'work-graph') {
                      setActiveTab('work-graph');
                    } else {
                      setActiveTab('deliverables');
                      markSetupFlag('deliverableActivityYardIds', activeYard.id);
                      const firstId = activeYard.workflows[0]?.id ?? null;
                      if (firstId) setSelectedWorkflowId(firstId);
                    }
                  }}
                  className={`group flex min-w-0 items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors ${
                    step.done
                      ? 'cursor-default opacity-70'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {step.done ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[#34D399]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-3.5 w-3.5 shrink-0 text-[#52525B] transition-colors group-hover:text-[#A1A1AA]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`truncate text-[12px] font-medium ${
                        step.done
                          ? 'text-[#A1A1AA] line-through'
                          : 'text-[#E4E4E7] group-hover:text-[#FAFAFA]'
                      }`}
                    >
                      <span className="font-mono-tabular mr-1.5 text-[11px] text-[#71717A]">
                        0{idx + 1}
                      </span>
                      {step.title}
                    </span>
                  </div>
                  {!step.done && (
                    <span className="font-mono-tabular shrink-0 text-[11px] whitespace-nowrap text-[#71717A] transition-colors group-hover:text-[#34D399]">
                      {step.actionLabel} →
                    </span>
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="yard-guided-setup-dismiss"
              onClick={() => markSetupFlag('dismissedYardIds', activeYard.id)}
              aria-label="Dismiss setup guide"
              className="absolute top-2 right-2 grid h-7 w-7 place-items-center text-[#71717A] transition-colors hover:bg-white/[0.06] hover:text-[#FAFAFA] lg:top-1/2 lg:-translate-y-1/2"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </section>
        )}

        {/* ShipYards Architectural Segmented Rail */}
        <div
          role="tablist"
          aria-label="Yard workspace sections"
          className="mt-5 -mb-px flex gap-1 overflow-x-auto"
        >
          {workspaceTabs.map(({ id, label, count, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(id)}
                className={`relative inline-flex h-10 shrink-0 items-center gap-2 px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? 'text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="yard-workspace-tab"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="pointer-events-none absolute inset-x-0 top-0 bottom-0 border-x border-t border-white/[0.12] bg-[#111114]"
                    aria-hidden="true"
                  >
                    <span className="absolute inset-x-0 top-0 h-[1.5px] bg-[#FAFAFA]" />
                  </motion.span>
                )}
                <Icon
                  className={`relative z-10 h-3.5 w-3.5 ${
                    isActive ? 'text-[#FAFAFA]' : 'text-[#71717A]'
                  }`}
                  aria-hidden="true"
                />
                <span className="relative z-10">{label}</span>
                {typeof count === 'number' && (
                  <span
                    className={`font-mono-tabular relative z-10 text-[11px] leading-none ${
                      isActive ? 'text-[#D4D4D8]' : 'text-[#71717A]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Tab Panel */}
      <div className="pt-5">
        <AnimatePresence mode="wait">
            {activeTab === 'deliverables' && (
              <motion.div
                key={`deliverables-${activeYard.id}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT }}
              >
                <YardDeliverablesView
                  yard={activeYard}
                  people={mergedPeople}
                  actingPerson={actingPerson}
                  ciRunningId={ciRunningId}
                  notice={verifyNotice}
                  graduatedWorkflowIds={graduatedIds}
                  selectedWorkflowId={selectedWorkflowId}
                  onSelectWorkflowId={(id) => {
                    setSelectedWorkflowId(id);
                    setVerifyNotice(null);
                    if (id) {
                      markSetupFlag('deliverableActivityYardIds', activeYard.id);
                    }
                  }}
                  viewMode={deliverablesViewMode}
                  onViewModeChange={setDeliverablesViewMode}
                  onOpenAssignModal={() => setAssignWorkflowOpen(true)}
                  onOpenMilestonesTab={() => setActiveTab('milestones')}
                  onInspectPerson={handleInspectPerson}
                  onToggleStage={(workflowId, stageId) => {
                    markSetupFlag('deliverableActivityYardIds', activeYard.id);
                    updateActiveYard((y) =>
                      toggleWorkflowStage(y, workflowId, stageId)
                    );
                  }}
                  onDelegateTask={handleDelegateTask}
                  onAdvancePhase={handleAdvancePhase}
                  onRunCiChecks={handleRunCiChecks}
                  onPushCommit={handlePushCommit}
                  onStructuredCliEvent={handleStructuredCliEvent}
                  onFlagRegression={handleFlagRegression}
                  onAddReviewNote={handleAddReviewNote}
                  onGraduateWorkflow={handleGraduateWorkflow}
                  onOpenAiStudio={(wfId) => {
                    setAiStudioWorkflowId(wfId);
                    setActiveTab('ai-studio');
                  }}
                  onOpenWorkGraph={(wfId) => {
                    setWorkGraphWorkflowId(wfId);
                    setActiveTab('work-graph');
                  }}
                />
              </motion.div>
            )}

            {activeTab === 'work-graph' && (
              <motion.div
                key={`work-graph-${activeYard.id}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT }}
              >
                <YardWorkGraphView
                  yard={activeYard}
                  people={mergedPeople}
                  actingPerson={actingPerson}
                  actingRole={actingMembership?.role ?? null}
                  ciRunningId={ciRunningId}
                  initialWorkflowId={workGraphWorkflowId}
                  onToggleStage={(workflowId, stageId) =>
                    updateActiveYard((y) =>
                      toggleWorkflowStage(y, workflowId, stageId)
                    )
                  }
                  onRunCiChecks={handleRunCiChecks}
                  onAdvancePhase={handleAdvancePhase}
                  onAddSubtaskStage={handleAddSubtaskStage}
                  onAddRoleDeliverable={handleAddRoleDeliverable}
                  onInspectDeliverableInList={(wfId) => {
                    setSelectedWorkflowId(wfId);
                    setDeliverablesViewMode('list');
                    setActiveTab('deliverables');
                  }}
                  onOpenAiStudio={(wfId) => {
                    setAiStudioWorkflowId(wfId);
                    setActiveTab('ai-studio');
                  }}
                />
              </motion.div>
            )}

            {activeTab === 'ai-studio' && (
              <motion.div
                key={`ai-studio-${activeYard.id}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT }}
              >
                <YardAiStudioView
                  yard={activeYard}
                  people={mergedPeople}
                  actingPerson={actingPerson}
                  actingRole={actingMembership?.role ?? null}
                  builders={builders}
                  initialWorkflowId={aiStudioWorkflowId}
                  onCreateDeliverableFromAi={handleAssignWorkflow}
                  onAddReviewNoteFromAi={handleAddReviewNote}
                  onLogAiActivity={handleLogAiActivity}
                  onInspectBuilder={onInspectBuilder}
                />
              </motion.div>
            )}

            {activeTab === 'milestones' && (
              <motion.div
                key={`milestones-${activeYard.id}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT }}
              >
                <YardMilestonesView
                  yard={activeYard}
                  actingPerson={actingPerson}
                  actingRole={actingMembership?.role ?? null}
                  onCreateMilestone={handleCreateMilestone}
                  onToggleMilestone={handleToggleMilestone}
                  onReleaseEscrowPhase={handleReleaseEscrowPhase}
                  onRaiseDisputeHold={handleRaiseDisputeHold}
                  onClearDisputeHold={handleClearDisputeHold}
                  onInspectWorkflow={(wfId) => {
                    setSelectedWorkflowId(wfId);
                    setDeliverablesViewMode('list');
                    setActiveTab('deliverables');
                  }}
                />
              </motion.div>
            )}

            {activeTab === 'team' && (
              <motion.div
                key={`team-${activeYard.id}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT }}
                className="space-y-6"
              >
                {/* Role Preview Bar + Reset (cleanly tucked inside Team settings) */}
                <div className="flex flex-wrap items-center justify-between gap-3 border border-white/[0.08] bg-[#0D0D10] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="acting-person-select"
                      className="text-[12px] font-medium text-[#A1A1AA]"
                    >
                      Preview workspace as
                    </label>
                    <select
                      id="acting-person-select"
                      value={actingPerson.id}
                      onChange={(e) => {
                        setActingPersonId(e.target.value);
                        setVerifyNotice(null);
                      }}
                      className="h-8 border border-white/[0.1] bg-[#09090B] px-2.5 text-[12.5px] font-medium text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                    >
                      {PEOPLE_DIRECTORY.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#111114]">
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <span className="font-mono-tabular text-[11.5px] text-[#71717A]">
                      {actingMembership ? actingMembership.role : 'External observer'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleResetDemo}
                    aria-label="Reset workspace state"
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#71717A] transition-colors hover:text-[#D4D4D8]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset sample projects
                  </button>
                </div>

                {/* Invite / Assign Role Form */}
                <form
                  onSubmit={handleInviteMember}
                  className="flex flex-wrap items-end gap-3 border border-white/[0.08] bg-[#0D0D10] p-4"
                >
                  <div className="min-w-[200px] flex-1">
                    <label
                      htmlFor="invite-person-select"
                      className="block text-[12px] font-medium text-[#A1A1AA]"
                    >
                      Collaborator
                    </label>
                    <select
                      id="invite-person-select"
                      value={invitePersonId}
                      onChange={(e) => setInvitePersonId(e.target.value)}
                      className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                    >
                      {mergedPeople.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.primaryStack}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-[220px] flex-1">
                    <label
                      htmlFor="invite-role-select"
                      className="block text-[12px] font-medium text-[#A1A1AA]"
                    >
                      Role in {activeYard.name}
                    </label>
                    <select
                      id="invite-role-select"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as YardRole)}
                      className="mt-1.5 h-9 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                    >
                      {YARD_ROLES.map((r) => (
                        <option key={r.role} value={r.role}>
                          {r.role}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 bg-[#FAFAFA] px-4 text-[12.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Invite / update role
                  </button>
                </form>

                {/* Active Workspace Roster */}
                <div className="overflow-x-auto border border-white/[0.08]">
                  <table className="w-full min-w-[640px] border-collapse text-left text-[13.5px]">
                    <thead>
                      <tr className="border-b border-white/[0.08] bg-[#0D0D10]">
                        <th className="px-4 py-3 text-[12px] font-medium text-[#71717A]">
                          Team Member
                        </th>
                        <th className="px-4 py-3 text-[12px] font-medium text-[#71717A]">
                          Role in {activeYard.name}
                        </th>
                        <th className="px-4 py-3 text-[12px] font-medium text-[#71717A]">
                          Tier &amp; Domain Email
                        </th>
                        <th className="px-4 py-3 text-[12px] font-medium text-[#71717A]">
                          Other Workspaces
                        </th>
                        <th className="px-4 py-3 text-right text-[12px] font-medium text-[#71717A]">
                          Joined
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] bg-[#09090B]">
                      {activeYard.members.map((member) => {
                        const person = mergedPeople.find(
                          (p) => p.id === member.personId
                        );
                        if (!person) return null;
                        const telemetry = getBuilderTrustTelemetry(
                          person.id,
                          customTelemetry
                        );
                        const tier = computeDeveloperTier(telemetry);
                        const otherRoles = yards
                          .filter((y) => y.id !== activeYard.id)
                          .map((y) => {
                            const match = y.members.find(
                              (m) => m.personId === person.id
                            );
                            return match ? `${y.name}: ${match.role}` : null;
                          })
                          .filter(Boolean);

                        return (
                          <tr
                            key={member.personId}
                            className="hover:bg-white/[0.02]"
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                <span
                                  aria-hidden="true"
                                  className="font-mono-tabular grid h-8 w-8 shrink-0 place-items-center border border-white/[0.1] bg-[#111114] text-[11px] font-semibold text-[#D4D4D8]"
                                >
                                  {person.initials}
                                </span>
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => handleInspectPerson(person.id)}
                                    className="group inline-flex items-center gap-1.5 text-left font-medium text-[#FAFAFA] hover:underline"
                                  >
                                    <span>{person.name}</span>
                                    <ArrowUpRight
                                      className="h-3.5 w-3.5 text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#FAFAFA]"
                                      aria-hidden="true"
                                    />
                                  </button>
                                  <div className="font-mono-tabular text-[11.5px] text-[#71717A]">
                                    @{person.handle} · {person.location}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-medium text-[#E4E4E7]">
                              {member.role}
                            </td>
                            <td className="font-mono-tabular px-4 py-3.5 text-[11.5px]">
                              <div className="text-[#FAFAFA]">
                                {tier.label}{' '}
                                <span className="text-[#52525B]">·</span>{' '}
                                <span className="text-[#34D399]">
                                  {telemetry.reliabilityPct}% on-time
                                </span>
                              </div>
                              <div className="text-[#71717A]">
                                {telemetry.identityStamp.verifiedEmail}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[12.5px] text-[#A1A1AA]">
                              {otherRoles.length > 0
                                ? otherRoles.join(' · ')
                                : 'Dedicated to this workspace'}
                            </td>
                            <td className="font-mono-tabular px-4 py-3.5 text-right text-[12px] text-[#71717A]">
                              {member.joinedAt}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Network Expertise Section */}
                <div className="space-y-3 border-t border-white/[0.08] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#D4D4D8]">
                      <Layers
                        className="h-4 w-4 text-[#A1A1AA]"
                        aria-hidden="true"
                      />
                      Network expertise across {yards.length} workspaces
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-[#71717A]">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {expertiseList.length} verified contributors
                    </span>
                  </div>

                  <div className="grid gap-px border border-white/[0.08] bg-white/[0.06] md:grid-cols-2 lg:grid-cols-3">
                    {expertiseList.map(({ person, summary }, idx) => {
                      const telemetry = getBuilderTrustTelemetry(
                        person.id,
                        customTelemetry
                      );
                      const tier = computeDeveloperTier(telemetry);
                      return (
                        <motion.div
                          key={person.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.22,
                            delay: Math.min(idx * 0.035, 0.2),
                            ease: PRECISION_EASE,
                          }}
                          className="h-full"
                        >
                          <SpotlightSurface className="h-full bg-[#09090B]">
                            <button
                              type="button"
                              onClick={() => handleInspectPerson(person.id)}
                              className="group flex h-full w-full flex-col justify-between p-4 text-left transition-colors hover:bg-white/[0.015]"
                            >
                              <div className="w-full">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 items-start gap-2.5">
                                    <span
                                      aria-hidden="true"
                                      className="font-mono-tabular mt-0.5 grid h-8 w-8 shrink-0 place-items-center border border-white/[0.1] bg-[#111114] text-[11px] font-semibold text-[#D4D4D8]"
                                    >
                                      {person.initials}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="truncate text-[14px] font-semibold text-[#FAFAFA]">
                                          {person.name}
                                        </span>
                                        <span className="font-mono-tabular shrink-0 text-[11px] text-[#71717A]">
                                          {tier.shortTag}
                                        </span>
                                      </div>
                                      <div className="font-mono-tabular mt-0.5 text-[11.5px] text-[#71717A]">
                                        {summary.yardsCount}{' '}
                                        {summary.yardsCount === 1
                                          ? 'workspace'
                                          : 'workspaces'}{' '}
                                        · {telemetry.rawMetrics.completedSandboxes}{' '}
                                        launches · {telemetry.reliabilityPct}% on-time
                                      </div>
                                    </div>
                                  </div>
                                  <span className="font-mono-tabular shrink-0 text-[12px] font-semibold text-[#34D399]">
                                    Ver {summary.scores.verification}
                                  </span>
                                </div>
                              </div>

                              <div className="font-mono-tabular mt-3 flex w-full items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#71717A]">
                                <span className="truncate">
                                  {telemetry.identityStamp.verifiedEmail}
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1 text-[#D4D4D8] transition-transform duration-150 group-hover:translate-x-0.5">
                                  Dossier
                                  <ArrowUpRight
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </span>
                              </div>
                            </button>
                          </SpotlightSurface>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'activity' && (
              <motion.div
                key={`activity-${activeYard.id}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT }}
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#A1A1AA]">
                    <History className="h-4 w-4" aria-hidden="true" />
                    Workspace Audit Trail ({filteredActivity.length}{' '}
                    {filteredActivity.length === 1 ? 'event' : 'events'})
                  </div>

                  <div
                    role="group"
                    aria-label="Filter activity events"
                    className="inline-flex flex-wrap border border-white/[0.08] bg-[#111114] p-0.5"
                  >
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'engineering', label: 'Commits & CI' },
                        { id: 'reviews', label: 'Sign-offs' },
                        { id: 'operations', label: 'Team & Escrow' },
                      ] as const
                    ).map((cat) => {
                      const active = activityFilter === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setActivityFilter(cat.id)}
                          className={`relative h-7 px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                            active
                              ? 'text-[#09090B]'
                              : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="activity-filter-pill"
                              transition={PRECISION_SPRING}
                              className="absolute inset-0 bg-[#FAFAFA]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredActivity.length === 0 ? (
                  <div className="border border-white/[0.08] bg-[#09090B] px-5 py-8 text-center text-[13px] text-[#71717A]">
                    No events recorded in this category yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                    {filteredActivity.map((ev, idx) => (
                      <motion.div
                        key={ev.id}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.2,
                          delay: Math.min(idx * 0.03, 0.2),
                          ease: PRECISION_EASE,
                        }}
                        className="flex flex-col gap-1 px-4 py-3 text-[13px] transition-colors hover:bg-white/[0.02] sm:grid sm:grid-cols-[84px_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                      >
                        <span
                          className={`font-mono-tabular shrink-0 text-[11px] font-medium uppercase tracking-[0.04em] ${
                            ev.kind === 'verified' || ev.kind === 'escrow'
                              ? 'text-[#34D399]'
                              : ev.kind === 'dispute' || ev.kind === 'recovery'
                              ? 'text-[#F59E0B]'
                              : 'text-[#A1A1AA]'
                          }`}
                        >
                          {ev.kind}
                        </span>
                        <span className="min-w-0 text-[#E4E4E7]">{ev.summary}</span>
                        <span className="font-mono-tabular shrink-0 text-[11.5px] text-[#71717A] sm:text-right">
                          {ev.actorName} · {ev.timestamp}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
      </div>

      {/* Modals */}
      <CreateYardModal
        isOpen={createYardOpen}
        actingPerson={actingPerson}
        onClose={() => setCreateYardOpen(false)}
        onCreate={handleCreateYard}
      />

      <AssignWorkflowModal
        isOpen={assignWorkflowOpen}
        yardName={activeYard.name}
        members={activeYard.members}
        people={mergedPeople}
        onClose={() => setAssignWorkflowOpen(false)}
        onAssign={handleAssignWorkflow}
      />
    </div>
  );
}
