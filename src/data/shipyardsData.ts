export type ViewId = 'home' | 'login' | 'yard' | 'builders' | 'how' | 'hire';

export type ProjectCategory = 'all' | 'saas' | 'ai' | 'fintech' | 'health' | 'commerce';

export interface CommitSignal {
  sha: string;
  message: string;
  timeAgo: string;
  check: string;
}

export interface YardProject {
  id: string;
  berthNo: string;
  title: string;
  category: Exclude<ProjectCategory, 'all'>;
  categoryLabel: string;
  description: string;
  builderName: string;
  builderBerth: string;
  stack: string;
  state: 'Launched' | 'Refitting' | 'In Dry Dock';
  warn: boolean;
  repoPath: string;
  livePreviewLabel: string;
  domainNote: string;
  directionNote: string;
  commits: CommitSignal[];
}

export interface BuilderProfile {
  id: string;
  name: string;
  initials: string;
  berth: string;
  location: string;
  domain: string;
  domainKey: string;
  tools: string;
  stackSummary: string;
  rate: number;
  availability: string;
  waitlist: boolean;
  scores: {
    domain: number;
    direction: number;
    verification: number;
  };
  latestLaunch: {
    name: string;
    repo: string;
    summary: string;
  };
  evidenceNotes: {
    domain: string;
    direction: string;
    verification: string;
  };
}

export const YARD_CATEGORIES: Array<{ id: ProjectCategory; label: string }> = [
  { id: 'all', label: 'All Launches' },
  { id: 'saas', label: 'SaaS' },
  { id: 'ai', label: 'AI Tools' },
  { id: 'fintech', label: 'Fintech' },
  { id: 'health', label: 'Health' },
  { id: 'commerce', label: 'Commerce' },
];

export const PROJECTS: YardProject[] = [
  {
    id: 'ledgerlite',
    berthNo: '07',
    title: 'LedgerLite',
    category: 'fintech',
    categoryLabel: 'Fintech',
    description:
      'Double-entry bookkeeping for freelancers. Imports bank CSVs, reconciles in one click, and exports clean tax-ready reports.',
    builderName: 'Aarav Mehta',
    builderBerth: '014',
    stack: 'Next.js · Postgres',
    state: 'Launched',
    warn: false,
    repoPath: 'github.com/aaravm/ledgerlite',
    livePreviewLabel: '41 commits verified · 18 integration tests passing',
    domainNote:
      'Designed around GST invoice reconciliation edge cases and split settlement dates common in independent consulting.',
    directionNote:
      'Built in four scoped stages: CSV parser schema first, immutable ledger entries second, reconciliation UI third, export engine last.',
    commits: [
      { sha: '9c4e12a', message: 'Enforce balanced debit/credit invariant on CSV import', timeAgo: '2d ago', check: 'Tests passed' },
      { sha: '3b80f7d', message: 'Add idempotency key for duplicate bank statement rows', timeAgo: '4d ago', check: 'Tests passed' },
      { sha: '71a20e9', message: 'Export quarterly summary with round-off audit trail', timeAgo: '6d ago', check: 'Build verified' },
    ],
  },
  {
    id: 'clinicqueue',
    berthNo: '12',
    title: 'ClinicQueue',
    category: 'health',
    categoryLabel: 'Health',
    description:
      'Walk-in queue and WhatsApp appointment reminders for small clinics. Built by a builder who ran a clinic front desk for 3 years.',
    builderName: 'Sara Iqbal',
    builderBerth: '021',
    stack: 'React · Supabase',
    state: 'Launched',
    warn: false,
    repoPath: 'github.com/saraiqbal/clinicqueue',
    livePreviewLabel: '64 commits verified · Live in 3 neighbourhood clinics',
    domainNote:
      'Accounts for late walk-ins, buffer slots between procedures, and Hindi/English SMS fallback when WhatsApp fails.',
    directionNote:
      'Front-desk triage state machine written and tested before generating the receptionist screen or patient status link.',
    commits: [
      { sha: '5f18d40', message: 'Handle doctor delay shift across remaining afternoon slots', timeAgo: '1d ago', check: 'Tests passed' },
      { sha: 'a2c901b', message: 'Add SMS fallback queue when WhatsApp delivery times out', timeAgo: '3d ago', check: 'Tests passed' },
      { sha: 'e04b77c', message: 'One-tap check-in view for reception tablet portrait mode', timeAgo: '5d ago', check: 'Build verified' },
    ],
  },
  {
    id: 'promptdeck',
    berthNo: '03',
    title: 'PromptDeck',
    category: 'ai',
    categoryLabel: 'AI Tools',
    description:
      'Turns a product brief into a staged build plan for AI coding tools — tasks, execution order, and verification checks for each step.',
    builderName: 'Diego Ramos',
    builderBerth: '008',
    stack: 'TypeScript · OpenAI',
    state: 'Refitting',
    warn: true,
    repoPath: 'github.com/diegoramos/promptdeck',
    livePreviewLabel: '29 commits verified · Active v2 milestone refit',
    domainNote:
      'Prevents AI coding sessions from drifting by locking database schema and API contracts before UI components are generated.',
    directionNote:
      'Structured as a deterministic dependency graph rather than a single giant prompt template.',
    commits: [
      { sha: '8d21b6f', message: 'Validate stage ordering when dependency edges form a cycle', timeAgo: '18h ago', check: 'Tests passed' },
      { sha: '1e77c04', message: 'Export stage checklist directly to Markdown or JSON', timeAgo: '2d ago', check: 'Build verified' },
      { sha: 'c6094a2', message: 'Add acceptance test template per milestone card', timeAgo: '4d ago', check: 'Tests passed' },
    ],
  },
  {
    id: 'shelfstock',
    berthNo: '19',
    title: 'ShelfStock',
    category: 'commerce',
    categoryLabel: 'Commerce',
    description:
      'Inventory for neighbourhood stores: photograph a shelf, get a stock count list. Offline-first, tested on entry-level Android phones.',
    builderName: 'Priya Nair',
    builderBerth: '017',
    stack: 'PWA · SQLite',
    state: 'Launched',
    warn: false,
    repoPath: 'github.com/priyanair/shelfstock',
    livePreviewLabel: '52 commits verified · Offline sync suite passing',
    domainNote:
      'Built for shopkeepers who restock mid-morning without reliable Wi-Fi and need instant reorder totals by distributor.',
    directionNote:
      'Local IndexedDB write queue engineered first so intermittent connectivity never drops a stocktake.',
    commits: [
      { sha: '4a90e31', message: 'Compress shelf capture payload before background sync', timeAgo: '3d ago', check: 'Tests passed' },
      { sha: 'b712f88', message: 'Group low-stock alerts by wholesaler WhatsApp order list', timeAgo: '5d ago', check: 'Tests passed' },
      { sha: '20d4a11', message: 'Add barcode fallback when shelf lighting is dim', timeAgo: '1w ago', check: 'Build verified' },
    ],
  },
  {
    id: 'papertrail-ai',
    berthNo: '05',
    title: 'PaperTrail AI',
    category: 'ai',
    categoryLabel: 'AI Tools',
    description:
      'Reads vendor contracts and flags the clauses a solo founder should actually negotiate. Every flag links directly to the source line.',
    builderName: 'Jonas Weber',
    builderBerth: '004',
    stack: 'Python · Docling',
    state: 'In Dry Dock',
    warn: true,
    repoPath: 'github.com/jonasweber/papertrail-ai',
    livePreviewLabel: '23 commits verified · Clause benchmark suite active',
    domainNote:
      'Focuses on auto-renewal traps, uncapped liability, and IP assignment language in SaaS and agency MSAs.',
    directionNote:
      'Separates deterministic PDF span extraction from LLM clause classification so citations never hallucinate page numbers.',
    commits: [
      { sha: 'f2108c9', message: 'Anchor extracted clause bounding boxes to exact PDF page', timeAgo: '1d ago', check: 'Tests passed' },
      { sha: '63c4b15', message: 'Reject summaries missing verbatim quote match', timeAgo: '3d ago', check: 'Tests passed' },
      { sha: '99a1e72', message: 'Add redline counter-proposal templates for net-60 terms', timeAgo: '6d ago', check: 'Build verified' },
    ],
  },
  {
    id: 'faresplit',
    berthNo: '09',
    title: 'FareSplit',
    category: 'fintech',
    categoryLabel: 'Fintech',
    description:
      'Group-trip expense splitting with UPI deep links. No accounts, no ads — a shared link is the entire product.',
    builderName: 'Aarav Mehta',
    builderBerth: '014',
    stack: 'Svelte · UPI',
    state: 'Launched',
    warn: false,
    repoPath: 'github.com/aaravm/faresplit',
    livePreviewLabel: '34 commits verified · Zero-login settlement flow live',
    domainNote:
      'Minimises settlement transfers between 6–12 travellers using a greedy net-balance graph.',
    directionNote:
      'Pure settlement solver unit-tested across 40 rounding cases before any UI work started.',
    commits: [
      { sha: 'd114a07', message: 'Preserve paise remainder deterministically in split graph', timeAgo: '5d ago', check: 'Tests passed' },
      { sha: '7e09f44', message: 'Generate pre-filled UPI intent URI per settlement leg', timeAgo: '1w ago', check: 'Build verified' },
      { sha: '02b8d19', message: 'Compress trip state into URL hash for zero-backend sharing', timeAgo: '2w ago', check: 'Tests passed' },
    ],
  },
  {
    id: 'learnloop',
    berthNo: '22',
    title: 'LearnLoop',
    category: 'saas',
    categoryLabel: 'SaaS',
    description:
      'Spaced-repetition study plans generated from a syllabus PDF, paired with a clean weekly teacher dashboard.',
    builderName: 'Maya Chen',
    builderBerth: '011',
    stack: 'Next.js · Postgres',
    state: 'Launched',
    warn: false,
    repoPath: 'github.com/mayachen/learnloop',
    livePreviewLabel: '47 commits verified · Used by 2 cohort programs',
    domainNote:
      'Adapts review intervals to exam dates rather than infinite lifelong flashcard queues.',
    directionNote:
      'Scheduler math isolated in pure TypeScript modules; dashboard queries paginated cleanly.',
    commits: [
      { sha: 'c8812d3', message: 'Cap daily review backlog ahead of midterm exam dates', timeAgo: '2d ago', check: 'Tests passed' },
      { sha: '51f30b8', message: 'Add CSV roster import for cohort instructors', timeAgo: '5d ago', check: 'Build verified' },
      { sha: '8a42c90', message: 'Surface missed-concept heatmap per topic tag', timeAgo: '1w ago', check: 'Tests passed' },
    ],
  },
  {
    id: 'fleetboard',
    berthNo: '16',
    title: 'FleetBoard',
    category: 'saas',
    categoryLabel: 'SaaS',
    description:
      'One operational board for small logistics fleets: active jobs, drivers, and proof-of-delivery photos built for dispatchers.',
    builderName: 'Diego Ramos',
    builderBerth: '008',
    stack: 'React · Maps API',
    state: 'Refitting',
    warn: true,
    repoPath: 'github.com/diegoramos/fleetboard',
    livePreviewLabel: '38 commits verified · Dispatch keyboard shortcuts live',
    domainNote:
      'Designed for 15-van regional couriers where dispatchers live on phone calls and need single-screen job reassignment.',
    directionNote:
      'Built optimistic drag-and-assign board first, then wired photo verification uploads.',
    commits: [
      { sha: '2a61c7e', message: 'Add keyboard quick-assign for unassigned morning pickups', timeAgo: '14h ago', check: 'Tests passed' },
      { sha: '9f03e41', message: 'Verify EXIF timestamp on proof-of-delivery photo upload', timeAgo: '2d ago', check: 'Build verified' },
      { sha: '44b19d0', message: 'Prevent overlapping driver shifts during route swap', timeAgo: '5d ago', check: 'Tests passed' },
    ],
  },
];

export const BUILDERS: BuilderProfile[] = [
  {
    id: 'aarav-mehta',
    name: 'Aarav Mehta',
    initials: 'AM',
    berth: '014',
    location: 'Pune, IN',
    domain: 'Fintech · Payments & ledgers',
    domainKey: 'Fintech',
    tools: 'Claude + Cursor · TypeScript / Next.js · Postgres',
    stackSummary: 'Next.js · TypeScript · Postgres',
    rate: 28,
    availability: 'Available this week',
    waitlist: false,
    scores: { domain: 92, direction: 88, verification: 95 },
    latestLaunch: {
      name: 'LedgerLite',
      repo: 'github.com/aaravm/ledgerlite · linked 2d ago · 41 commits verified',
      summary: 'Double-entry bookkeeping & bank CSV reconciliation for solo consultants.',
    },
    evidenceNotes: {
      domain: '5 years building reconciliation tools and GST ledger workflows.',
      direction: 'Breaks financial features into invariant-checked schema stages before UI generation.',
      verification: '41 commits with automated double-entry balance and rounding test coverage.',
    },
  },
  {
    id: 'sara-iqbal',
    name: 'Sara Iqbal',
    initials: 'SI',
    berth: '021',
    location: 'Bengaluru, IN',
    domain: 'Healthcare · Clinics & patient flow',
    domainKey: 'Healthcare',
    tools: 'Claude · React · Supabase',
    stackSummary: 'React · Supabase · Tailwind',
    rate: 25,
    availability: 'Available this week',
    waitlist: false,
    scores: { domain: 95, direction: 90, verification: 91 },
    latestLaunch: {
      name: 'ClinicQueue',
      repo: 'github.com/saraiqbal/clinicqueue · linked 1d ago · 64 commits verified',
      summary: 'Walk-in queue, intake triage, and WhatsApp/SMS reminders used by 3 clinics.',
    },
    evidenceNotes: {
      domain: 'Managed front-desk clinic operations for 3 years prior to shipping software.',
      direction: 'Models real waiting-room edge cases (delays, no-shows, walk-ins) in pure state machines.',
      verification: '64 verified commits and live production deployment with daily patient check-ins.',
    },
  },
  {
    id: 'diego-ramos',
    name: 'Diego Ramos',
    initials: 'DR',
    berth: '008',
    location: 'Monterrey, MX',
    domain: 'AI Tools & Logistics · Dev & dispatch workflows',
    domainKey: 'Logistics',
    tools: 'Copilot · TypeScript · Python',
    stackSummary: 'TypeScript · Python · Maps API',
    rate: 32,
    availability: 'From next Monday',
    waitlist: false,
    scores: { domain: 84, direction: 94, verification: 89 },
    latestLaunch: {
      name: 'FleetBoard',
      repo: 'github.com/diegoramos/fleetboard · linked 14h ago · 38 commits verified',
      summary: 'Single-screen courier dispatch board with proof-of-delivery verification.',
    },
    evidenceNotes: {
      domain: 'Worked alongside regional fleet dispatchers to strip away unused ERP screens.',
      direction: 'Maintains explicit staged build manifests and architectural constraints per repo.',
      verification: '38 verified commits with automated route-conflict and timestamp checks.',
    },
  },
  {
    id: 'priya-nair',
    name: 'Priya Nair',
    initials: 'PN',
    berth: '017',
    location: 'Kochi, IN',
    domain: 'Commerce · Retail & inventory',
    domainKey: 'Commerce',
    tools: 'v0 + Cursor · PWA · React · SQLite',
    stackSummary: 'PWA · React · SQLite',
    rate: 26,
    availability: 'Available this week',
    waitlist: false,
    scores: { domain: 91, direction: 87, verification: 93 },
    latestLaunch: {
      name: 'ShelfStock',
      repo: 'github.com/priyanair/shelfstock · linked 3d ago · 52 commits verified',
      summary: 'Offline-first shelf inventory and distributor reorder tracker for small retail.',
    },
    evidenceNotes: {
      domain: 'Grew up in family retail operations; builds for low-connectivity, fast restocking.',
      direction: 'Specs offline sync queues and low-bandwidth payloads up front.',
      verification: '52 commits verified against simulated flaky network & low-end mobile viewports.',
    },
  },
  {
    id: 'jonas-weber',
    name: 'Jonas Weber',
    initials: 'JW',
    berth: '004',
    location: 'Hamburg, DE',
    domain: 'Legal-tech · Contracts & compliance documents',
    domainKey: 'Other',
    tools: 'Claude · Python · Next.js',
    stackSummary: 'Python · Next.js · Docling',
    rate: 35,
    availability: 'Waitlist — 2 ahead',
    waitlist: true,
    scores: { domain: 93, direction: 85, verification: 96 },
    latestLaunch: {
      name: 'PaperTrail AI',
      repo: 'github.com/jonasweber/papertrail-ai · linked 1d ago · 23 commits verified',
      summary: 'Founder contract clause highlighter anchored to exact PDF source coordinates.',
    },
    evidenceNotes: {
      domain: 'Former paralegal specializing in SaaS vendor agreements and commercial leases.',
      direction: 'Decouples deterministic document parsing from LLM risk classification.',
      verification: '96 verification score backed by verbatim citation assertions on every test fixture.',
    },
  },
  {
    id: 'maya-chen',
    name: 'Maya Chen',
    initials: 'MC',
    berth: '011',
    location: 'Taipei, TW',
    domain: 'Education · Cohort learning products',
    domainKey: 'Education',
    tools: 'Cursor · Next.js · Postgres',
    stackSummary: 'Next.js · Postgres · TypeScript',
    rate: 30,
    availability: 'Available this week',
    waitlist: false,
    scores: { domain: 89, direction: 92, verification: 90 },
    latestLaunch: {
      name: 'LearnLoop',
      repo: 'github.com/mayachen/learnloop · linked 2d ago · 47 commits verified',
      summary: 'Exam-paced study scheduler and cohort dashboard built from syllabus PDFs.',
    },
    evidenceNotes: {
      domain: '6 years designing cohort curricula and instructional assessment tools.',
      direction: 'Pairs clear learning-science formulas with lightweight Postgres schemas.',
      verification: '47 commits verified with deterministic spaced-repetition interval tests.',
    },
  },
];

export const SPEC_METRICS = [
  {
    kicker: 'Traditional engineering team',
    value: '$300–400k',
    accent: '/yr',
    body: 'Typical annual burn for a conventional senior pod before initial production launch.',
  },
  {
    kicker: 'ShipYards builder berth',
    value: '$25–35',
    accent: '/hr',
    body: 'Transparent hourly rates scoped around concrete, verifiable milestone launches.',
  },
  {
    kicker: 'Core evaluation signals',
    value: '3',
    accent: ' dimensions',
    body: 'Domain depth, architectural direction, and test-backed verification.',
  },
  {
    kicker: 'Source code retained here',
    value: '0',
    accent: ' lines',
    body: 'Repositories remain on GitHub. ShipYards indexes public signals, never your codebase.',
  },
];

export const PILLARS = [
  {
    no: '01.',
    title: 'Domain',
    subtitle: 'Know what to build',
    lead: 'An engineer who has operated a clinic front desk, a retail counter, or a payments desk',
    strong: 'understands the failure modes',
    tail: 'before a single prompt is written. On ShipYards, domain experience is a primary, evidence-backed signal rather than an afterthought.',
  },
  {
    no: '02.',
    title: 'Direction',
    subtitle: 'Architecture over prompting',
    lead: 'Strong builders decompose products into deterministic stages AI tools can execute reliably, with explicit invariants and schemas. Every berth surfaces',
    strong: 'how work is sequenced',
    tail: 'across real commits and architectural notes.',
  },
  {
    no: '03.',
    title: 'Verification',
    subtitle: 'Proof it runs in production',
    lead: 'Generated code is unverified until tested against real edge cases. ShipYards anchors every claim to',
    strong: 'automated test suites, live deployments, and commit history',
    tail: 'so teams hire on observable execution rather than interview claims.',
  },
];

export const BUILDER_STEPS = [
  {
    no: '01',
    title: 'Authorize GitHub',
    body: 'Grant read-only access to your public profile and selected repositories. Zero codebase migration or manual portfolio re-entry.',
  },
  {
    no: '02',
    title: 'Link signals, never source',
    body: 'Your source code remains exclusively on GitHub. ShipYards indexes commit cadence, stack metadata, and test checks.',
  },
  {
    no: '03',
    title: 'Publish your profile',
    body: 'Your profile assembles from verified launches with transparent rates, availability, and domain-specific Proof Scores.',
  },
];

export const FOUNDER_STEPS = [
  {
    no: '01',
    title: 'Define the outcome',
    body: 'Specify the product workflow, domain constraints, and definition of done instead of circulating a generic 40-line job description.',
  },
  {
    no: '02',
    title: 'Inspect live launches',
    body: 'Filter builders by domain and Proof Score. Review live deployments, commit trails, and verification notes before scheduling a call.',
  },
  {
    no: '03',
    title: 'Scope a first milestone',
    body: 'Start with a tightly scoped, paid production milestone. Expand the engagement once the first release is live and verified.',
  },
];

export const COMPARISON_ROWS = [
  {
    aspect: 'Cost structure',
    traditional: '$300–400k / yr for a multi-role team prior to launch',
    shipyards: 'From $25 / hr, scoped directly to a production milestone',
    highlight: true,
  },
  {
    aspect: 'Pre-hire evidence',
    traditional: 'Résumés, algorithmic interviews, synthetic take-homes',
    shipyards: 'Live production launches and verified commit trails',
    highlight: false,
  },
  {
    aspect: 'Domain fluency',
    traditional: 'Broad generalist labels without vertical context',
    shipyards: 'Vertical domain listed first — clinics, ledgers, logistics',
    highlight: false,
  },
  {
    aspect: 'Time to first ship',
    traditional: 'Months of recruiting followed by multi-week onboarding',
    shipyards: 'Begin within days on a single scoped deliverable',
    highlight: false,
  },
  {
    aspect: 'Evaluation criteria',
    traditional: 'Self-reported experience during interviews',
    shipyards: 'Domain · Direction · Verification — derived from linked repos',
    highlight: true,
  },
];
