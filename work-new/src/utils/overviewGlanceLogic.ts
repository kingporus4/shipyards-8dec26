import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type {
  BuilderProfile,
  ViewId,
  YardProject,
} from '../data/shipyardsData';
import type { YardWorkspace } from '../data/yardPipelineData';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from './founderOnboardingLogic';
import { computeDirectoryCliSummary } from './shipyardsLogic';

export type PlatformGlanceModuleId =
  | 'validator-escrow'
  | 'dry-dock-yard'
  | 'cli-telemetry'
  | 'berth-hierarchy'
  | 'shipped-showcase';

export interface OverviewPlatformPulseMetric {
  id: string;
  kicker: string;
  value: string;
  unit: string;
  body: string;
  targetView: ViewId;
  yardMode?: 'workspace' | 'showcase';
}

export interface PlatformGlanceStat {
  label: string;
  value: string;
  tone?: 'neutral' | 'emerald' | 'amber';
}

export interface BifurcationModuleSpec {
  id: PlatformGlanceModuleId;
  indexNo: string;
  tabLabel: string;
  kicker: string;
  heading: string;
  summary: string;
  publicGlanceItems: string[];
  gatedPlatformItems: string[];
  gateLabel: string;
  entryLabel: string;
  targetView: ViewId;
  yardMode?: 'workspace' | 'showcase';
  stats: PlatformGlanceStat[];
}

export interface OverviewGlancePayload {
  pulseMetrics: OverviewPlatformPulseMetric[];
  modules: BifurcationModuleSpec[];
  escrowPreview: {
    yardName: string;
    totalBudgetUsd: number;
    timelineWeeks: number;
    sandboxUrl: string;
    sandboxHealth: string;
    escrowStatus: string;
    phases: Array<{
      phase: number;
      title: string;
      pct: number;
      amountUsd: number;
      state: string;
    }>;
  };
  yardPreview: {
    workspace: YardWorkspace;
    deliverables: Array<{
      id: string;
      title: string;
      assigneeName: string;
      assigneeRole: string;
      branchName: string;
      status: string;
      ciStatus: string;
      probeStatus: string;
      recoveryCount: number;
    }>;
  };
  cliPreview: {
    avgCommitsPerHour: number;
    totalLiveUrls: number;
    verifiedSignalsTotal: number;
    entries: Array<{
      builderId: string;
      berth: string;
      name: string;
      ide: string;
      commitsPerHour: number;
      concurrencyLabel: string;
      recoveryCount: number;
      primaryMode: string;
    }>;
  };
  berthHierarchyPreview: {
    tierCounts: Record<1 | 2 | 3 | 4, number>;
    topBuilders: Array<{
      builder: BuilderProfile;
      tierTag: string;
      tierLevel: number;
      compositeTrustScore: number;
      ciPassRatePct: number;
      completedSandboxes: number;
      verifiedEmail: string;
    }>;
  };
  showcasePreview: {
    launchedCount: number;
    refittingCount: number;
    graduatedCount: number;
    featuredProjects: YardProject[];
  };
}

export function buildOverviewPlatformPulse(params: {
  yards: YardWorkspace[];
  builders: BuilderProfile[];
  projects: YardProject[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
}): OverviewPlatformPulseMetric[] {
  const { yards, builders, projects, customTelemetry } = params;
  const cliSummary = computeDirectoryCliSummary(builders, customTelemetry);
  const escrowYards = yards.filter((y) => Boolean(y.escrow));

  return [
    {
      id: 'pulse-yards',
      kicker: 'Shared dry-dock Yards',
      value: String(yards.length),
      unit: 'active',
      body: `${escrowYards.length} escrow-backed workspaces with gated CI and role delegation.`,
      targetView: 'yard',
      yardMode: 'workspace',
    },
    {
      id: 'pulse-berths',
      kicker: 'Verified Builder Berths',
      value: String(cliSummary.totalBerths),
      unit: `Tier 1–4`,
      body: `${cliSummary.availableBerths} available this week · ${cliSummary.meanReliabilityPct}% mean on-time delivery.`,
      targetView: 'builders',
    },
    {
      id: 'pulse-urls',
      kicker: 'Live CLI Sandbox Probes',
      value: String(cliSummary.totalLiveUrls),
      unit: '200 OK',
      body: `Averaging ${cliSummary.avgCommitsPerHour} commits/hr across Cursor and Claude Code sessions.`,
      targetView: 'how',
    },
    {
      id: 'pulse-custody',
      kicker: 'Escrow & Source Custody',
      value: '20/40/40',
      unit: '0 lines here',
      body: `${projects.length} shipped launches audited on GitHub while proprietary source never leaves your repo.`,
      targetView: 'hire',
    },
  ];
}

export function buildOverviewGlancePayload(params: {
  yards: YardWorkspace[];
  builders: BuilderProfile[];
  projects: YardProject[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  graduatedCount?: number;
}): OverviewGlancePayload {
  const {
    yards,
    builders,
    projects,
    customTelemetry,
    graduatedCount = 0,
  } = params;

  const pulseMetrics = buildOverviewPlatformPulse({
    yards,
    builders,
    projects,
    customTelemetry,
  });

  const cliSummary = computeDirectoryCliSummary(builders, customTelemetry);

  const primaryEscrowYard =
    yards.find((y) => Boolean(y.escrow)) ?? yards[0];
  const escrowState = primaryEscrowYard?.escrow;

  const escrowPreview = {
    yardName: primaryEscrowYard?.name ?? 'PropPulse AI',
    totalBudgetUsd: escrowState?.totalBudgetUsd ?? 2400,
    timelineWeeks: escrowState?.timelineWeeks ?? 2,
    sandboxUrl:
      escrowState?.sandboxUrl ?? 'https://proppulse-staging.shipyards.app',
    sandboxHealth: escrowState?.sandboxHealth ?? 'Live 200 OK',
    escrowStatus: escrowState?.escrowStatus ?? 'Escrow Funded · Active',
    phases:
      escrowState?.phases.map((p) => ({
        phase: p.phase,
        title: p.title,
        pct: p.pct,
        amountUsd: p.amountUsd,
        state: p.state,
      })) ?? [
        {
          phase: 1,
          title: 'Concept & Domain Spec Lock',
          pct: 20,
          amountUsd: 480,
          state: 'Released',
        },
        {
          phase: 2,
          title: 'Build Verification (Preview + CI)',
          pct: 40,
          amountUsd: 960,
          state: 'Ready for Sign-off',
        },
        {
          phase: 3,
          title: 'Production Launch (200 OK)',
          pct: 40,
          amountUsd: 960,
          state: 'Held in Escrow',
        },
      ],
  };

  const primaryYard = yards[0];
  const yardPreview = {
    workspace: primaryYard,
    deliverables: (primaryYard?.workflows ?? []).slice(0, 4).map((wf) => {
      const assignedBuilder = builders.find((b) => b.id === wf.assigneePersonId);
      return {
        id: wf.id,
        title: wf.title,
        assigneeName: assignedBuilder?.name ?? wf.assigneePersonId,
        assigneeRole: wf.assigneeRole,
        branchName: wf.branchName,
        status: wf.status,
        ciStatus: wf.ciStatus,
        probeStatus: wf.sandboxProbeStatus ?? 'Live 200 OK',
        recoveryCount: wf.recoveryLog?.length ?? 0,
      };
    }),
  };

  const cliEntries = builders.slice(0, 4).map((builder) => {
    const tel = getBuilderTrustTelemetry(builder.id, customTelemetry);
    return {
      builderId: builder.id,
      berth: builder.berth,
      name: builder.name,
      ide: builder.tools.split('·')[0]?.trim() || 'Cursor + Claude',
      commitsPerHour: tel.cliTracker.commitsPerHour,
      concurrencyLabel: `${tel.cliTracker.activeConcurrency}/${tel.cliTracker.maxSafeConcurrency} live URLs`,
      recoveryCount: tel.identityStamp.troubleshootingTimeline.length,
      primaryMode: tel.cliTracker.errorHandling.primaryMode,
    };
  });

  const verifiedSignalsTotal =
    projects.reduce((sum, p) => sum + p.commits.length, 0) +
    yards.reduce(
      (sum, y) => sum + y.workflows.reduce((acc, w) => acc + w.commits.length, 0),
      0
    );

  const rankedBuilders = builders
    .map((builder) => {
      const tel = getBuilderTrustTelemetry(builder.id, customTelemetry);
      const tier = computeDeveloperTier(tel);
      return {
        builder,
        tierTag: tier.shortTag,
        tierLevel: tier.tier,
        compositeTrustScore: tier.compositeTrustScore,
        ciPassRatePct: tel.rawMetrics.ciPassRatePct,
        completedSandboxes: tel.rawMetrics.completedSandboxes,
        verifiedEmail: tel.identityStamp.verifiedEmail,
      };
    })
    .sort((a, b) => b.compositeTrustScore - a.compositeTrustScore);

  const launchedCount = projects.filter((p) => p.state === 'Launched').length;
  const refittingCount = projects.filter((p) => p.state !== 'Launched').length;

  const fundedYardCount = yards.filter((y) => Boolean(y.escrow)).length;
  const disputeHoldCount = yards.filter(
    (y) => y.escrow?.escrowStatus === 'Dispute Hold · Funds Protected'
  ).length;
  const passingDeliverablesCount = yards.reduce(
    (sum, y) =>
      sum +
      y.workflows.filter(
        (w) => w.status === 'Verified' || w.ciStatus === 'Passed'
      ).length,
    0
  );
  const totalDeliverablesCount = yards.reduce(
    (sum, y) => sum + y.workflows.length,
    0
  );

  const modules: BifurcationModuleSpec[] = [
    {
      id: 'validator-escrow',
      indexNo: '01',
      tabLabel: '01 · Validator & Escrow',
      kicker: 'For Founders · Scope & Financial Gates',
      heading: 'Validate demand first. Lock 20 / 40 / 40 escrow before writing production code.',
      summary:
        'Founders test their idea in a 2-minute Validator, spin up a 5-minute starter sandbox, and promote approved milestones straight into an escrow-backed Yard.',
      publicGlanceItems: [
        'Inspect exact 20% Concept · 40% Build CI · 40% Production Launch payout mechanics',
        'Preview sample domain risk audits, starter sandbox URLs, and hourly/budget bands',
      ],
      gatedPlatformItems: [
        'Run the private 2-min Idea Validator and lock domain invariants with matched builders',
        'Approve milestone tranches, capture founder sign-off quotes, or trigger Amber Dispute Holds',
      ],
      gateLabel: 'Founder session · Escrow ledger',
      entryLabel: 'Enter Founder Validator',
      targetView: 'hire',
      stats: [
        {
          label: 'Escrow Yards',
          value: String(fundedYardCount),
          tone: 'emerald',
        },
        {
          label: 'Payout Split',
          value: '20 / 40 / 40',
          tone: 'neutral',
        },
        {
          label: 'Dispute Holds',
          value: String(disputeHoldCount),
          tone: disputeHoldCount > 0 ? 'amber' : 'neutral',
        },
      ],
    },
    {
      id: 'dry-dock-yard',
      indexNo: '02',
      tabLabel: '02 · Dry-Dock Yard',
      kicker: 'Shared Workspace · Staged Pipeline',
      heading: 'One shared pipeline where project roles, specs, and CI gates stay bound to real deliverables.',
      summary:
        'Each Yard binds temporary project-specific roles (Founder, Architect, Frontend, Backend, Design) directly to staged deliverables with code-review redlines and recovery loops.',
      publicGlanceItems: [
        'Inspect sanitized deliverable statuses, branch assignments, and live 200 OK probe health',
        'Read stage cadence across Backlog → AI Execution → CI & Review → Verification',
      ],
      gatedPlatformItems: [
        'Rebalance active tasks across team concurrency limits and switch Acting-As roles',
        'Post architectural redlines, push CLI events, flag regressions, or verify final sign-offs',
      ],
      gateLabel: 'Workspace member · Role-scoped',
      entryLabel: 'Open Shared Yard',
      targetView: 'yard',
      yardMode: 'workspace',
      stats: [
        {
          label: 'Active Yards',
          value: String(yards.length),
          tone: 'neutral',
        },
        {
          label: 'Passing / Verified',
          value: `${passingDeliverablesCount}/${totalDeliverablesCount}`,
          tone: 'emerald',
        },
        {
          label: 'Live Probe',
          value: escrowPreview.sandboxHealth,
          tone: 'emerald',
        },
      ],
    },
    {
      id: 'cli-telemetry',
      indexNo: '03',
      tabLabel: '03 · CLI Telemetry',
      kicker: 'GitHub Signal · Zero Source Custody',
      heading: 'Read-only GitHub & IDE session proofs—zero proprietary code ever leaves your repo.',
      summary:
        'ShipYards reads signed commit SHAs, active IDE sessions (Cursor, Claude Code), sandbox concurrency slots, and root-cause bisect recovery logs without indexing source files.',
      publicGlanceItems: [
        'Inspect anonymized IDE concurrency slots, commits/hr cadence, and test recovery ratios',
        'Verify the zero-source read-only CLI handshake before granting repository access',
      ],
      gatedPlatformItems: [
        'Connect your GitHub handle via read-only OAuth to assemble and claim a live Berth',
        'Stream real-time CLI check runs, regression recovery logs, and 200 OK deployment probes',
      ],
      gateLabel: 'GitHub OAuth · Read-only token',
      entryLabel: 'Open CLI Verification',
      targetView: 'how',
      stats: [
        {
          label: 'Source Stored',
          value: '0 lines',
          tone: 'emerald',
        },
        {
          label: 'Mean Velocity',
          value: `${cliSummary.avgCommitsPerHour} / hr`,
          tone: 'neutral',
        },
        {
          label: 'Verified Signals',
          value: String(verifiedSignalsTotal),
          tone: 'emerald',
        },
      ],
    },
    {
      id: 'berth-hierarchy',
      indexNo: '04',
      tabLabel: '04 · Tier 1–4 Berths',
      kicker: 'Builder Directory · Objective Trust',
      heading: 'Objective Tier 1–4 Berths scored from Domain depth, Direction contracts, and CI truth.',
      summary:
        'Builders are ranked transparently by verified sandbox delivery, DNS/MX domain mail verification, founder ratings, and recovery resilience—never self-claimed résumés.',
      publicGlanceItems: [
        'Browse Tier 1–4 Trust scores, Domain/Direction/Verification breakdowns, and rates',
        'Open read-only Berth Inspection dossiers showing verified email & recovery timelines',
      ],
      gatedPlatformItems: [
        'Filter live availability against concurrency capacity and shortlist engineers into a Yard',
        'Request direct scoped sandbox starts with escrow terms pre-attached',
      ],
      gateLabel: 'Directory ledger · Direct hire',
      entryLabel: 'Browse Builder Berths',
      targetView: 'builders',
      stats: [
        {
          label: 'Verified Berths',
          value: String(cliSummary.totalBerths),
          tone: 'neutral',
        },
        {
          label: 'Available Now',
          value: String(cliSummary.availableBerths),
          tone: 'emerald',
        },
        {
          label: 'On-Time Rate',
          value: `${cliSummary.meanReliabilityPct}%`,
          tone: 'emerald',
        },
      ],
    },
    {
      id: 'shipped-showcase',
      indexNo: '05',
      tabLabel: '05 · Shipped Showcase',
      kicker: 'Production Archive · Graduated Builds',
      heading: 'Every launch clearing Gate 3 graduates into permanent, auditable production proof.',
      summary:
        'When a Yard clears production 200 OK deployment and founder sign-off, the shipped release and verified commit trail graduate straight into Shipped Showcase.',
      publicGlanceItems: [
        'Inspect launched fintech, clinic, logistics, and AI products alongside immutable SHAs',
        'Read founder outcomes and architectural staging notes before engaging a builder',
      ],
      gatedPlatformItems: [
        'Promote completed Gate 3 deliverables with founder satisfaction ratings into the archive',
        'Clone any shipped architecture constraint directly into a new Founder brief',
      ],
      gateLabel: 'Gate 3 cleared · Archived',
      entryLabel: 'Open Shipped Showcase',
      targetView: 'yard',
      yardMode: 'showcase',
      stats: [
        {
          label: 'Shipped Launches',
          value: String(launchedCount),
          tone: 'emerald',
        },
        {
          label: 'Active Refits',
          value: String(refittingCount),
          tone: refittingCount > 0 ? 'amber' : 'neutral',
        },
        {
          label: 'Yard Graduated',
          value: String(graduatedCount),
          tone: 'neutral',
        },
      ],
    },
  ];

  return {
    pulseMetrics,
    modules,
    escrowPreview,
    yardPreview,
    cliPreview: {
      avgCommitsPerHour: cliSummary.avgCommitsPerHour,
      totalLiveUrls: cliSummary.totalLiveUrls,
      verifiedSignalsTotal,
      entries: cliEntries,
    },
    berthHierarchyPreview: {
      tierCounts: cliSummary.tierCounts,
      topBuilders: rankedBuilders.slice(0, 4),
    },
    showcasePreview: {
      launchedCount,
      refittingCount,
      graduatedCount,
      featuredProjects: projects.slice(0, 4),
    },
  };
}
