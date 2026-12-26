export type DeveloperTierNumber = 1 | 2 | 3 | 4;

export interface TroubleshootingEvent {
  id: string;
  when: string;
  symptom: string;
  rootCause: string;
  resolution: string;
  fixSha: string;
  recoveryMinutes: number;
}

export interface BuilderTrustTelemetry {
  builderId: string;
  rawMetrics: {
    completedSandboxes: number;
    ciPassRatePct: number;
    codeReviewsAccepted: number;
    uptimePct: number;
  };
  scalabilityTrust: {
    maxConcurrentFeatures: number;
    verifiedLocK: number;
    label: string;
  };
  reliabilityPct: number;
  customerSatisfaction: {
    rating: number;
    reviewCount: number;
    latestQuote: string;
    latestFounder: string;
  };
  cliTracker: {
    activeConcurrency: number;
    maxSafeConcurrency: number;
    liveSandboxUrls: string[];
    commitsPerHour: number;
    focusedHours7d: number;
    aiIntegrationDepth: {
      primaryTools: string;
      promptsPerDeliverable: number;
      specRefinedPct: number;
    };
    errorHandling: {
      primaryMode: 'Root-cause bisect' | 'Schema-first isolate' | 'Fixture replay';
      bisectPct: number;
      quickRestartPct: number;
      avgRecoveryMinutes: number;
    };
  };
  identityStamp: {
    verifiedEmail: string;
    domainAuthority: string;
    aiAssistedBadge: string;
    troubleshootingTimeline: TroubleshootingEvent[];
  };
}

export interface SandboxTemplate {
  id: string;
  name: string;
  domainKey: string;
  concreteDomain: string;
  estimatedBudgetUsd: number;
  timelineWeeks: number;
  sandboxEtaMinutes: number;
  defaultScopeSummary: string;
  failureModes: [string, string];
  suggestedBuilderId: string;
  stackLabel: string;
  starterPreviewSlug: string;
}

export const SANDBOX_TEMPLATES: SandboxTemplate[] = [
  {
    id: 'tpl-rentroll',
    name: 'Rent-Roll Cap Validator',
    domainKey: 'Real Estate',
    concreteDomain: 'Real Estate · Rent-roll cap calculator',
    estimatedBudgetUsd: 650,
    timelineWeeks: 2,
    sandboxEtaMinutes: 5,
    defaultScopeSummary:
      'Extract CPI-indexed rent escalation clauses, compute exact cap-rate NOI schedules, and export investor tearsheets without floating-point drift.',
    failureModes: [
      'Preserve exact basis-point cap math across overlapping lease schedules',
      'Cite source page anchors for every missing CAM cap or escalation trap',
    ],
    suggestedBuilderId: 'aarav-mehta',
    stackLabel: 'Next.js · TypeScript · Postgres',
    starterPreviewSlug: 'sbx-rentroll-014.shipyards.run',
  },
  {
    id: 'tpl-fintech',
    name: 'Idempotent Ledger Starter',
    domainKey: 'Fintech',
    concreteDomain: 'Fintech · Bank CSV reconciliation engine',
    estimatedBudgetUsd: 720,
    timelineWeeks: 2,
    sandboxEtaMinutes: 4,
    defaultScopeSummary:
      'Ingest overlapping monthly bank CSVs, deduplicate via deterministic SHA-256 row fingerprints, and reconcile double-entry balances cleanly.',
    failureModes: [
      'Zero duplicate entries when overlapping statement date ranges are uploaded',
      'Strict balanced debit/credit invariant verified on every rounding leg',
    ],
    suggestedBuilderId: 'aarav-mehta',
    stackLabel: 'Next.js · Postgres · Ledger Suite',
    starterPreviewSlug: 'sbx-ledger-014.shipyards.run',
  },
  {
    id: 'tpl-clinic',
    name: 'Clinic Queue & SMS Triage',
    domainKey: 'Healthcare',
    concreteDomain: 'Healthcare · Clinic walk-in triage queue',
    estimatedBudgetUsd: 580,
    timelineWeeks: 2,
    sandboxEtaMinutes: 5,
    defaultScopeSummary:
      'Live reception queue with walk-in triage, doctor delay slot-shifting, and automatic SMS fallback whenever WhatsApp delivery times out.',
    failureModes: [
      'Automatically cascade afternoon slots when a doctor runs 20+ mins late',
      'Trigger instant SMS fallback if WhatsApp webhook acknowledgment misses SLA',
    ],
    suggestedBuilderId: 'sara-iqbal',
    stackLabel: 'React · Supabase · Queue State Machine',
    starterPreviewSlug: 'sbx-clinic-021.shipyards.run',
  },
  {
    id: 'tpl-commerce',
    name: 'Offline Retail Stocktake',
    domainKey: 'Commerce',
    concreteDomain: 'Commerce · Offline shelf inventory & reorder',
    estimatedBudgetUsd: 600,
    timelineWeeks: 2,
    sandboxEtaMinutes: 5,
    defaultScopeSummary:
      'Mobile-first stocktake app with IndexedDB offline queue, photo shelf tallying, and instant wholesaler reorder summaries.',
    failureModes: [
      'Never drop a stocktake count when cellular connectivity drops mid-aisle',
      'Group reorder quantities cleanly by distributor cutoff schedule',
    ],
    suggestedBuilderId: 'priya-nair',
    stackLabel: 'PWA · React · SQLite',
    starterPreviewSlug: 'sbx-shelf-017.shipyards.run',
  },
  {
    id: 'tpl-saas',
    name: 'Tenant-Scoped SaaS Kit',
    domainKey: 'Logistics',
    concreteDomain: 'SaaS · Tenant-isolated operations portal',
    estimatedBudgetUsd: 840,
    timelineWeeks: 3,
    sandboxEtaMinutes: 6,
    defaultScopeSummary:
      'Multi-tenant dispatch and operations SaaS starter with row-level workspace isolation, keyboard triage, and CI-verified API boundaries.',
    failureModes: [
      'Enforce strict row-level tenant isolation across every API query and export',
      'Block overlapping shift or route assignments before persistence commits',
    ],
    suggestedBuilderId: 'diego-ramos',
    stackLabel: 'TypeScript · React · Multi-Tenant API',
    starterPreviewSlug: 'sbx-tenant-008.shipyards.run',
  },
];

export const BUILDER_TRUST_TELEMETRY: Record<string, BuilderTrustTelemetry> = {
  'aarav-mehta': {
    builderId: 'aarav-mehta',
    rawMetrics: {
      completedSandboxes: 14,
      ciPassRatePct: 98,
      codeReviewsAccepted: 39,
      uptimePct: 99.94,
    },
    scalabilityTrust: {
      maxConcurrentFeatures: 3,
      verifiedLocK: 28,
      label: 'Handles up to 3 parallel features · multi-ledger scale',
    },
    reliabilityPct: 96,
    customerSatisfaction: {
      rating: 4.9,
      reviewCount: 11,
      latestQuote:
        'Deployed our lease-escalation sandbox in 4m 20s and caught a rounding bug on day one.',
      latestFounder: 'Maya C. · PropPulse AI',
    },
    cliTracker: {
      activeConcurrency: 2,
      maxSafeConcurrency: 3,
      liveSandboxUrls: [
        'sbx-rentroll-014.shipyards.run',
        'sbx-ledger-014.shipyards.run',
      ],
      commitsPerHour: 3.4,
      focusedHours7d: 18.5,
      aiIntegrationDepth: {
        primaryTools: 'Claude Code + Cursor',
        promptsPerDeliverable: 16,
        specRefinedPct: 94,
      },
      errorHandling: {
        primaryMode: 'Root-cause bisect',
        bisectPct: 86,
        quickRestartPct: 14,
        avgRecoveryMinutes: 9,
      },
    },
    identityStamp: {
      verifiedEmail: 'aarav@ledgercraft.dev',
      domainAuthority: 'DNS/MX verified · ledgercraft.dev',
      aiAssistedBadge: 'Scope refined with AI review · Schema-first',
      troubleshootingTimeline: [
        {
          id: 'tr-am-1',
          when: '16h ago',
          symptom: 'CI failed on split-month CPI cap interpolation fixture #09',
          rootCause: 'Floating-point basis-point drift on 29-day February prorations',
          resolution: 'Switched proration accumulator to integer cents & added regression test',
          fixSha: 'a41e89b',
          recoveryMinutes: 8,
        },
        {
          id: 'tr-am-2',
          when: '4d ago',
          symptom: 'Duplicate CSV ledger entry when re-importing overlapping bank window',
          rootCause: 'Timestamp string varied across bank timezone offsets',
          resolution: 'Normalized UTC ISO day + amount SHA-256 idempotency fingerprint',
          fixSha: '3b80f7d',
          recoveryMinutes: 11,
        },
      ],
    },
  },
  'sara-iqbal': {
    builderId: 'sara-iqbal',
    rawMetrics: {
      completedSandboxes: 12,
      ciPassRatePct: 97,
      codeReviewsAccepted: 34,
      uptimePct: 99.91,
    },
    scalabilityTrust: {
      maxConcurrentFeatures: 3,
      verifiedLocK: 22,
      label: 'Handles up to 3 parallel features · real-time queue workflows',
    },
    reliabilityPct: 95,
    customerSatisfaction: {
      rating: 4.9,
      reviewCount: 10,
      latestQuote:
        'Turned a messy front-desk scheduling idea into a working clinic queue demo before our call.',
      latestFounder: 'Dr. Kavita R. · MedLoop Clinics',
    },
    cliTracker: {
      activeConcurrency: 2,
      maxSafeConcurrency: 3,
      liveSandboxUrls: [
        'sbx-clinic-021.shipyards.run',
        'sbx-capgrid-021.shipyards.run',
      ],
      commitsPerHour: 3.1,
      focusedHours7d: 16.0,
      aiIntegrationDepth: {
        primaryTools: 'Claude + Cursor',
        promptsPerDeliverable: 19,
        specRefinedPct: 91,
      },
      errorHandling: {
        primaryMode: 'Schema-first isolate',
        bisectPct: 82,
        quickRestartPct: 18,
        avgRecoveryMinutes: 11,
      },
    },
    identityStamp: {
      verifiedEmail: 'sara@careflow.in',
      domainAuthority: 'DNS/MX verified · careflow.in',
      aiAssistedBadge: 'Scope refined with AI review · State-machine specs',
      troubleshootingTimeline: [
        {
          id: 'tr-si-1',
          when: '1d ago',
          symptom: 'WhatsApp webhook timeout stalled afternoon queue cascade',
          rootCause: 'Synchronous notification call blocked slot recomputation loop',
          resolution: 'Decoupled queue shift state update and added async SMS fallback worker',
          fixSha: 'a2c901b',
          recoveryMinutes: 10,
        },
      ],
    },
  },
  'diego-ramos': {
    builderId: 'diego-ramos',
    rawMetrics: {
      completedSandboxes: 16,
      ciPassRatePct: 96,
      codeReviewsAccepted: 44,
      uptimePct: 99.89,
    },
    scalabilityTrust: {
      maxConcurrentFeatures: 4,
      verifiedLocK: 35,
      label: 'Handles up to 4 parallel features · distributed dispatch',
    },
    reliabilityPct: 94,
    customerSatisfaction: {
      rating: 4.8,
      reviewCount: 13,
      latestQuote:
        'Locked our multi-tenant isolation contract before writing UI—zero security rework.',
      latestFounder: 'Henrik L. · NordFreight',
    },
    cliTracker: {
      activeConcurrency: 3,
      maxSafeConcurrency: 4,
      liveSandboxUrls: [
        'sbx-tenant-008.shipyards.run',
        'sbx-fleet-008.shipyards.run',
        'sbx-promptdeck-008.shipyards.run',
      ],
      commitsPerHour: 2.9,
      focusedHours7d: 21.0,
      aiIntegrationDepth: {
        primaryTools: 'Copilot + Cursor',
        promptsPerDeliverable: 14,
        specRefinedPct: 96,
      },
      errorHandling: {
        primaryMode: 'Root-cause bisect',
        bisectPct: 89,
        quickRestartPct: 11,
        avgRecoveryMinutes: 12,
      },
    },
    identityStamp: {
      verifiedEmail: 'diego@ramos-arch.mx',
      domainAuthority: 'DNS/MX verified · ramos-arch.mx',
      aiAssistedBadge: 'Scope refined with AI review · Architectural invariants',
      troubleshootingTimeline: [
        {
          id: 'tr-dr-1',
          when: '2d ago',
          symptom: 'Cross-tenant export query leaked nullable broker note column',
          rootCause: 'Shared projection DTO lacked explicit tenant field allowlist',
          resolution: 'Added typed DTO serializer and cross-firm integration assertion',
          fixSha: 'f018b4a',
          recoveryMinutes: 12,
        },
      ],
    },
  },
  'priya-nair': {
    builderId: 'priya-nair',
    rawMetrics: {
      completedSandboxes: 9,
      ciPassRatePct: 95,
      codeReviewsAccepted: 27,
      uptimePct: 99.85,
    },
    scalabilityTrust: {
      maxConcurrentFeatures: 2,
      verifiedLocK: 16,
      label: 'Handles up to 2 parallel features · offline-first PWAs',
    },
    reliabilityPct: 93,
    customerSatisfaction: {
      rating: 4.8,
      reviewCount: 8,
      latestQuote:
        'Tested her shelf-stock sandbox on a throttled 3G phone and offline queue synced seamlessly.',
      latestFounder: 'Arjun P. · KiranaOps',
    },
    cliTracker: {
      activeConcurrency: 1,
      maxSafeConcurrency: 2,
      liveSandboxUrls: ['sbx-shelf-017.shipyards.run'],
      commitsPerHour: 2.7,
      focusedHours7d: 14.0,
      aiIntegrationDepth: {
        primaryTools: 'v0 + Cursor',
        promptsPerDeliverable: 21,
        specRefinedPct: 88,
      },
      errorHandling: {
        primaryMode: 'Fixture replay',
        bisectPct: 78,
        quickRestartPct: 22,
        avgRecoveryMinutes: 13,
      },
    },
    identityStamp: {
      verifiedEmail: 'priya@shelfware.in',
      domainAuthority: 'DNS/MX verified · shelfware.in',
      aiAssistedBadge: 'Scope refined with AI review · Offline test matrix',
      troubleshootingTimeline: [
        {
          id: 'tr-pn-1',
          when: '3d ago',
          symptom: 'IndexedDB sync collision on rapid double-tap shelf count',
          rootCause: 'Missing client-generated monotonic sequence key in offline queue',
          resolution: 'Added monotonic write sequence & compressed batch retry payload',
          fixSha: '4a90e31',
          recoveryMinutes: 13,
        },
      ],
    },
  },
  'jonas-weber': {
    builderId: 'jonas-weber',
    rawMetrics: {
      completedSandboxes: 11,
      ciPassRatePct: 99,
      codeReviewsAccepted: 31,
      uptimePct: 99.96,
    },
    scalabilityTrust: {
      maxConcurrentFeatures: 3,
      verifiedLocK: 24,
      label: 'Handles up to 3 parallel features · document pipelines',
    },
    reliabilityPct: 97,
    customerSatisfaction: {
      rating: 5.0,
      reviewCount: 9,
      latestQuote:
        'Every flagged vendor contract clause linked cleanly to the exact PDF coordinate.',
      latestFounder: 'Elena V. · CounselDock',
    },
    cliTracker: {
      activeConcurrency: 2,
      maxSafeConcurrency: 3,
      liveSandboxUrls: [
        'sbx-papertrail-004.shipyards.run',
        'sbx-triage-004.shipyards.run',
      ],
      commitsPerHour: 2.5,
      focusedHours7d: 17.5,
      aiIntegrationDepth: {
        primaryTools: 'Claude + Python',
        promptsPerDeliverable: 13,
        specRefinedPct: 97,
      },
      errorHandling: {
        primaryMode: 'Fixture replay',
        bisectPct: 91,
        quickRestartPct: 9,
        avgRecoveryMinutes: 7,
      },
    },
    identityStamp: {
      verifiedEmail: 'jonas@clauseverify.de',
      domainAuthority: 'DNS/MX verified · clauseverify.de',
      aiAssistedBadge: 'Scope refined with AI review · Verbatim citation guard',
      troubleshootingTimeline: [
        {
          id: 'tr-jw-1',
          when: '1d ago',
          symptom: 'Two-column MSA PDF caused clause bounding box to cross gutter',
          rootCause: 'Page-wide Y-sort merged left and right column spans prematurely',
          resolution: 'Partitioned spans by column X-gutter before clause extraction',
          fixSha: 'f2108c9',
          recoveryMinutes: 7,
        },
      ],
    },
  },
  'maya-chen': {
    builderId: 'maya-chen',
    rawMetrics: {
      completedSandboxes: 7,
      ciPassRatePct: 94,
      codeReviewsAccepted: 22,
      uptimePct: 99.82,
    },
    scalabilityTrust: {
      maxConcurrentFeatures: 2,
      verifiedLocK: 15,
      label: 'Handles up to 2 parallel features · cohort SaaS & review UX',
    },
    reliabilityPct: 93,
    customerSatisfaction: {
      rating: 4.8,
      reviewCount: 6,
      latestQuote:
        'Delivered the keyboard-first review drawer cleanly and documented every acceptance gate.',
      latestFounder: 'Marcus T. · CohortLab',
    },
    cliTracker: {
      activeConcurrency: 1,
      maxSafeConcurrency: 2,
      liveSandboxUrls: ['sbx-learnloop-011.shipyards.run'],
      commitsPerHour: 2.6,
      focusedHours7d: 12.5,
      aiIntegrationDepth: {
        primaryTools: 'Cursor + Next.js',
        promptsPerDeliverable: 18,
        specRefinedPct: 90,
      },
      errorHandling: {
        primaryMode: 'Schema-first isolate',
        bisectPct: 80,
        quickRestartPct: 20,
        avgRecoveryMinutes: 14,
      },
    },
    identityStamp: {
      verifiedEmail: 'maya@cohortbuild.tw',
      domainAuthority: 'DNS/MX verified · cohortbuild.tw',
      aiAssistedBadge: 'Scope refined with AI review · Test-first scheduling',
      troubleshootingTimeline: [
        {
          id: 'tr-mc-1',
          when: '2d ago',
          symptom: 'Daily review queue spiked past cap before midterm week',
          rootCause: 'Interval multiplier ignored hard exam cutoff date constraint',
          resolution: 'Clamped spaced-repetition horizon to exam window & verified 15 fixtures',
          fixSha: 'c8812d3',
          recoveryMinutes: 14,
        },
      ],
    },
  },
};
