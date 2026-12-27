import type { YardRole } from '../utils/yardPipelineLogic';

export interface PersonEntity {
  id: string;
  name: string;
  initials: string;
  handle: string;
  location: string;
  primaryStack: string;
  defaultTools: string;
  baseScores: {
    domain: number;
    direction: number;
    verification: number;
  };
}

export interface YardMember {
  personId: string;
  role: YardRole;
  joinedAt: string;
}

export interface WorkflowStage {
  id: string;
  label: string;
  completed: boolean;
  aiAssisted?: boolean;
  aiNote?: string;
}

export interface WorkflowCommit {
  sha: string;
  message: string;
  authorName: string;
  timeAgo: string;
  check: 'Tests passed' | 'Build verified';
}

export type WorkflowStatus =
  | 'Scoped'
  | 'Executing'
  | 'Checks Passing'
  | 'Verified';

export type CiCheckStatus = 'Pending' | 'Running' | 'Passed';

export type DeliverableReviewVerdict =
  | 'approved'
  | 'changes-requested'
  | 'comment';

export interface DeliverableReviewNote {
  id: string;
  authorName: string;
  role: YardRole | 'Founder';
  verdict: DeliverableReviewVerdict;
  note: string;
  timestamp: string;
}

export interface WorkflowRecoveryEntry {
  id: string;
  timestamp: string;
  trigger: string;
  diagnosis: string;
  resolution: string;
  resolvedByName: string;
  ciRestored: boolean;
}

export interface FounderSatisfactionReview {
  rating: 1 | 2 | 3 | 4 | 5;
  quote: string;
  reviewerName: string;
  recordedAt: string;
}

export interface WorkflowDeliverable {
  id: string;
  title: string;
  domainConstraint: string;
  architecturalContract: string;
  definitionOfDone: string;
  assigneePersonId: string;
  assigneeRole: YardRole;
  branchName: string;
  aiTool: string;
  stages: WorkflowStage[];
  commits: WorkflowCommit[];
  ciStatus: CiCheckStatus;
  status: WorkflowStatus;
  previewUrl: string;
  sandboxProbeStatus?: 'Live 200 OK' | 'Building' | 'Degraded';
  verifiedByName?: string;
  verifiedAt?: string;
  reviewNotes?: DeliverableReviewNote[];
  recoveryLog?: WorkflowRecoveryEntry[];
  founderReview?: FounderSatisfactionReview;
}

export type MilestoneStatus = 'Completed' | 'In Progress' | 'Upcoming';

export interface YardMilestone {
  id: string;
  title: string;
  targetWindow: string;
  status: MilestoneStatus;
  ownerRole: YardRole;
  linkedWorkflowIds: string[];
  summary: string;
}

export interface YardEscrowPhase {
  phase: 1 | 2 | 3;
  title: string;
  deliverableProof: string;
  pct: number;
  amountUsd: number;
  state:
    | 'Held in Escrow'
    | 'Ready for Sign-off'
    | 'Released'
    | 'Frozen · Dispute Hold';
}

export interface YardEscrowState {
  founderEmail: string;
  totalBudgetUsd: number;
  timelineWeeks: number;
  escrowStatus:
    | 'Escrow Funded · Active'
    | 'Dispute Hold · Funds Protected'
    | 'All 3 Phases Released';
  disputeReason: string | null;
  sandboxUrl: string;
  sandboxHealth: 'Provisioning' | 'Demo Screenshot Ready' | 'Live 200 OK';
  screenshotCaptured: boolean;
  templateName?: string;
  phases: YardEscrowPhase[];
}

export interface YardActivityEvent {
  id: string;
  timestamp: string;
  actorName: string;
  kind:
    | 'yard'
    | 'member'
    | 'workflow'
    | 'commit'
    | 'ci'
    | 'verified'
    | 'recovery'
    | 'review'
    | 'escrow'
    | 'dispute';
  summary: string;
}

export interface YardWorkspace {
  id: string;
  name: string;
  domain: string;
  tagline: string;
  repoPath: string;
  createdByPersonId: string;
  createdAt: string;
  sourceDealId?: string;
  members: YardMember[];
  workflows: WorkflowDeliverable[];
  milestones?: YardMilestone[];
  escrow?: YardEscrowState;
  activityLog: YardActivityEvent[];
}

export const YARD_ROLES: Array<{ role: YardRole; contribution: string }> = [
  {
    role: 'Founder / Product owner',
    contribution: 'Defines the product scope, domain constraints, and sign-off',
  },
  {
    role: 'Software architect',
    contribution: 'Designs technical boundaries, schemas, and staged contracts',
  },
  {
    role: 'Frontend developer',
    contribution: 'Builds the user interface and client-side workflows',
  },
  {
    role: 'Backend developer',
    contribution: 'Builds APIs, persistence logic, and automated checks',
  },
  {
    role: 'Designer',
    contribution: 'Develops visual hierarchy, tokens, and interaction states',
  },
];

export const PEOPLE_DIRECTORY: PersonEntity[] = [
  {
    id: 'maya-chen',
    name: 'Maya Chen',
    initials: 'MC',
    handle: 'mayachen',
    location: 'Taipei, TW',
    primaryStack: 'Next.js · TypeScript · Postgres',
    defaultTools: 'Cursor + Claude',
    baseScores: { domain: 89, direction: 92, verification: 90 },
  },
  {
    id: 'aarav-mehta',
    name: 'Aarav Mehta',
    initials: 'AM',
    handle: 'aaravm',
    location: 'Pune, IN',
    primaryStack: 'TypeScript · Node · Postgres',
    defaultTools: 'Claude Code + Cursor',
    baseScores: { domain: 92, direction: 88, verification: 95 },
  },
  {
    id: 'sara-iqbal',
    name: 'Sara Iqbal',
    initials: 'SI',
    handle: 'saraiqbal',
    location: 'Bengaluru, IN',
    primaryStack: 'React · Supabase · Tailwind',
    defaultTools: 'Claude + Cursor',
    baseScores: { domain: 95, direction: 90, verification: 91 },
  },
  {
    id: 'diego-ramos',
    name: 'Diego Ramos',
    initials: 'DR',
    handle: 'diegoramos',
    location: 'Monterrey, MX',
    primaryStack: 'TypeScript · Python · Maps API',
    defaultTools: 'Copilot + Cursor',
    baseScores: { domain: 84, direction: 94, verification: 89 },
  },
  {
    id: 'priya-nair',
    name: 'Priya Nair',
    initials: 'PN',
    handle: 'priyanair',
    location: 'Kochi, IN',
    primaryStack: 'PWA · React · SQLite',
    defaultTools: 'v0 + Cursor',
    baseScores: { domain: 91, direction: 87, verification: 93 },
  },
  {
    id: 'jonas-weber',
    name: 'Jonas Weber',
    initials: 'JW',
    handle: 'jonasweber',
    location: 'Hamburg, DE',
    primaryStack: 'Python · Next.js · Docling',
    defaultTools: 'Claude + Python',
    baseScores: { domain: 93, direction: 85, verification: 96 },
  },
];

export const INITIAL_YARDS: YardWorkspace[] = [
  {
    id: 'proppulse-ai',
    name: 'PropPulse AI',
    domain: 'Real Estate',
    tagline:
      'AI-powered commercial property underwriting and lease clause intelligence for boutique brokers.',
    repoPath: 'github.com/proppulse-yard/proppulse-ai',
    createdByPersonId: 'maya-chen',
    createdAt: '4d ago',
    members: [
      { personId: 'maya-chen', role: 'Founder / Product owner', joinedAt: '4d ago' },
      { personId: 'diego-ramos', role: 'Software architect', joinedAt: '4d ago' },
      { personId: 'sara-iqbal', role: 'Frontend developer', joinedAt: '3d ago' },
      { personId: 'aarav-mehta', role: 'Backend developer', joinedAt: '3d ago' },
      { personId: 'priya-nair', role: 'Designer', joinedAt: '3d ago' },
    ],
    workflows: [
      {
        id: 'wf-prop-1',
        title: 'Lease escalation schedule extractor',
        domainConstraint:
          'Must handle CPI-indexed annual rent bumps and flag missing cap clauses without hallucinating lease dates.',
        architecturalContract:
          'Pure PDF span parser outputs deterministic line anchors before LLM summary classification.',
        definitionOfDone:
          'All 14 commercial lease regression fixtures pass CI and render clickable page citations in preview.',
        assigneePersonId: 'aarav-mehta',
        assigneeRole: 'Backend developer',
        branchName: 'feat/lease-escalation-parser',
        aiTool: 'Claude Code + Cursor',
        stages: [
          { id: 's1', label: '01. Define escalation schema & invariants', completed: true, aiAssisted: false },
          { id: 's2', label: '02. Implement deterministic span parser + unit tests', completed: true, aiAssisted: true, aiNote: 'Claude Code parser & test generation' },
          { id: 's3', label: '03. Wire REST endpoint & CI benchmark fixture', completed: true, aiAssisted: true, aiNote: 'Cursor fixture synthesis' },
        ],
        commits: [
          {
            sha: 'a41e89b',
            message: 'Add deterministic CPI-cap invariant assertions',
            authorName: 'Aarav Mehta',
            timeAgo: '1d ago',
            check: 'Tests passed',
          },
          {
            sha: '3d90c12',
            message: 'Expose citation bounding-box payload to /api/leases',
            authorName: 'Aarav Mehta',
            timeAgo: '16h ago',
            check: 'Build verified',
          },
        ],
        ciStatus: 'Passed',
        status: 'Checks Passing',
        previewUrl: 'preview.proppulse.yard/lease-parser',
        sandboxProbeStatus: 'Live 200 OK',
        reviewNotes: [
          {
            id: 'rev-prop-1',
            authorName: 'Diego Ramos',
            role: 'Software architect',
            verdict: 'approved',
            note: 'Deterministic span anchors verified against zero-cap commercial addendum fixtures.',
            timestamp: '14h ago',
          },
        ],
        recoveryLog: [
          {
            id: 'rec-prop-1',
            timestamp: '1d ago',
            trigger: 'Multi-year CPI compounding test failed on leap-year anniversary boundary',
            diagnosis: 'PdfSpanParser truncated trailing footnote multiplier on page 14 table continuation.',
            resolution: 'Pinned span bounds to table row Y-deltas before LLM classification; regression suite 14/14 green.',
            resolvedByName: 'Aarav Mehta',
            ciRestored: true,
          },
        ],
      },
      {
        id: 'wf-prop-2',
        title: 'Interactive property cap-rate comparison grid',
        domainConstraint:
          'Side-by-side underwriting comparison must preserve exact basis-point math across 5 properties.',
        architecturalContract:
          'Pure cap-rate & NOI math isolated in src/lib/underwriting.ts; React table binds zero inline calculations.',
        definitionOfDone:
          'Tabular numeric alignment verified across desktop/mobile and unit tests pass for zero-vacancy edge cases.',
        assigneePersonId: 'sara-iqbal',
        assigneeRole: 'Frontend developer',
        branchName: 'feat/cap-rate-grid',
        aiTool: 'Claude + Cursor',
        stages: [
          { id: 's1', label: '01. Isolate NOI & cap-rate calculation helpers', completed: true, aiAssisted: true, aiNote: 'Claude boundary math helper' },
          { id: 's2', label: '02. Build accessible tabular grid with sorting', completed: true, aiAssisted: true, aiNote: 'Cursor interactive grid scaffolding' },
          { id: 's3', label: '03. Verify responsive overflow & keyboard nav', completed: false, aiAssisted: false },
        ],
        commits: [
          {
            sha: '7c22a19',
            message: 'Extract cap-rate math and add 12 boundary unit tests',
            authorName: 'Sara Iqbal',
            timeAgo: '9h ago',
            check: 'Tests passed',
          },
        ],
        ciStatus: 'Pending',
        status: 'Executing',
        previewUrl: 'preview.proppulse.yard/cap-grid',
      },
      {
        id: 'wf-prop-3',
        title: 'Domain architecture & multi-tenant tenant ledger spec',
        domainConstraint:
          'Isolate broker firm workspaces cleanly so proprietary rent rolls never cross tenant boundaries.',
        architecturalContract:
          'Row-level tenant scoping contract + zero-source GitHub signal webhook schema.',
        definitionOfDone:
          'Schema migration validated and architecture checklist approved by founder.',
        assigneePersonId: 'diego-ramos',
        assigneeRole: 'Software architect',
        branchName: 'arch/tenant-boundary-spec',
        aiTool: 'Copilot + Cursor',
        stages: [
          { id: 's1', label: '01. Draft entity relationship & tenant boundary rules', completed: true, aiAssisted: false },
          { id: 's2', label: '02. Verify row-isolation integration test harness', completed: true, aiAssisted: true, aiNote: 'Copilot isolation test matrix' },
          { id: 's3', label: '03. Document API contract for frontend/backend roles', completed: true, aiAssisted: false },
        ],
        commits: [
          {
            sha: 'f018b4a',
            message: 'Lock tenant boundary schema and cross-firm isolation tests',
            authorName: 'Diego Ramos',
            timeAgo: '2d ago',
            check: 'Tests passed',
          },
        ],
        ciStatus: 'Passed',
        status: 'Verified',
        previewUrl: 'preview.proppulse.yard/arch-spec',
        verifiedByName: 'Maya Chen',
        verifiedAt: '2d ago',
      },
      {
        id: 'wf-prop-4',
        title: 'Broker deal-room PDF tearsheet export',
        domainConstraint:
          'Exported investor tearsheets must preserve exact NOI schedules and omit internal broker margin notes.',
        architecturalContract:
          'Shared print stylesheet + sanitized server DTO excluding private notes.',
        definitionOfDone:
          'PDF snapshot diff passes on 6 property templates with clean page breaks.',
        assigneePersonId: 'priya-nair',
        assigneeRole: 'Designer',
        branchName: 'feat/tearsheet-export',
        aiTool: 'v0 + Cursor',
        stages: [
          { id: 's1', label: '01. Lock print grid & redaction fields', completed: false, aiAssisted: false },
          { id: 's2', label: '02. Generate print-safe React tearsheet layout', completed: false, aiAssisted: true, aiNote: 'v0 layout draft + Tailwind print tokens' },
          { id: 's3', label: '03. Synthesize 6 snapshot regression tests', completed: false, aiAssisted: true, aiNote: 'Cursor Playwright snapshot specs' },
        ],
        commits: [],
        ciStatus: 'Pending',
        status: 'Scoped',
        previewUrl: 'preview.proppulse.yard/tearsheet-export',
      },
    ],
    activityLog: [
      {
        id: 'act-1',
        timestamp: '4d ago',
        actorName: 'Maya Chen',
        kind: 'yard',
        summary: 'Created Yard PropPulse AI (Real Estate) as Founder / Product owner',
      },
      {
        id: 'act-2',
        timestamp: '3d ago',
        actorName: 'Maya Chen',
        kind: 'member',
        summary: 'Invited Diego Ramos (Software architect), Sara Iqbal (Frontend developer), Aarav Mehta (Backend developer), Priya Nair (Designer)',
      },
      {
        id: 'act-3',
        timestamp: '2d ago',
        actorName: 'Maya Chen',
        kind: 'verified',
        summary: 'Verified and shipped "Domain architecture & multi-tenant tenant ledger spec" by Diego Ramos',
      },
      {
        id: 'act-4',
        timestamp: '16h ago',
        actorName: 'Aarav Mehta',
        kind: 'ci',
        summary: 'CI checks passed on feat/lease-escalation-parser — awaiting owner sign-off',
      },
    ],
    milestones: [
      {
        id: 'ms-prop-1',
        title: 'M1 · Multi-tenant foundation & isolation',
        targetWindow: 'Week 1 · Completed',
        status: 'Completed',
        ownerRole: 'Software architect',
        linkedWorkflowIds: ['wf-prop-3'],
        summary: 'Row-level broker workspace boundaries locked and integration-verified.',
      },
      {
        id: 'ms-prop-2',
        title: 'M2 · Underwriting parser & cap-rate engine',
        targetWindow: 'Week 2 · Active',
        status: 'In Progress',
        ownerRole: 'Backend developer',
        linkedWorkflowIds: ['wf-prop-1', 'wf-prop-2'],
        summary: 'Deterministic CPI lease extraction passed CI; interactive grid completing responsive QA.',
      },
      {
        id: 'ms-prop-3',
        title: 'M3 · Broker tearsheet & investor release',
        targetWindow: 'Week 3 · Target',
        status: 'Upcoming',
        ownerRole: 'Designer',
        linkedWorkflowIds: ['wf-prop-4'],
        summary: 'Redacted print tearsheets verified across 6 property templates prior to broker beta.',
      },
    ],
    escrow: {
      founderEmail: 'maya@proppulse.ai',
      totalBudgetUsd: 1200,
      timelineWeeks: 3,
      escrowStatus: 'Escrow Funded · Active',
      disputeReason: null,
      sandboxUrl: 'https://sbx-proppulse-014.shipyards.run',
      sandboxHealth: 'Live 200 OK',
      screenshotCaptured: true,
      templateName: 'Rent-Roll Cap Validator',
      phases: [
        {
          phase: 1,
          title: 'Concept approval',
          deliverableProof: 'Multi-tenant schema & lease invariant spec approved',
          pct: 20,
          amountUsd: 240,
          state: 'Released',
        },
        {
          phase: 2,
          title: 'Screenshot of build',
          deliverableProof: 'Lease extractor CI 14/14 green + live build screenshot verified',
          pct: 40,
          amountUsd: 480,
          state: 'Ready for Sign-off',
        },
        {
          phase: 3,
          title: 'Deploy to URL',
          deliverableProof: 'Full broker portal & PDF tearsheet live at 200 OK',
          pct: 40,
          amountUsd: 480,
          state: 'Held in Escrow',
        },
      ],
    },
  },
  {
    id: 'ledgerlite-yard',
    name: 'LedgerLite',
    domain: 'Fintech',
    tagline:
      'Double-entry bookkeeping and GST bank CSV reconciliation for solo consultants.',
    repoPath: 'github.com/aaravm/ledgerlite',
    createdByPersonId: 'aarav-mehta',
    createdAt: '9d ago',
    members: [
      { personId: 'aarav-mehta', role: 'Founder / Product owner', joinedAt: '9d ago' },
      { personId: 'diego-ramos', role: 'Software architect', joinedAt: '8d ago' },
      { personId: 'maya-chen', role: 'Frontend developer', joinedAt: '7d ago' },
    ],
    workflows: [
      {
        id: 'wf-ll-1',
        title: 'Idempotent bank CSV reconciliation engine',
        domainConstraint:
          'Prevent duplicate ledger entries when overlapping monthly bank CSV statements are imported.',
        architecturalContract:
          'Deterministic SHA-256 row fingerprint + balanced debit/credit invariant enforced before insert.',
        definitionOfDone:
          '18 reconciliation integration tests pass with zero floating-point rounding drift.',
        assigneePersonId: 'aarav-mehta',
        assigneeRole: 'Founder / Product owner',
        branchName: 'feat/csv-idempotency',
        aiTool: 'Claude Code + Cursor',
        stages: [
          { id: 's1', label: '01. Specify balanced debit/credit invariant', completed: true },
          { id: 's2', label: '02. Implement idempotency key hash + parser tests', completed: true },
          { id: 's3', label: '03. Verify quarterly export audit trail', completed: true },
        ],
        commits: [
          {
            sha: '9c4e12a',
            message: 'Enforce balanced debit/credit invariant on CSV import',
            authorName: 'Aarav Mehta',
            timeAgo: '2d ago',
            check: 'Tests passed',
          },
          {
            sha: '3b80f7d',
            message: 'Add idempotency key for duplicate bank statement rows',
            authorName: 'Aarav Mehta',
            timeAgo: '4d ago',
            check: 'Tests passed',
          },
        ],
        ciStatus: 'Passed',
        status: 'Verified',
        previewUrl: 'preview.ledgerlite.yard/reconcile',
        verifiedByName: 'Diego Ramos',
        verifiedAt: '2d ago',
      },
      {
        id: 'wf-ll-2',
        title: 'Tax-ready quarterly ledger review drawer',
        domainConstraint:
          'Surface unmatched split settlements first so consultants resolve discrepancies in under 60 seconds.',
        architecturalContract:
          'Keyboard-accessible review table wired cleanly to /api/reconcile/unmatched.',
        definitionOfDone:
          'Zero horizontal overflow on mobile and instant optimistic row resolution verified.',
        assigneePersonId: 'maya-chen',
        assigneeRole: 'Frontend developer',
        branchName: 'feat/tax-review-drawer',
        aiTool: 'Cursor + Claude',
        stages: [
          { id: 's1', label: '01. Define unmatched row filter states', completed: true, aiAssisted: false },
          { id: 's2', label: '02. Build keyboard review shortcuts', completed: false, aiAssisted: true, aiNote: 'Cursor command handler generation' },
          { id: 's3', label: '03. Run accessibility & viewport suite', completed: false, aiAssisted: true, aiNote: 'Claude accessibility assertion check' },
        ],
        commits: [
          {
            sha: '81a44f2',
            message: 'Render unmatched split settlement filter state',
            authorName: 'Maya Chen',
            timeAgo: '1d ago',
            check: 'Build verified',
          },
        ],
        ciStatus: 'Pending',
        status: 'Executing',
        previewUrl: 'preview.ledgerlite.yard/review-drawer',
      },
      {
        id: 'wf-ll-3',
        title: 'Automated GST categorization rule table',
        domainConstraint:
          'Categorize recurring vendor debits deterministically without overwriting manual accountant overrides.',
        architecturalContract:
          'Priority-ordered rule matcher in pure TypeScript with override precedence guard.',
        definitionOfDone:
          'All 20 historical invoice fixtures categorize accurately with override lock verified.',
        assigneePersonId: 'diego-ramos',
        assigneeRole: 'Software architect',
        branchName: 'feat/gst-rule-matcher',
        aiTool: 'Copilot + Cursor',
        stages: [
          { id: 's1', label: '01. Specify precedence & override invariants', completed: false, aiAssisted: false },
          { id: 's2', label: '02. Implement rule matcher + fuzz test suite', completed: false, aiAssisted: true, aiNote: 'Copilot matcher & fuzz fixtures' },
          { id: 's3', label: '03. Expose rule conflict diagnostic API', completed: false, aiAssisted: true, aiNote: 'Cursor API route & schema types' },
        ],
        commits: [],
        ciStatus: 'Pending',
        status: 'Scoped',
        previewUrl: 'preview.ledgerlite.yard/gst-rules',
      },
    ],
    activityLog: [
      {
        id: 'act-ll-1',
        timestamp: '9d ago',
        actorName: 'Aarav Mehta',
        kind: 'yard',
        summary: 'Created Yard LedgerLite (Fintech) as Founder / Product owner',
      },
      {
        id: 'act-ll-2',
        timestamp: '7d ago',
        actorName: 'Aarav Mehta',
        kind: 'member',
        summary: 'Invited Diego Ramos (Software architect) and Maya Chen (Frontend developer)',
      },
      {
        id: 'act-ll-3',
        timestamp: '2d ago',
        actorName: 'Diego Ramos',
        kind: 'verified',
        summary: 'Verified and shipped "Idempotent bank CSV reconciliation engine"',
      },
    ],
    milestones: [
      {
        id: 'ms-ll-1',
        title: 'M1 · Core double-entry & CSV import integrity',
        targetWindow: 'Week 1 · Completed',
        status: 'Completed',
        ownerRole: 'Founder / Product owner',
        linkedWorkflowIds: ['wf-ll-1'],
        summary: 'Balanced debit/credit invariant enforced across duplicate bank statement imports.',
      },
      {
        id: 'ms-ll-2',
        title: 'M2 · Accountant review & GST rule automation',
        targetWindow: 'Week 2 · Active',
        status: 'In Progress',
        ownerRole: 'Frontend developer',
        linkedWorkflowIds: ['wf-ll-2', 'wf-ll-3'],
        summary: 'Fast split-settlement resolution drawer and priority vendor classification rules.',
      },
    ],
    escrow: {
      founderEmail: 'ops@ledgerlite.io',
      totalBudgetUsd: 850,
      timelineWeeks: 2,
      escrowStatus: 'Escrow Funded · Active',
      disputeReason: null,
      sandboxUrl: 'https://sbx-ledgerlite-014.shipyards.run',
      sandboxHealth: 'Demo Screenshot Ready',
      screenshotCaptured: true,
      templateName: 'Idempotent Ledger Starter',
      phases: [
        {
          phase: 1,
          title: 'Concept approval',
          deliverableProof: 'Double-entry CSV idempotency contract signed off',
          pct: 20,
          amountUsd: 170,
          state: 'Released',
        },
        {
          phase: 2,
          title: 'Screenshot of build',
          deliverableProof: 'Reconciliation drawer UI screenshot + tax rule CI pass',
          pct: 40,
          amountUsd: 340,
          state: 'Held in Escrow',
        },
        {
          phase: 3,
          title: 'Deploy to URL',
          deliverableProof: 'Live sandbox production URL returns 200 OK',
          pct: 40,
          amountUsd: 340,
          state: 'Held in Escrow',
        },
      ],
    },
  },
  {
    id: 'clinicqueue-yard',
    name: 'ClinicQueue',
    domain: 'Healthcare',
    tagline:
      'Walk-in triage queue and WhatsApp/SMS patient reminders for independent clinics.',
    repoPath: 'github.com/saraiqbal/clinicqueue',
    createdByPersonId: 'sara-iqbal',
    createdAt: '12d ago',
    members: [
      { personId: 'sara-iqbal', role: 'Founder / Product owner', joinedAt: '12d ago' },
      { personId: 'priya-nair', role: 'Frontend developer', joinedAt: '10d ago' },
      { personId: 'jonas-weber', role: 'Backend developer', joinedAt: '9d ago' },
    ],
    workflows: [
      {
        id: 'wf-cq-1',
        title: 'Doctor delay slot-shift & SMS fallback queue',
        domainConstraint:
          'When a doctor runs 25 mins late, automatically cascade afternoon slots and fall back to SMS if WhatsApp times out.',
        architecturalContract:
          'Pure triage state machine in src/domain/queueShift.ts decoupled from reception tablet UI.',
        definitionOfDone:
          'Queue shift unit tests pass across walk-in insertions and live clinic tablet mode passes smoke check.',
        assigneePersonId: 'jonas-weber',
        assigneeRole: 'Backend developer',
        branchName: 'feat/slot-shift-sms',
        aiTool: 'Claude + Python',
        stages: [
          { id: 's1', label: '01. Model waiting-room delay state machine', completed: true },
          { id: 's2', label: '02. Implement WhatsApp timeout -> SMS fallback worker', completed: true },
          { id: 's3', label: '03. Verify all 22 queue edge-case tests', completed: true },
        ],
        commits: [
          {
            sha: '5f18d40',
            message: 'Handle doctor delay shift across remaining afternoon slots',
            authorName: 'Jonas Weber',
            timeAgo: '1d ago',
            check: 'Tests passed',
          },
        ],
        ciStatus: 'Passed',
        status: 'Verified',
        previewUrl: 'preview.clinicqueue.yard/triage',
        verifiedByName: 'Sara Iqbal',
        verifiedAt: '1d ago',
      },
    ],
    activityLog: [
      {
        id: 'act-cq-1',
        timestamp: '12d ago',
        actorName: 'Sara Iqbal',
        kind: 'yard',
        summary: 'Created Yard ClinicQueue (Healthcare) as Founder / Product owner',
      },
      {
        id: 'act-cq-2',
        timestamp: '1d ago',
        actorName: 'Sara Iqbal',
        kind: 'verified',
        summary: 'Verified and shipped "Doctor delay slot-shift & SMS fallback queue" by Jonas Weber',
      },
    ],
    milestones: [
      {
        id: 'ms-cq-1',
        title: 'M1 · Clinic queue cascade & SMS fallback release',
        targetWindow: 'Launched · v1.0',
        status: 'Completed',
        ownerRole: 'Backend developer',
        linkedWorkflowIds: ['wf-cq-1'],
        summary: 'Automated slot-shifting verified across walk-in insertions and WhatsApp failover.',
      },
    ],
  },
];
