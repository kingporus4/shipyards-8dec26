import {
  BUILDER_TRUST_TELEMETRY,
  SANDBOX_TEMPLATES,
  type BuilderTrustTelemetry,
  type DeveloperTierNumber,
  type SandboxTemplate,
} from '../data/founderOnboardingData';
import type { BuilderProfile } from '../data/shipyardsData';
import type { WorkflowDeliverable } from '../data/yardPipelineData';
import { isStageAiAssisted, mapStatusToPhase } from './yardPipelineLogic';

export type DealMilestonePhaseNumber = 1 | 2 | 3;

export type DealMilestoneState =
  | 'Held in Escrow'
  | 'Ready for Sign-off'
  | 'Released'
  | 'Frozen · Dispute Hold';

export interface DealMilestonePhase {
  phase: DealMilestonePhaseNumber;
  title: string;
  deliverableProof: string;
  pct: number;
  amountUsd: number;
  state: DealMilestoneState;
}

export interface ValidatedProjectSpec {
  rawIdea: string;
  concreteDomain: string;
  domainKey: string;
  matchedTemplate: SandboxTemplate;
  estimatedBudgetUsd: number;
  timelineWeeks: number;
  sandboxEtaMinutes: number;
  scopeSummary: string;
  failureModes: [string, string];
  suggestedBuilderId: string;
  milestoneSplit: Array<{
    phase: DealMilestonePhaseNumber;
    title: string;
    deliverableProof: string;
    pct: number;
    amountUsd: number;
  }>;
}

export type EscrowAccountState =
  | 'Escrow Funded · Active'
  | 'Dispute Hold · Funds Protected'
  | 'All 3 Phases Released';

export interface FounderSandboxDeal {
  id: string;
  founderEmail: string;
  spec: ValidatedProjectSpec;
  builderId: string;
  builderName: string;
  builderBerth: string;
  templateId: string;
  templateName: string;
  sandboxUrl: string;
  sandboxHealth: 'Provisioning' | 'Demo Screenshot Ready' | 'Live 200 OK';
  screenshotCaptured: boolean;
  workflow: WorkflowDeliverable;
  escrowState: EscrowAccountState;
  disputeReason: string | null;
  milestones: DealMilestonePhase[];
  auditTrail: Array<{
    id: string;
    timestamp: string;
    kind: 'validator' | 'sandbox' | 'ci' | 'escrow' | 'dispute';
    summary: string;
  }>;
}

export interface DeveloperTierSummary {
  tier: DeveloperTierNumber;
  label: string;
  shortTag: string;
  nextTierHint: string;
  compositeTrustScore: number;
}

export interface WorkflowTimelineEntry {
  id: string;
  stepNo: string;
  phaseLabel: string;
  title: string;
  detail: string;
  timestampLabel: string;
  status: 'completed' | 'active' | 'blocked' | 'queued';
  tone: 'emerald' | 'amber' | 'neutral';
  aiAssisted?: boolean;
  aiTool?: string;
  artifactBadge?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function slugify(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sandbox'
  );
}

export function buildDealMilestoneSplit(totalBudgetUsd: number): Array<{
  phase: DealMilestonePhaseNumber;
  title: string;
  deliverableProof: string;
  pct: number;
  amountUsd: number;
}> {
  const phase1 = Math.round(totalBudgetUsd * 0.2);
  const phase2 = Math.round(totalBudgetUsd * 0.4);
  const phase3 = totalBudgetUsd - phase1 - phase2;

  return [
    {
      phase: 1,
      title: 'Concept approval',
      deliverableProof: 'Domain constraints & schema contract signed off',
      pct: 20,
      amountUsd: phase1,
    },
    {
      phase: 2,
      title: 'Screenshot of build',
      deliverableProof: 'Working build screenshot + automated CI checks green',
      pct: 40,
      amountUsd: phase2,
    },
    {
      phase: 3,
      title: 'Deploy to URL',
      deliverableProof: 'Live production URL passes 200 OK & workflow verification',
      pct: 40,
      amountUsd: phase3,
    },
  ];
}

export function parseAndValidateFounderIdea(
  rawIdea: string,
  preferredTemplateId?: string
): ValidatedProjectSpec {
  const text = rawIdea.trim();
  const lower = text.toLowerCase();

  let matched = preferredTemplateId
    ? SANDBOX_TEMPLATES.find((t) => t.id === preferredTemplateId)
    : undefined;

  if (!matched) {
    if (
      lower.includes('rent') ||
      lower.includes('lease') ||
      lower.includes('real estate') ||
      lower.includes('property') ||
      lower.includes('cap')
    ) {
      matched = SANDBOX_TEMPLATES[0]; // Rent-Roll Cap Validator
    } else if (
      lower.includes('bank') ||
      lower.includes('csv') ||
      lower.includes('ledger') ||
      lower.includes('invoice') ||
      lower.includes('fintech') ||
      lower.includes('payment')
    ) {
      matched = SANDBOX_TEMPLATES[1]; // Idempotent Ledger Starter
    } else if (
      lower.includes('clinic') ||
      lower.includes('patient') ||
      lower.includes('doctor') ||
      lower.includes('dental') ||
      lower.includes('health') ||
      lower.includes('appointment')
    ) {
      matched = SANDBOX_TEMPLATES[2]; // Clinic Queue & SMS Triage
    } else if (
      lower.includes('store') ||
      lower.includes('shop') ||
      lower.includes('inventory') ||
      lower.includes('retail') ||
      lower.includes('stock')
    ) {
      matched = SANDBOX_TEMPLATES[3]; // Offline Retail Stocktake
    } else if (lower.includes('saas') || lower.includes('portal') || lower.includes('b2b')) {
      matched = SANDBOX_TEMPLATES[4]; // Tenant-Scoped SaaS Kit
    } else {
      matched = SANDBOX_TEMPLATES[0];
    }
  }

  // Adjust complexity slightly if founder specifies multiple workflows or integrations
  const complexitySignals = ['export', 'pdf', 'multi', 'tenant', 'auth', 'webhook', 'sms', 'stripe']
    .filter((kw) => lower.includes(kw)).length;

  const estimatedBudgetUsd = matched.estimatedBudgetUsd + complexitySignals * 45;
  const timelineWeeks = matched.timelineWeeks + (complexitySignals >= 3 ? 1 : 0);

  const concreteDomain =
    lower === 'build me a saas' || lower.length < 18
      ? matched.concreteDomain
      : `${matched.domainKey} · ${matched.name}`;

  const scopeSummary =
    text.length >= 24 && !lower.startsWith('build me a saas')
      ? `${text.replace(/\.$/, '')}. Scoped with ${matched.name} starter guardrails.`
      : matched.defaultScopeSummary;

  return {
    rawIdea: text || 'Build me a SaaS',
    concreteDomain,
    domainKey: matched.domainKey,
    matchedTemplate: matched,
    estimatedBudgetUsd,
    timelineWeeks,
    sandboxEtaMinutes: matched.sandboxEtaMinutes,
    scopeSummary,
    failureModes: matched.failureModes,
    suggestedBuilderId: matched.suggestedBuilderId,
    milestoneSplit: buildDealMilestoneSplit(estimatedBudgetUsd),
  };
}

export function computeDeveloperTier(
  telemetry: BuilderTrustTelemetry
): DeveloperTierSummary {
  const { completedSandboxes, ciPassRatePct, codeReviewsAccepted, uptimePct } =
    telemetry.rawMetrics;
  const { reliabilityPct, customerSatisfaction, scalabilityTrust } = telemetry;

  const compositeTrustScore = Math.round(
    clamp(
      ciPassRatePct * 0.35 +
        reliabilityPct * 0.3 +
        (customerSatisfaction.rating / 5) * 100 * 0.2 +
        Math.min(100, (uptimePct - 98) * 50) * 0.15,
      65,
      99
    )
  );

  if (
    completedSandboxes >= 12 &&
    ciPassRatePct >= 96 &&
    reliabilityPct >= 94 &&
    codeReviewsAccepted >= 30 &&
    scalabilityTrust.maxConcurrentFeatures >= 3
  ) {
    return {
      tier: 4,
      label: 'Tier 4 · Principal Engineer',
      shortTag: 'Tier 4',
      nextTierHint: 'Top reliability bracket · Multi-feature verified',
      compositeTrustScore,
    };
  }

  if (
    completedSandboxes >= 9 &&
    ciPassRatePct >= 94 &&
    reliabilityPct >= 92 &&
    codeReviewsAccepted >= 25
  ) {
    return {
      tier: 3,
      label: 'Tier 3 · Senior Engineer',
      shortTag: 'Tier 3',
      nextTierHint: `${Math.max(0, 12 - completedSandboxes)} launches to Tier 4`,
      compositeTrustScore,
    };
  }

  if (completedSandboxes >= 5 && ciPassRatePct >= 90 && reliabilityPct >= 88) {
    return {
      tier: 2,
      label: 'Tier 2 · Verified Builder',
      shortTag: 'Tier 2',
      nextTierHint: `${Math.max(0, 9 - completedSandboxes)} launches to Tier 3`,
      compositeTrustScore,
    };
  }

  return {
    tier: 1,
    label: 'Tier 1 · Provisional',
    shortTag: 'Tier 1',
    nextTierHint: `${Math.max(0, 5 - completedSandboxes)} verified launches to Tier 2`,
    compositeTrustScore,
  };
}

export function getBuilderTrustTelemetry(
  builderId: string,
  customMap?: Record<string, BuilderTrustTelemetry>
): BuilderTrustTelemetry {
  if (customMap && customMap[builderId]) {
    return customMap[builderId];
  }
  return (
    BUILDER_TRUST_TELEMETRY[builderId] ?? BUILDER_TRUST_TELEMETRY['aarav-mehta']
  );
}

export interface ClaimedBerthInput {
  handle: string;
  berthNo: string;
  repoSlug: string;
  verifiedCommits: number;
  detectedStack: string;
  scores: {
    domain: number;
    direction: number;
    verification: number;
  };
  displayName: string;
  domainKey: 'Fintech' | 'Healthcare' | 'Commerce' | 'Education' | 'Logistics';
  verifiedEmail: string;
  location: string;
  hourlyRate: number;
  primaryTools: string;
  activeConcurrency: 1 | 2 | 3;
  commitsPerHour: number;
  promptsPerDeliverable: number;
  errorRecoveryMode: 'Root-cause bisect' | 'Schema-first isolate' | 'Fixture replay';
  completedSandboxes: number;
  ciPassRatePct: number;
  reliabilityPct: number;
  troubleshootingSymptom: string;
  troubleshootingRootCause: string;
  troubleshootingResolution: string;
}

export function validateVerifiedDomainEmail(rawEmail: string): {
  valid: boolean;
  email: string;
  domain?: string;
  error?: string;
} {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    return { valid: false, email, error: 'Enter a work domain email to anchor identity.' };
  }
  const match = /^[^\s@]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(email);
  if (!match) {
    return {
      valid: false,
      email,
      error: 'Use a valid email format with a verifiable domain (e.g. name@studio.dev).',
    };
  }
  return { valid: true, email, domain: match[1] };
}

function buildInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function assembleClaimedBuilderBerth(input: ClaimedBerthInput): {
  error?: string;
  builder?: BuilderProfile;
  telemetry?: BuilderTrustTelemetry;
} {
  const displayName = input.displayName.trim();
  if (displayName.length < 2) {
    return { error: 'Enter your display name (at least 2 characters).' };
  }

  const emailCheck = validateVerifiedDomainEmail(input.verifiedEmail);
  if (!emailCheck.valid || !emailCheck.domain) {
    return { error: emailCheck.error ?? 'Invalid verification email.' };
  }

  if (Number.isNaN(input.hourlyRate) || input.hourlyRate < 15 || input.hourlyRate > 350) {
    return { error: 'Set an hourly rate between $15 and $350/hr.' };
  }

  const symptom = input.troubleshootingSymptom.trim();
  const rootCause = input.troubleshootingRootCause.trim();
  const resolution = input.troubleshootingResolution.trim();
  if (symptom.length < 6 || resolution.length < 6) {
    return {
      error:
        'Describe a real failure symptom and commit resolution (min 6 characters each) for the identity stamp.',
    };
  }

  const normalizedHandle = input.handle.trim().toLowerCase() || 'builder';
  const builderId = `claimed-${slugify(normalizedHandle)}`;
  const concurrency = clamp(Math.round(input.activeConcurrency), 1, 4);
  const completedSandboxes = clamp(Math.round(input.completedSandboxes), 1, 40);
  const ciPassRatePct = clamp(Math.round(input.ciPassRatePct), 75, 100);
  const reliabilityPct = clamp(Math.round(input.reliabilityPct), 75, 100);
  const commitsPerHour = Math.round(clamp(input.commitsPerHour, 0.5, 12) * 10) / 10;
  const promptsPerDeliverable = clamp(Math.round(input.promptsPerDeliverable), 4, 60);

  const liveSandboxUrls = Array.from({ length: concurrency }, (_, idx) => {
    const suffix = idx === 0 ? 'primary' : idx === 1 ? 'staging' : 'canary';
    return `sbx-${normalizedHandle.slice(0, 10)}-${suffix}-${input.berthNo}.shipyards.run`;
  });

  const maxConcurrentFeatures = Math.max(2, concurrency + 1);
  const codeReviewsAccepted = completedSandboxes * 3;
  const uptimePct = Number((99.4 + (ciPassRatePct - 85) * 0.036).toFixed(2));
  const fixSha = `${normalizedHandle.slice(0, 3)}${input.berthNo}c7`.slice(0, 7);

  const builder: BuilderProfile = {
    id: builderId,
    name: displayName,
    initials: buildInitials(displayName),
    berth: input.berthNo,
    location: input.location.trim() || 'Remote · CLI Linked',
    domain: `${input.domainKey} · CLI-verified specialist`,
    domainKey: input.domainKey,
    tools: `${input.primaryTools} · ${input.detectedStack.split('·')[0].trim()}`,
    stackSummary: input.detectedStack,
    rate: Math.round(input.hourlyRate),
    availability: 'Available · CLI telemetry active',
    waitlist: false,
    scores: {
      domain: input.scores.domain,
      direction: input.scores.direction,
      verification: input.scores.verification,
    },
    latestLaunch: {
      name: `${normalizedHandle}-core`,
      repo: input.repoSlug,
      summary: `${input.verifiedCommits} commits verified via shipyards-cli with ${ciPassRatePct}% CI pass rate and ${concurrency} active sandbox URLs.`,
    },
    evidenceNotes: {
      domain: `Scoped workflows for ${input.domainKey.toLowerCase()} backed by ${input.repoSlug}.`,
      direction: `${input.primaryTools} workflow averaging ${promptsPerDeliverable} prompts per deliverable and ${input.errorRecoveryMode.toLowerCase()} recovery.`,
      verification: `${ciPassRatePct}% automated CI pass rate across ${completedSandboxes} delivered sandboxes (${uptimePct}% uptime).`,
    },
  };

  const telemetry: BuilderTrustTelemetry = {
    builderId,
    rawMetrics: {
      completedSandboxes,
      ciPassRatePct,
      codeReviewsAccepted,
      uptimePct,
    },
    scalabilityTrust: {
      maxConcurrentFeatures,
      verifiedLocK: Math.max(8, Math.round(input.verifiedCommits * 0.45)),
      label: `Handles up to ${maxConcurrentFeatures} parallel features · CLI verified`,
    },
    reliabilityPct,
    customerSatisfaction: {
      rating: Number(Math.min(5.0, 4.5 + (reliabilityPct - 85) * 0.03).toFixed(1)),
      reviewCount: Math.max(1, Math.round(completedSandboxes * 0.8)),
      latestQuote: `Shipped live ${input.domainKey.toLowerCase()} sandbox cleanly with zero escrow holds.`,
      latestFounder: `Verified Founder · ${emailCheck.domain}`,
    },
    cliTracker: {
      activeConcurrency: concurrency,
      maxSafeConcurrency: maxConcurrentFeatures,
      liveSandboxUrls,
      commitsPerHour,
      focusedHours7d: Number((commitsPerHour * 4.8).toFixed(1)),
      aiIntegrationDepth: {
        primaryTools: input.primaryTools,
        promptsPerDeliverable,
        specRefinedPct: Math.min(98, Math.max(82, ciPassRatePct - 2)),
      },
      errorHandling: {
        primaryMode: input.errorRecoveryMode,
        bisectPct: input.errorRecoveryMode === 'Root-cause bisect' ? 88 : 81,
        quickRestartPct: input.errorRecoveryMode === 'Root-cause bisect' ? 12 : 19,
        avgRecoveryMinutes: Math.max(5, Math.round(22 - commitsPerHour * 2.5)),
      },
    },
    identityStamp: {
      verifiedEmail: emailCheck.email,
      domainAuthority: `DNS/MX verified · ${emailCheck.domain}`,
      aiAssistedBadge: `Scope refined with AI review · ${input.primaryTools}`,
      troubleshootingTimeline: [
        {
          id: `tr-${builderId}-1`,
          when: 'Recent commit',
          symptom,
          rootCause:
            rootCause ||
            'Isolated failing edge fixture cleanly before UI generation',
          resolution,
          fixSha,
          recoveryMinutes: Math.max(4, Math.round(20 - commitsPerHour * 2.2)),
        },
      ],
    },
  };

  return { builder, telemetry };
}

export function createFounderSandboxDeal(input: {
  founderEmail: string;
  spec: ValidatedProjectSpec;
  builder: BuilderProfile;
  template: SandboxTemplate;
}): { error?: string; deal?: FounderSandboxDeal } {
  const email = input.founderEmail.trim();
  if (!email || !email.includes('@') || !email.includes('.')) {
    return { error: 'Enter your founder email to anchor the sandbox & escrow.' };
  }

  const slug = slugify(input.template.name).slice(0, 18);
  const branchName = `sandbox/${slug}-${input.builder.berth}`;
  const sandboxUrl = `https://sbx-${slug}-${input.builder.berth}.shipyards.run`;

  const workflow: WorkflowDeliverable = {
    id: `wf-sbx-${Date.now().toString(36)}`,
    title: `${input.template.name} — 5-Min Live Sandbox`,
    domainConstraint: input.spec.failureModes[0],
    architecturalContract: `Starter template ${input.template.name} (${input.template.stackLabel}) with isolated verification fixture.`,
    definitionOfDone: input.spec.failureModes[1],
    assigneePersonId: input.builder.id,
    assigneeRole: 'Backend developer',
    branchName,
    aiTool: input.builder.tools.split('·')[0].trim(),
    stages: [
      {
        id: 'sbx-1',
        label: '01. Lock concept scope & template invariants',
        completed: true,
        aiAssisted: false,
      },
      {
        id: 'sbx-2',
        label: '02. Generate domain logic + capture build screenshot',
        completed: false,
        aiAssisted: true,
        aiNote: `${input.builder.tools.split('·')[0].trim()} sandbox synthesis`,
      },
      {
        id: 'sbx-3',
        label: '03. Pass CI suite & deploy live sandbox URL',
        completed: false,
        aiAssisted: true,
        aiNote: 'Automated smoke & URL 200 OK gate',
      },
    ],
    commits: [
      {
        sha: '1f9a04c',
        message: `Bootstrap ${input.template.name} schema & domain invariant tests`,
        authorName: input.builder.name,
        timeAgo: 'Just now',
        check: 'Build verified',
      },
    ],
    ciStatus: 'Pending',
    status: 'Executing',
    previewUrl: sandboxUrl.replace('https://', ''),
  };

  const milestones: DealMilestonePhase[] = input.spec.milestoneSplit.map((m) => ({
    ...m,
    state: m.phase === 1 ? 'Ready for Sign-off' : 'Held in Escrow',
  }));

  return {
    deal: {
      id: `deal-${Date.now().toString(36)}`,
      founderEmail: email,
      spec: input.spec,
      builderId: input.builder.id,
      builderName: input.builder.name,
      builderBerth: input.builder.berth,
      templateId: input.template.id,
      templateName: input.template.name,
      sandboxUrl,
      sandboxHealth: 'Provisioning',
      screenshotCaptured: false,
      workflow,
      escrowState: 'Escrow Funded · Active',
      disputeReason: null,
      milestones,
      auditTrail: [
        {
          id: 'aud-1',
          timestamp: 'Just now',
          kind: 'validator',
          summary: `Validated idea into "${input.spec.concreteDomain}" ($${input.spec.estimatedBudgetUsd}, ${input.spec.timelineWeeks}w)`,
        },
        {
          id: 'aud-2',
          timestamp: 'Just now',
          kind: 'sandbox',
          summary: `Requested 5-min sandbox from ${input.builder.name} (#${input.builder.berth}) on ${input.template.name}`,
        },
      ],
    },
  };
}

export function completeSandboxCiAndDemo(
  deal: FounderSandboxDeal
): FounderSandboxDeal {
  const nextCommits = [
    ...deal.workflow.commits,
    {
      sha: '7c8e21b',
      message: `Pass ${deal.templateName} CI regression suite & capture build screenshot`,
      authorName: deal.builderName,
      timeAgo: 'Just now',
      check: 'Tests passed' as const,
    },
  ];

  const nextStages = deal.workflow.stages.map((s) => ({
    ...s,
    completed: true,
  }));

  const isDisputed = deal.escrowState === 'Dispute Hold · Funds Protected';

  return {
    ...deal,
    sandboxHealth: 'Live 200 OK',
    screenshotCaptured: true,
    workflow: {
      ...deal.workflow,
      stages: nextStages,
      commits: nextCommits,
      ciStatus: 'Passed',
      status: 'Checks Passing',
    },
    milestones: deal.milestones.map((m) => {
      if (isDisputed || m.state === 'Released') return m;
      if (m.phase === 2 || m.phase === 3) {
        return { ...m, state: 'Ready for Sign-off' };
      }
      return m;
    }),
    auditTrail: [
      {
        id: `aud-ci-${Date.now().toString(36)}`,
        timestamp: 'Just now',
        kind: 'ci',
        summary: `CI tests green, build screenshot captured, and ${deal.sandboxUrl} returned 200 OK`,
      },
      ...deal.auditTrail,
    ],
  };
}

export function approveDealPhase(
  deal: FounderSandboxDeal,
  phaseNumber: DealMilestonePhaseNumber
): { error?: string; deal?: FounderSandboxDeal } {
  if (deal.escrowState === 'Dispute Hold · Funds Protected') {
    return {
      error:
        'Payout blocked: funds are frozen under an active Dispute Hold until verification gates pass and the hold is cleared.',
    };
  }

  if (phaseNumber === 2 && !deal.screenshotCaptured) {
    return {
      error:
        'Phase 2 blocked: developer must pass CI and attach a verified build screenshot before releasing funds.',
    };
  }

  if (phaseNumber === 3 && (deal.workflow.ciStatus !== 'Passed' || deal.sandboxHealth !== 'Live 200 OK')) {
    return {
      error:
        'Phase 3 blocked: live sandbox URL must pass 200 OK & automated CI checks before final release.',
    };
  }

  const nextMilestones: DealMilestonePhase[] = deal.milestones.map((m) =>
    m.phase === phaseNumber ? { ...m, state: 'Released' } : m
  );

  const allReleased = nextMilestones.every((m) => m.state === 'Released');

  return {
    deal: {
      ...deal,
      escrowState: allReleased ? 'All 3 Phases Released' : deal.escrowState,
      workflow: allReleased
        ? {
            ...deal.workflow,
            status: 'Verified',
            verifiedByName: deal.founderEmail,
            verifiedAt: 'Just now',
          }
        : deal.workflow,
      milestones: nextMilestones,
      auditTrail: [
        {
          id: `aud-rel-${phaseNumber}-${Date.now().toString(36)}`,
          timestamp: 'Just now',
          kind: 'escrow',
          summary: `Released Phase ${phaseNumber} (${nextMilestones[phaseNumber - 1].title}) escrow ($${nextMilestones[phaseNumber - 1].amountUsd})`,
        },
        ...deal.auditTrail,
      ],
    },
  };
}

export function raiseSandboxDisputeHold(
  deal: FounderSandboxDeal,
  rawReason: string
): { error?: string; deal?: FounderSandboxDeal } {
  const reason =
    rawReason.trim() ||
    'Verification check discrepancy flagged by founder — holding remaining escrow.';

  return {
    deal: {
      ...deal,
      escrowState: 'Dispute Hold · Funds Protected',
      disputeReason: reason,
      milestones: deal.milestones.map((m) =>
        m.state === 'Released' ? m : { ...m, state: 'Frozen · Dispute Hold' }
      ),
      auditTrail: [
        {
          id: `aud-disp-${Date.now().toString(36)}`,
          timestamp: 'Just now',
          kind: 'dispute',
          summary: `Dispute Hold activated: remaining escrow frozen until verification gates pass (${reason})`,
        },
        ...deal.auditTrail,
      ],
    },
  };
}

export function resolveSandboxDisputeWithGate(
  deal: FounderSandboxDeal
): { error?: string; deal?: FounderSandboxDeal } {
  if (deal.workflow.ciStatus !== 'Passed' || deal.sandboxHealth !== 'Live 200 OK') {
    return {
      error:
        'Cannot clear Dispute Hold yet: automated CI checks and Live 200 OK URL gate must pass first.',
    };
  }

  return {
    deal: {
      ...deal,
      escrowState: 'Escrow Funded · Active',
      disputeReason: null,
      milestones: deal.milestones.map((m) => {
        if (m.state === 'Released') return m;
        if (m.phase === 1) return { ...m, state: 'Ready for Sign-off' };
        return {
          ...m,
          state: deal.screenshotCaptured ? 'Ready for Sign-off' : 'Held in Escrow',
        };
      }),
      auditTrail: [
        {
          id: `aud-res-${Date.now().toString(36)}`,
          timestamp: 'Just now',
          kind: 'dispute',
          summary:
            'Verification gate passed (CI + Live 200 OK) — Dispute Hold cleared cleanly',
        },
        ...deal.auditTrail,
      ],
    },
  };
}

export function buildDeliverableTimelineEvents(
  workflow: WorkflowDeliverable
): WorkflowTimelineEntry[] {
  const phase = mapStatusToPhase(workflow.status);
  const entries: WorkflowTimelineEntry[] = [];

  // Node 1: Spec & Scope Anchor
  entries.push({
    id: `${workflow.id}-tl-scope`,
    stepNo: '01',
    phaseLabel: 'Backlog · Spec Locked',
    title: workflow.title,
    detail: workflow.domainConstraint,
    timestampLabel: workflow.status === 'Scoped' ? 'Current gate' : 'Locked',
    status: 'completed',
    tone: 'emerald',
    artifactBadge: workflow.branchName,
  });

  // Stage Nodes from WorkflowDeliverable stages
  workflow.stages.forEach((stage, idx) => {
    const aiAssisted = isStageAiAssisted(stage);
    const stepNo = String(idx + 2).padStart(2, '0');
    const isCurrentActive =
      !stage.completed &&
      (idx === 0 || workflow.stages[idx - 1]?.completed);

    entries.push({
      id: `${workflow.id}-tl-stage-${stage.id}`,
      stepNo,
      phaseLabel: aiAssisted ? 'AI Execution Stage' : 'Human Architecture Gate',
      title: stage.label.replace(/^\d+\.\s*/, ''),
      detail: stage.aiNote ?? workflow.architecturalContract,
      timestampLabel: stage.completed
        ? 'Completed'
        : isCurrentActive
        ? 'In progress'
        : 'Queued',
      status: stage.completed
        ? 'completed'
        : isCurrentActive
        ? 'active'
        : 'queued',
      tone: stage.completed
        ? 'emerald'
        : isCurrentActive
        ? 'amber'
        : 'neutral',
      aiAssisted,
      aiTool: aiAssisted ? workflow.aiTool : undefined,
      artifactBadge: workflow.commits[idx]?.sha
        ? `git ${workflow.commits[idx].sha}`
        : undefined,
    });
  });

  // Final Gate: CI Check & Live Sandbox/Production URL Verification
  const ciStepNo = String(workflow.stages.length + 2).padStart(2, '0');
  const isVerified = workflow.status === 'Verified';
  const isCiGreen = workflow.ciStatus === 'Passed';

  entries.push({
    id: `${workflow.id}-tl-ci`,
    stepNo: ciStepNo,
    phaseLabel: isVerified ? 'Verified & Shipped' : 'CI & Live URL Gate',
    title: isVerified
      ? `Signed off by ${workflow.verifiedByName ?? 'Project Owner'}`
      : isCiGreen
      ? 'CI suite green · Ready for final verification'
      : 'Awaiting automated CI & preview health check',
    detail: workflow.definitionOfDone,
    timestampLabel: isVerified
      ? workflow.verifiedAt ?? 'Shipped'
      : isCiGreen
      ? 'CI Passed'
      : phase === 'backlog'
      ? 'Queued'
      : 'Pending CI',
    status: isVerified ? 'completed' : isCiGreen ? 'active' : 'queued',
    tone: isVerified || isCiGreen ? 'emerald' : 'amber',
    artifactBadge: workflow.previewUrl,
  });

  return entries;
}
