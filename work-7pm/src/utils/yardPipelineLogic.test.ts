import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDERS } from '../data/shipyardsData';
import { INITIAL_YARDS, PEOPLE_DIRECTORY } from '../data/yardPipelineData';
import {
  createFounderSandboxDeal,
  parseAndValidateFounderIdea,
} from './founderOnboardingLogic';
import {
  addDeliverableReviewNote,
  buildDeliverablePreviewAudit,
  buildGraduatedShowcaseProject,
  buildYardDashboardSummary,
  clearYardDisputeHold,
  completeCiVerification,
  computePersonExpertise,
  computeYardCliTelemetry,
  createWorkflowDeliverable,
  createYardMilestone,
  createYardWorkspace,
  delegateWorkflowTask,
  deriveVerificationStatus,
  filterDeliverablesForView,
  filterYardActivity,
  flagDeliverableRegression,
  getNextDeliverableAction,
  groupWorkflowsByPhase,
  inviteCollaboratorToYard,
  isStageAiAssisted,
  moveWorkflowToPhase,
  promoteSandboxDealToYard,
  pushCommitSignal,
  raiseYardDisputeHold,
  releaseYardEscrowPhase,
  resolvePersonForBuilder,
  suggestRoleForBuilder,
  syncYardTelemetryWithCustomMap,
  toggleMilestoneStatus,
  toggleWorkflowStage,
  triggerStructuredCliSignal,
  verifyAndShipWorkflow,
} from './yardPipelineLogic';

test('createYardWorkspace validates inputs and initializes creator membership and activity', () => {
  const invalid = createYardWorkspace(
    {
      name: '   ',
      domain: 'Fintech',
      tagline: 'Something',
      repoPath: '',
      creatorPersonId: 'maya-chen',
      creatorRole: 'Founder / Product owner',
    },
    'Maya Chen'
  );
  assert.ok(invalid.error);

  const created = createYardWorkspace(
    {
      name: 'HarborPay',
      domain: 'Fintech',
      tagline: 'Cross-border contractor payouts with tax withholding.',
      repoPath: '',
      creatorPersonId: 'maya-chen',
      creatorRole: 'Founder / Product owner',
    },
    'Maya Chen'
  );
  assert.ok(created.yard);
  assert.equal(created.yard.repoPath, 'github.com/shipyards-org/harborpay');
  assert.equal(created.yard.members.length, 1);
  assert.equal(created.yard.members[0].role, 'Founder / Product owner');
  assert.equal(created.yard.activityLog.length, 1);
});

test('inviteCollaboratorToYard adds new members and updates role without duplicating existing members', () => {
  const baseYard = INITIAL_YARDS[1]; // ledgerlite-yard has 3 members
  const priya = PEOPLE_DIRECTORY.find((p) => p.id === 'priya-nair')!;
  const maya = PEOPLE_DIRECTORY.find((p) => p.id === 'maya-chen')!;

  const afterInvite = inviteCollaboratorToYard(
    baseYard,
    priya,
    'Designer',
    'Aarav Mehta'
  );
  assert.equal(afterInvite.members.length, baseYard.members.length + 1);
  assert.equal(
    afterInvite.members.find((m) => m.personId === 'priya-nair')?.role,
    'Designer'
  );

  const afterRoleSwitch = inviteCollaboratorToYard(
    afterInvite,
    maya,
    'Software architect',
    'Aarav Mehta'
  );
  assert.equal(afterRoleSwitch.members.length, afterInvite.members.length);
  assert.equal(
    afterRoleSwitch.members.find((m) => m.personId === 'maya-chen')?.role,
    'Software architect'
  );
});

test('full workflow pipeline enforces CI verification gate before shipping and updates person expertise', () => {
  const baseYard = INITIAL_YARDS[0]; // proppulse-ai
  const maya = PEOPLE_DIRECTORY.find((p) => p.id === 'maya-chen')!;
  const priya = PEOPLE_DIRECTORY.find((p) => p.id === 'priya-nair')!;

  const assigned = createWorkflowDeliverable(
    baseYard,
    {
      title: 'Broker deal room timeline',
      domainConstraint: 'Prevent stale rent-roll edits from overwriting signed appraisals.',
      architecturalContract: 'Append-only version snapshots in Postgres.',
      definitionOfDone: 'Integration tests verify concurrent edit conflict banner.',
      assigneePersonId: priya.id,
      aiTool: 'v0 + Cursor',
    },
    maya.name
  );
  assert.ok(assigned.yard && assigned.workflowId);

  const wfId = assigned.workflowId;
  const createdWf = assigned.yard.workflows.find((w) => w.id === wfId)!;
  assert.equal(createdWf.status, 'Scoped');
  assert.equal(createdWf.assigneeRole, 'Designer');

  // Cannot verify before CI passes
  const blockedVerify = verifyAndShipWorkflow(
    assigned.yard,
    wfId,
    maya.name
  );
  assert.ok(blockedVerify.error);

  // Toggle stage & push commit signal
  const staged = toggleWorkflowStage(assigned.yard, wfId, 's1');
  assert.equal(
    staged.workflows.find((w) => w.id === wfId)?.status,
    'Executing'
  );

  const committed = pushCommitSignal(
    staged,
    wfId,
    'Add immutable rent-roll version snapshot diff',
    priya.name
  );
  assert.ok(committed.yard);
  assert.equal(
    committed.yard.workflows.find((w) => w.id === wfId)?.commits.length,
    1
  );

  // Run automated CI checks -> unlocks verification gate
  const ciPassed = completeCiVerification(committed.yard, wfId, 'CI Runner');
  assert.equal(
    ciPassed.workflows.find((w) => w.id === wfId)?.status,
    'Checks Passing'
  );

  const shipped = verifyAndShipWorkflow(ciPassed, wfId, maya.name);
  assert.ok(shipped.yard);
  assert.equal(
    shipped.yard.workflows.find((w) => w.id === wfId)?.status,
    'Verified'
  );

  // Check cross-yard expertise updates for Priya
  const beforeExpertise = computePersonExpertise(priya, INITIAL_YARDS);
  const updatedYards = INITIAL_YARDS.map((y) =>
    y.id === baseYard.id ? shipped.yard! : y
  );
  const afterExpertise = computePersonExpertise(priya, updatedYards);
  assert.equal(afterExpertise.verifiedCount, beforeExpertise.verifiedCount + 1);
  assert.ok(afterExpertise.domainsProven.includes('Real Estate'));
});

test('WorkflowPipeline grouping maps Backlog to Verification phases and guards transitions', () => {
  const yard = INITIAL_YARDS[0];
  const grouped = groupWorkflowsByPhase(yard.workflows);

  assert.ok(grouped.backlog.length >= 1);
  assert.ok(grouped['ai-execution'].length >= 1);
  assert.ok(grouped['ci-review'].length >= 1);
  assert.ok(grouped.verification.length >= 1);

  const backlogWf = grouped.backlog[0];
  assert.equal(isStageAiAssisted(backlogWf.stages[0]), false);
  assert.equal(isStageAiAssisted(backlogWf.stages[1]), true);

  // Guard: cannot skip straight from Backlog to Verification
  const skipped = moveWorkflowToPhase(yard, backlogWf.id, 'verification', 'Maya Chen');
  assert.ok(skipped.error);

  // Valid pipeline progression: Backlog -> AI Execution -> CI & Review -> Verification
  const step1 = moveWorkflowToPhase(yard, backlogWf.id, 'ai-execution', 'Priya Nair');
  assert.ok(step1.yard);
  assert.equal(
    step1.yard.workflows.find((w) => w.id === backlogWf.id)?.status,
    'Executing'
  );

  const step2 = moveWorkflowToPhase(step1.yard, backlogWf.id, 'ci-review', 'CI Runner');
  assert.ok(step2.yard);
  assert.equal(
    step2.yard.workflows.find((w) => w.id === backlogWf.id)?.status,
    'Checks Passing'
  );

  const step3 = moveWorkflowToPhase(step2.yard, backlogWf.id, 'verification', 'Maya Chen');
  assert.ok(step3.yard);
  assert.equal(
    step3.yard.workflows.find((w) => w.id === backlogWf.id)?.status,
    'Verified'
  );

  // Verified tasks stay sealed in Yard history
  const sealed = moveWorkflowToPhase(step3.yard, backlogWf.id, 'backlog', 'Maya Chen');
  assert.ok(sealed.error);
});

test('YardDashboard summarizes active tasks, commits, and updates linked milestone completion dynamically', () => {
  const yard = INITIAL_YARDS[0]; // proppulse-ai
  const summary = buildYardDashboardSummary(yard, 'aarav-mehta');

  assert.equal(summary.activeTasks.length, 3);
  assert.equal(summary.myActiveTasks.length, 1);
  assert.equal(summary.myActiveTasks[0].id, 'wf-prop-1');
  assert.equal(summary.ciPassedCount, 2);
  assert.equal(summary.ciPendingCount, 2);
  assert.ok(summary.recentCommits.length >= 4);
  assert.equal(summary.completedMilestones, 1);

  // Verifying wf-prop-4 should auto-complete M3 milestone (linkedWorkflowIds: ['wf-prop-4'])
  const ciReady = completeCiVerification(yard, 'wf-prop-4', 'CI Runner');
  const verified = verifyAndShipWorkflow(ciReady, 'wf-prop-4', 'Maya Chen').yard!;
  const afterShip = buildYardDashboardSummary(verified, 'priya-nair');
  assert.equal(afterShip.completedMilestones, 2);
  assert.equal(afterShip.ciPassedCount, 3);

  // Adding and toggling a milestone works and logs activity
  const added = createYardMilestone(
    verified,
    {
      title: 'M4 · Security & SOC2 audit checklist',
      targetWindow: 'Week 4 · Target',
      ownerRole: 'Software architect',
      summary: 'Validate tenant RLS policies across all endpoints.',
    },
    'Maya Chen'
  );
  assert.ok(added.yard);
  assert.equal((added.yard.milestones ?? []).length, 4);

  const toggled = toggleMilestoneStatus(
    added.yard,
    added.yard.milestones![3].id,
    'Maya Chen'
  );
  assert.equal(toggled.milestones![3].status, 'Completed');
});

test('deriveVerificationStatus maps CI/CD pipeline states to emerald and amber semantic tones', () => {
  const yard = INITIAL_YARDS[0];
  const wfPassed = yard.workflows.find((w) => w.id === 'wf-prop-1')!;
  const wfPending = yard.workflows.find((w) => w.id === 'wf-prop-2')!;
  const wfVerified = yard.workflows.find((w) => w.id === 'wf-prop-3')!;
  const wfQueued = yard.workflows.find((w) => w.id === 'wf-prop-4')!;

  const passedStatus = deriveVerificationStatus(wfPassed, false);
  assert.equal(passedStatus.state, 'passed');
  assert.equal(passedStatus.tone, 'emerald');
  assert.equal(passedStatus.label, 'CI Passed');

  const verifiedStatus = deriveVerificationStatus(wfVerified, false);
  assert.equal(verifiedStatus.state, 'passed');
  assert.equal(verifiedStatus.tone, 'emerald');
  assert.equal(verifiedStatus.label, 'CI Verified');

  const pendingStatus = deriveVerificationStatus(wfPending, false);
  assert.equal(pendingStatus.state, 'pending');
  assert.equal(pendingStatus.tone, 'amber');
  assert.equal(pendingStatus.label, 'CI Pending');

  const runningStatus = deriveVerificationStatus(wfPending, true);
  assert.equal(runningStatus.state, 'running');
  assert.equal(runningStatus.tone, 'amber');
  assert.equal(runningStatus.label, 'CI Running');

  const queuedStatus = deriveVerificationStatus(wfQueued, false);
  assert.equal(queuedStatus.state, 'pending');
  assert.equal(queuedStatus.tone, 'amber');
  assert.equal(queuedStatus.label, 'CI Queued');

  // Completing final stage on Executing task raises Attention until CI suite passes
  const allStagesYard = toggleWorkflowStage(yard, wfPending.id, 's3');
  const wfAttention = allStagesYard.workflows.find((w) => w.id === 'wf-prop-2')!;
  const attentionStatus = deriveVerificationStatus(wfAttention, false);
  assert.equal(attentionStatus.state, 'attention');
  assert.equal(attentionStatus.tone, 'amber');
  assert.equal(attentionStatus.label, 'Attention · Run CI');
});

test('delegateWorkflowTask reassigns active tasks to Yard collaborators and guards verified deliverables', () => {
  const yard = INITIAL_YARDS[0]; // proppulse-ai
  const maya = PEOPLE_DIRECTORY.find((p) => p.id === 'maya-chen')!;

  const delegated = delegateWorkflowTask(
    yard,
    'wf-prop-2',
    maya.id,
    maya.name,
    'Sara Iqbal'
  );
  assert.ok(delegated.yard);
  const updatedTask = delegated.yard.workflows.find((w) => w.id === 'wf-prop-2')!;
  assert.equal(updatedTask.assigneePersonId, 'maya-chen');
  assert.equal(updatedTask.assigneeRole, 'Founder / Product owner');
  assert.ok(delegated.yard.activityLog[0].summary.includes('Delegated'));

  const verifiedGuard = delegateWorkflowTask(
    yard,
    'wf-prop-3',
    maya.id,
    maya.name,
    'Diego Ramos'
  );
  assert.ok(verifiedGuard.error);

  const nonMemberGuard = delegateWorkflowTask(
    yard,
    'wf-prop-2',
    'jonas-weber',
    'Jonas Weber',
    'Maya Chen'
  );
  assert.ok(nonMemberGuard.error);
});

test('flagDeliverableRegression resets CI status, logs open recovery entry, and resolves cleanly on CI pass', () => {
  const baseYard = INITIAL_YARDS[0];
  const wfId = 'wf-prop-1'; // Checks Passing

  const flagged = flagDeliverableRegression(
    baseYard,
    wfId,
    'Multi-year leap-year escalation fixture mismatch',
    'Maya Chen'
  );
  assert.ok(flagged.yard);
  const degradedWf = flagged.yard!.workflows.find((w) => w.id === wfId)!;
  assert.equal(degradedWf.status, 'Executing');
  assert.equal(degradedWf.ciStatus, 'Pending');
  assert.equal(degradedWf.sandboxProbeStatus, 'Degraded');
  assert.ok(degradedWf.recoveryLog?.some((r) => !r.ciRestored));

  // Complete CI resolves the open recovery entry cleanly
  const recovered = completeCiVerification(flagged.yard!, wfId, 'Aarav Mehta');
  const cleanWf = recovered.workflows.find((w) => w.id === wfId)!;
  assert.equal(cleanWf.status, 'Checks Passing');
  assert.equal(cleanWf.sandboxProbeStatus, 'Live 200 OK');
  assert.ok(cleanWf.recoveryLog?.every((r) => r.ciRestored));
});

test('promoteSandboxDealToYard, 3-phase escrow release, Dispute Hold, and Showcase graduation work end-to-end', () => {
  const spec = parseAndValidateFounderIdea('Rent-roll cap calculator with PDF export');
  const created = createFounderSandboxDeal({
    founderEmail: 'founder@acmerealty.com',
    spec,
    builder: BUILDERS[0],
    template: spec.matchedTemplate,
  });
  assert.ok(created.deal);

  const promoted = promoteSandboxDealToYard(INITIAL_YARDS, created.deal!);
  assert.equal(promoted.alreadyExisted, false);
  const liveYard = promoted.yards.find((y) => y.id === promoted.targetYardId)!;
  assert.ok(liveYard.escrow);
  assert.equal(liveYard.escrow!.phases.length, 3);

  // Release Phase 1 (20%)
  const rel1 = releaseYardEscrowPhase(liveYard, 1, 'founder@acmerealty.com');
  assert.ok(rel1.yard);
  assert.equal(rel1.yard!.escrow!.phases[0].state, 'Released');

  // Cannot release Phase 2 before CI / screenshot pass
  const blocked2 = releaseYardEscrowPhase(rel1.yard!, 2, 'founder@acmerealty.com');
  assert.ok(blocked2.error);

  // Raise Dispute Hold -> blocks hold clear until CI + 200 OK
  const held = raiseYardDisputeHold(
    rel1.yard!,
    'Sandbox export drops cap columns',
    'founder@acmerealty.com'
  );
  assert.ok(held.yard);
  assert.equal(held.yard!.escrow!.escrowStatus, 'Dispute Hold · Funds Protected');
  const earlyClear = clearYardDisputeHold(held.yard!, 'founder@acmerealty.com');
  assert.ok(earlyClear.error);

  // Pass CI -> clear dispute hold -> release Phase 2 & 3
  const ciGreen = completeCiVerification(held.yard!, liveYard.workflows[0].id, 'Aarav Mehta');
  const cleared = clearYardDisputeHold(ciGreen, 'founder@acmerealty.com');
  assert.ok(cleared.yard);

  const rel2 = releaseYardEscrowPhase(cleared.yard!, 2, 'founder@acmerealty.com');
  const rel3 = releaseYardEscrowPhase(rel2.yard!, 3, 'founder@acmerealty.com');
  assert.equal(rel3.yard!.escrow!.escrowStatus, 'All 3 Phases Released');

  // Review note & verified graduation to Showcase
  const reviewed = addDeliverableReviewNote(rel3.yard!, liveYard.workflows[0].id, {
    authorName: 'founder@acmerealty.com',
    role: 'Founder',
    verdict: 'approved',
    note: 'Basis-point rounding verified across 14 rent rolls.',
  });
  assert.ok(reviewed.yard);

  const shipped = verifyAndShipWorkflow(
    reviewed.yard!,
    liveYard.workflows[0].id,
    'founder@acmerealty.com',
    { rating: 5, quote: 'Shipped 5-min sandbox directly into production Yard.' }
  );
  assert.ok(shipped.yard);
  const telemetry = computeYardCliTelemetry(shipped.yard!);
  assert.equal(telemetry.liveSandboxesCount, 1);

  const showcaseCard = buildGraduatedShowcaseProject(
    shipped.yard!,
    shipped.yard!.workflows[0],
    PEOPLE_DIRECTORY,
    BUILDERS
  );
  assert.equal(showcaseCard.state, 'Launched');
  assert.equal(showcaseCard.title, 'Rent-Roll Cap Validator — 5-Min Live Sandbox');
  assert.ok(showcaseCard.description.includes('production Yard'));
});

test('triggerStructuredCliSignal and syncYardTelemetryWithCustomMap update Directory telemetry, reviews, and Troubleshooting Timeline', () => {
  const baseYard = INITIAL_YARDS[0]; // wf-prop-1 belongs to aarav-mehta
  const wfId = 'wf-prop-1';

  const commitSig = triggerStructuredCliSignal(baseYard, wfId, 'ci-commit', 'Aarav Mehta');
  assert.ok(commitSig.yard);

  const regSig = triggerStructuredCliSignal(commitSig.yard!, wfId, 'regression', 'Maya Chen');
  assert.ok(regSig.yard);
  assert.equal(regSig.yard!.workflows.find((w) => w.id === wfId)?.sandboxProbeStatus, 'Degraded');

  const probeSig = triggerStructuredCliSignal(regSig.yard!, wfId, 'ci-probe', 'Aarav Mehta');
  assert.ok(probeSig.yard);
  assert.equal(probeSig.yard!.workflows.find((w) => w.id === wfId)?.sandboxProbeStatus, 'Live 200 OK');

  const shipped = verifyAndShipWorkflow(probeSig.yard!, wfId, 'Maya Chen', {
    rating: 4,
    quote: 'Clean regression recovery on multi-year caps.',
  });
  assert.ok(shipped.yard);

  const updatedYards = INITIAL_YARDS.map((y) => (y.id === baseYard.id ? shipped.yard! : y));
  const baseline = syncYardTelemetryWithCustomMap(INITIAL_YARDS, {}, BUILDERS)['aarav-mehta'];
  const synced = syncYardTelemetryWithCustomMap(updatedYards, {}, BUILDERS)['aarav-mehta'];

  assert.equal(synced.rawMetrics.completedSandboxes, baseline.rawMetrics.completedSandboxes + 1);
  assert.equal(synced.customerSatisfaction.reviewCount, baseline.customerSatisfaction.reviewCount + 1);
  assert.equal(synced.customerSatisfaction.latestQuote, 'Clean regression recovery on multi-year caps.');
  assert.ok(
    synced.identityStamp.troubleshootingTimeline[0].symptom.includes('CLI regression probe failed')
  );
  assert.ok(synced.cliTracker.commitsPerHour > baseline.cliTracker.commitsPerHour);
});

test('filterDeliverablesForView, filterYardActivity, and getNextDeliverableAction organize workspace clarity cleanly', () => {
  const yard = INITIAL_YARDS[0]; // proppulse-ai

  const allList = filterDeliverablesForView(yard.workflows, 'all', 'aarav-mehta');
  assert.equal(allList.length, yard.workflows.length);
  assert.equal(allList[allList.length - 1].status, 'Verified');

  const mine = filterDeliverablesForView(yard.workflows, 'mine', 'aarav-mehta');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, 'wf-prop-1');

  const ready = filterDeliverablesForView(yard.workflows, 'ci-ready', 'maya-chen');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].id, 'wf-prop-1');

  const verified = filterDeliverablesForView(yard.workflows, 'verified', 'maya-chen');
  assert.equal(verified.length, 1);
  assert.equal(verified[0].id, 'wf-prop-3');

  assert.equal(getNextDeliverableAction(yard.workflows[3]).kind, 'start-execution');
  assert.equal(getNextDeliverableAction(yard.workflows[1]).kind, 'run-ci');
  assert.equal(getNextDeliverableAction(yard.workflows[1], true).label, 'Running CI…');
  assert.equal(getNextDeliverableAction(yard.workflows[0]).kind, 'verify-ship');
  assert.equal(getNextDeliverableAction(yard.workflows[2], false, false).kind, 'graduate');
  assert.equal(getNextDeliverableAction(yard.workflows[2], false, true).kind, 'none');

  const engEvents = filterYardActivity(yard.activityLog, 'engineering');
  assert.ok(engEvents.every((e) => ['commit', 'ci', 'recovery', 'workflow'].includes(e.kind)));

  const opsEvents = filterYardActivity(yard.activityLog, 'operations');
  assert.ok(opsEvents.every((e) => ['yard', 'member', 'escrow', 'dispute'].includes(e.kind)));

  const branchSearch = filterDeliverablesForView(yard.workflows, 'all', 'maya-chen', 'cap-rate', PEOPLE_DIRECTORY);
  assert.equal(branchSearch.length, 1);
  assert.equal(branchSearch[0].id, 'wf-prop-2');

  const ownerSearch = filterDeliverablesForView(yard.workflows, 'all', 'maya-chen', 'diego', PEOPLE_DIRECTORY);
  assert.equal(ownerSearch.length, 1);
  assert.equal(ownerSearch[0].id, 'wf-prop-3');
});

test('buildDeliverablePreviewAudit and resolvePersonForBuilder derive verified inspection metadata cleanly', () => {
  const yard = INITIAL_YARDS[0];
  const liveAudit = buildDeliverablePreviewAudit(yard.workflows[0], yard.name);
  assert.equal(liveAudit.isLive, true);
  assert.equal(liveAudit.httpStatus, '200 OK · TLS Verified');
  assert.equal(liveAudit.assertions.length, 3);
  assert.ok(liveAudit.assertions.every((a) => a.passed));

  const queuedAudit = buildDeliverablePreviewAudit(yard.workflows[3], yard.name);
  assert.equal(queuedAudit.isLive, false);
  assert.equal(queuedAudit.httpStatus, 'Queued');

  const aaravBuilder = BUILDERS.find((b) => b.id === 'aarav-mehta')!;
  const resolvedExisting = resolvePersonForBuilder(aaravBuilder, PEOPLE_DIRECTORY);
  assert.equal(resolvedExisting.id, 'aarav-mehta');

  const customBuilder = {
    ...aaravBuilder,
    id: 'custom-backend-eng',
    name: 'Elena Vance',
    domain: 'Payments APIs',
    stackSummary: 'Go · Postgres · gRPC',
  };
  assert.equal(suggestRoleForBuilder(customBuilder), 'Backend developer');
  assert.equal(
    suggestRoleForBuilder({ ...customBuilder, domain: 'Cloud Infrastructure' }),
    'Software architect'
  );
  const resolvedCustom = resolvePersonForBuilder(customBuilder, PEOPLE_DIRECTORY);
  assert.equal(resolvedCustom.id, 'custom-backend-eng');
  assert.equal(resolvedCustom.name, 'Elena Vance');
  assert.equal(resolvedCustom.defaultTools, customBuilder.tools);
  assert.equal(resolvedCustom.baseScores.domain, customBuilder.scores.domain);
});

