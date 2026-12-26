import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDER_TRUST_TELEMETRY,
  SANDBOX_TEMPLATES,
} from '../data/founderOnboardingData';
import { BUILDERS } from '../data/shipyardsData';
import { INITIAL_YARDS } from '../data/yardPipelineData';
import {
  approveDealPhase,
  buildDeliverableTimelineEvents,
  completeSandboxCiAndDemo,
  computeDeveloperTier,
  createFounderSandboxDeal,
  parseAndValidateFounderIdea,
  raiseSandboxDisputeHold,
  resolveSandboxDisputeWithGate,
  assembleClaimedBuilderBerth,
  getBuilderTrustTelemetry,
  validateVerifiedDomainEmail,
} from './founderOnboardingLogic';

test('parseAndValidateFounderIdea turns vague founder ideas into concrete domain, budget, timeline, and 3-phase split', () => {
  const genericSaas = parseAndValidateFounderIdea('build me a SaaS');
  assert.ok(genericSaas.concreteDomain.length > 0);
  assert.ok(genericSaas.estimatedBudgetUsd >= 500);
  assert.ok(genericSaas.timelineWeeks >= 2);
  assert.equal(genericSaas.milestoneSplit.length, 3);
  assert.equal(genericSaas.milestoneSplit[0].title, 'Concept approval');
  assert.equal(genericSaas.milestoneSplit[1].title, 'Screenshot of build');
  assert.equal(genericSaas.milestoneSplit[2].title, 'Deploy to URL');
  const sum = genericSaas.milestoneSplit.reduce((acc, m) => acc + m.amountUsd, 0);
  assert.equal(sum, genericSaas.estimatedBudgetUsd);

  const rentRoll = parseAndValidateFounderIdea(
    'Need a rent-roll cap calculator with PDF export'
  );
  assert.equal(rentRoll.matchedTemplate.id, 'tpl-rentroll');
  assert.equal(rentRoll.domainKey, 'Real Estate');
  assert.ok(rentRoll.estimatedBudgetUsd > SANDBOX_TEMPLATES[0].estimatedBudgetUsd);
});

test('FounderSandboxDeal enforces 3-phase milestone guards and dispute resolution escrow hold', () => {
  const spec = parseAndValidateFounderIdea('rent-roll cap calculator');
  const builder = BUILDERS[0];
  const created = createFounderSandboxDeal({
    founderEmail: 'founder@acmerealty.com',
    spec,
    builder,
    template: spec.matchedTemplate,
  });
  assert.ok(created.deal);
  let deal = created.deal!;

  // Cannot release Phase 2 before build screenshot & CI pass
  const blockedPhase2 = approveDealPhase(deal, 2);
  assert.ok(blockedPhase2.error);

  // Release Phase 1 (Concept approval)
  const rel1 = approveDealPhase(deal, 1);
  assert.ok(rel1.deal);
  deal = rel1.deal!;
  assert.equal(deal.milestones[0].state, 'Released');

  // Raise Dispute Hold -> blocks subsequent releases until CI + URL gate pass
  const disputed = raiseSandboxDisputeHold(deal, 'Cap-rate export missing CAM field');
  assert.ok(disputed.deal);
  deal = disputed.deal!;
  assert.equal(deal.escrowState, 'Dispute Hold · Funds Protected');

  // Cannot resolve dispute before CI + Live 200 OK pass
  const prematureResolve = resolveSandboxDisputeWithGate(deal);
  assert.ok(prematureResolve.error);

  // Builder passes CI & captures screenshot + Live 200 OK
  deal = completeSandboxCiAndDemo(deal);
  assert.equal(deal.sandboxHealth, 'Live 200 OK');
  // Still frozen until hold is cleared
  const stillFrozen = approveDealPhase(deal, 2);
  assert.ok(stillFrozen.error);

  // Resolve dispute cleanly once gate passes
  const cleared = resolveSandboxDisputeWithGate(deal);
  assert.ok(cleared.deal);
  deal = cleared.deal!;
  assert.equal(deal.escrowState, 'Escrow Funded · Active');

  const rel2 = approveDealPhase(deal, 2);
  assert.ok(rel2.deal);
  const rel3 = approveDealPhase(rel2.deal!, 3);
  assert.ok(rel3.deal);
  assert.equal(rel3.deal!.escrowState, 'All 3 Phases Released');
  assert.equal(rel3.deal!.workflow.status, 'Verified');
});

test('computeDeveloperTier computes Tier 1-4 hierarchy from objective metrics', () => {
  const aaravTier = computeDeveloperTier(BUILDER_TRUST_TELEMETRY['aarav-mehta']);
  assert.equal(aaravTier.tier, 4);
  assert.ok(aaravTier.compositeTrustScore >= 90);

  const mayaTier = computeDeveloperTier(BUILDER_TRUST_TELEMETRY['maya-chen']);
  assert.equal(mayaTier.tier, 2);

  const tier1 = computeDeveloperTier({
    ...BUILDER_TRUST_TELEMETRY['maya-chen'],
    rawMetrics: {
      completedSandboxes: 2,
      ciPassRatePct: 86,
      codeReviewsAccepted: 4,
      uptimePct: 99.1,
    },
    reliabilityPct: 84,
  });
  assert.equal(tier1.tier, 1);
});

test('buildDeliverableTimelineEvents maps WorkflowDeliverable stages and CI status into chronological timeline entries', () => {
  const wf = INITIAL_YARDS[0].workflows[0]; // Checks Passing, 3 stages, 2 commits
  const timeline = buildDeliverableTimelineEvents(wf);
  assert.equal(timeline.length, wf.stages.length + 2);
  assert.equal(timeline[0].phaseLabel, 'Backlog · Spec Locked');
  assert.equal(timeline[timeline.length - 1].tone, 'emerald');
  assert.equal(timeline[timeline.length - 1].artifactBadge, wf.previewUrl);
});

test('validateVerifiedDomainEmail and assembleClaimedBuilderBerth validate inputs and produce verifiable berth + CLI telemetry', () => {
  const badEmail = validateVerifiedDomainEmail('not-an-email');
  assert.equal(badEmail.valid, false);
  assert.ok(badEmail.error);

  const goodEmail = validateVerifiedDomainEmail('Kiran@FinOps.run');
  assert.equal(goodEmail.valid, true);
  assert.equal(goodEmail.domain, 'finops.run');

  const invalidAssembly = assembleClaimedBuilderBerth({
    handle: 'kiranrao',
    berthNo: '044',
    repoSlug: 'github.com/kiranrao/ledger-kit',
    verifiedCommits: 38,
    detectedStack: 'TypeScript · Next.js · Postgres',
    scores: { domain: 91, direction: 89, verification: 94 },
    displayName: 'Kiran Rao',
    domainKey: 'Fintech',
    verifiedEmail: 'bad-email',
    location: 'Bengaluru, IN',
    hourlyRate: 55,
    primaryTools: 'Claude Code + Cursor',
    activeConcurrency: 2,
    commitsPerHour: 4.2,
    promptsPerDeliverable: 15,
    errorRecoveryMode: 'Root-cause bisect',
    completedSandboxes: 10,
    ciPassRatePct: 96,
    reliabilityPct: 95,
    troubleshootingSymptom: 'Duplicate webhook retries inflated settlement balance',
    troubleshootingRootCause: 'Non-atomic upsert lacked transaction isolation',
    troubleshootingResolution: 'Wrapped ledger insert in serializable CTE & added integration spec',
  });
  assert.ok(invalidAssembly.error);

  const validAssembly = assembleClaimedBuilderBerth({
    handle: 'kiranrao',
    berthNo: '044',
    repoSlug: 'github.com/kiranrao/ledger-kit',
    verifiedCommits: 38,
    detectedStack: 'TypeScript · Next.js · Postgres',
    scores: { domain: 91, direction: 89, verification: 94 },
    displayName: 'Kiran Rao',
    domainKey: 'Fintech',
    verifiedEmail: 'kiran@finops.run',
    location: 'Bengaluru, IN',
    hourlyRate: 55,
    primaryTools: 'Claude Code + Cursor',
    activeConcurrency: 2,
    commitsPerHour: 4.2,
    promptsPerDeliverable: 15,
    errorRecoveryMode: 'Root-cause bisect',
    completedSandboxes: 10,
    ciPassRatePct: 96,
    reliabilityPct: 95,
    troubleshootingSymptom: 'Duplicate webhook retries inflated settlement balance',
    troubleshootingRootCause: 'Non-atomic upsert lacked transaction isolation',
    troubleshootingResolution: 'Wrapped ledger insert in serializable CTE & added integration spec',
  });
  assert.equal(validAssembly.error, undefined);
  assert.ok(validAssembly.builder && validAssembly.telemetry);
  assert.equal(validAssembly.builder!.id, 'claimed-kiranrao');
  assert.equal(validAssembly.builder!.initials, 'KR');
  assert.equal(validAssembly.telemetry!.cliTracker.liveSandboxUrls.length, 2);
  assert.equal(validAssembly.telemetry!.identityStamp.domainAuthority, 'DNS/MX verified · finops.run');
  assert.equal(computeDeveloperTier(validAssembly.telemetry!).tier, 3);

  const resolved = getBuilderTrustTelemetry(validAssembly.builder!.id, {
    [validAssembly.builder!.id]: validAssembly.telemetry!,
  });
  assert.equal(resolved.identityStamp.verifiedEmail, 'kiran@finops.run');
});
