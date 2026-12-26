import {
  BUILDERS,
  PROJECTS,
  type BuilderProfile,
  type ProjectCategory,
  type ViewId,
  type YardProject,
} from '../data/shipyardsData';
import type {
  BuilderTrustTelemetry,
  DeveloperTierNumber,
} from '../data/founderOnboardingData';
import type { YardWorkspace } from '../data/yardPipelineData';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from './founderOnboardingLogic';

export type BuilderTierFilter = 'all' | DeveloperTierNumber;
export type BuilderSortBy =
  | 'trust'
  | 'velocity'
  | 'reliability'
  | 'available'
  | 'rate_asc';

export interface DirectoryCliSummary {
  totalBerths: number;
  availableBerths: number;
  totalLiveUrls: number;
  avgCommitsPerHour: number;
  meanReliabilityPct: number;
  tierCounts: Record<DeveloperTierNumber, number>;
}

export interface FounderBriefInput {
  what: string;
  domain: string;
  budget: string;
  done: string;
}

export interface BriefValidationResult {
  valid: boolean;
  errors: {
    what?: string;
    done?: string;
  };
}

export interface SimulatedBerthPreview {
  handle: string;
  berthNo: string;
  repoSlug: string;
  verifiedCommits: number;
  scores: {
    domain: number;
    direction: number;
    verification: number;
  };
  detectedStack: string;
}

export interface CommandSectionEntry {
  kind: 'section';
  id: string;
  viewId: ViewId;
  title: string;
  subtitle: string;
  keywords: string;
}

export interface CommandBuilderEntry {
  kind: 'builder';
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  builder: BuilderProfile;
}

export interface CommandProjectEntry {
  kind: 'project';
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  project: YardProject;
}

export interface CommandWorkspaceEntry {
  kind: 'workspace';
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  workspace: YardWorkspace;
}

export interface CommandActionEntry {
  kind: 'action';
  id: string;
  actionId: string;
  title: string;
  subtitle: string;
  meta: string;
  keywords?: string;
}

export type CommandEntry =
  | CommandActionEntry
  | CommandSectionEntry
  | CommandWorkspaceEntry
  | CommandBuilderEntry
  | CommandProjectEntry;

export interface ParsedHashRoute {
  view: ViewId;
  yardMode?: 'workspace' | 'showcase';
  yardId?: string;
  berthNo?: string;
  projectId?: string;
}

const VALID_ROUTE_VIEWS: ViewId[] = ['home', 'login', 'yard', 'builders', 'how', 'hire'];

export function parseHashRoute(rawHash: string): ParsedHashRoute {
  const cleaned = rawHash.replace(/^#/, '').trim();
  if (!cleaned || cleaned === 'overview' || cleaned === 'home') {
    return { view: 'home' };
  }

  const parts = cleaned.split('/').filter(Boolean);
  const root = parts[0]?.toLowerCase();
  const sub = parts[1];

  if (root === 'yard') {
    if (!sub) return { view: 'yard' };
    if (sub.toLowerCase() === 'showcase') {
      return { view: 'yard', yardMode: 'showcase' };
    }
    return { view: 'yard', yardMode: 'workspace', yardId: decodeURIComponent(sub) };
  }

  if (root === 'builders') {
    if (!sub) return { view: 'builders' };
    return {
      view: 'builders',
      berthNo: decodeURIComponent(sub).replace(/^#/, ''),
    };
  }

  if (root === 'project' && sub) {
    return {
      view: 'yard',
      yardMode: 'showcase',
      projectId: decodeURIComponent(sub),
    };
  }

  if (VALID_ROUTE_VIEWS.includes(root as ViewId)) {
    return { view: root as ViewId };
  }

  return { view: 'home' };
}

export function formatHashRoute(route: ParsedHashRoute): string {
  if (route.projectId) {
    return `#project/${encodeURIComponent(route.projectId)}`;
  }
  if (route.view === 'home') {
    return '#overview';
  }
  if (route.view === 'login') {
    return '#login';
  }
  if (route.view === 'yard') {
    if (route.yardMode === 'showcase') {
      return '#yard/showcase';
    }
    if (route.yardId) {
      return `#yard/${encodeURIComponent(route.yardId)}`;
    }
    return '#yard';
  }
  if (route.view === 'builders' && route.berthNo) {
    return `#builders/${encodeURIComponent(route.berthNo)}`;
  }
  return `#${route.view}`;
}

export const COMMAND_SECTIONS: CommandSectionEntry[] = [
  {
    kind: 'section',
    id: 'nav-home',
    viewId: 'home',
    title: 'Overview',
    subtitle: 'Hero, evaluation methodology, and live signal radar',
    keywords: 'home landing radar methodology proof score',
  },
  {
    kind: 'section',
    id: 'nav-yard',
    viewId: 'yard',
    title: 'The Yard',
    subtitle: 'Browse shipped launches and live project proofs',
    keywords: 'projects launches apps shipped catalog',
  },
  {
    kind: 'section',
    id: 'nav-builders',
    viewId: 'builders',
    title: 'Builders',
    subtitle: 'Explore vetted engineers by domain and availability',
    keywords: 'directory engineers berths talent hire',
  },
  {
    kind: 'section',
    id: 'nav-how',
    viewId: 'how',
    title: 'GitHub Connect',
    subtitle: 'Read-only repository verification and profile publishing',
    keywords: 'github connect import workflow verification',
  },
  {
    kind: 'section',
    id: 'nav-hire',
    viewId: 'hire',
    title: 'For Founders',
    subtitle: 'Compare options and scope a milestone brief',
    keywords: 'founders brief pricing comparison hire',
  },
];

export function filterYardProjects(
  projects: YardProject[],
  category: ProjectCategory
): YardProject[] {
  if (category === 'all') {
    return projects;
  }
  return projects.filter((project) => project.category === category);
}

export function filterBuilders(
  builders: BuilderProfile[],
  query: string,
  domainFilter = 'All'
): BuilderProfile[] {
  const normalized = query.trim().toLowerCase();
  const domainTarget = domainFilter.trim().toLowerCase();

  return builders.filter((builder) => {
    const domainMatches =
      !domainTarget ||
      domainTarget === 'all' ||
      builder.domainKey.toLowerCase() === domainTarget;

    if (!domainMatches) {
      return false;
    }

    if (!normalized) {
      return true;
    }

    const haystack = [
      builder.name,
      builder.domain,
      builder.tools,
      builder.stackSummary,
      builder.location,
      builder.latestLaunch.name,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalized);
  });
}

export function filterAndSortBuilders(
  builders: BuilderProfile[],
  options: {
    query: string;
    domainFilter?: string;
    tierFilter?: BuilderTierFilter;
    sortBy?: BuilderSortBy;
    customTelemetry?: Record<string, BuilderTrustTelemetry>;
  }
): BuilderProfile[] {
  const {
    query,
    domainFilter = 'All',
    tierFilter = 'all',
    sortBy = 'trust',
    customTelemetry,
  } = options;

  const base = filterBuilders(builders, query, domainFilter);
  const tierMatched =
    tierFilter === 'all'
      ? base
      : base.filter((b) => {
          const telemetry = getBuilderTrustTelemetry(b.id, customTelemetry);
          const tier = computeDeveloperTier(telemetry);
          return tier.tier === tierFilter;
        });

  return [...tierMatched].sort((a, b) => {
    const telA = getBuilderTrustTelemetry(a.id, customTelemetry);
    const telB = getBuilderTrustTelemetry(b.id, customTelemetry);
    const tierA = computeDeveloperTier(telA);
    const tierB = computeDeveloperTier(telB);

    switch (sortBy) {
      case 'velocity':
        return telB.cliTracker.commitsPerHour - telA.cliTracker.commitsPerHour;
      case 'reliability':
        return (
          telB.reliabilityPct - telA.reliabilityPct ||
          telB.rawMetrics.ciPassRatePct - telA.rawMetrics.ciPassRatePct
        );
      case 'available':
        if (a.waitlist !== b.waitlist) return a.waitlist ? 1 : -1;
        return tierB.compositeTrustScore - tierA.compositeTrustScore;
      case 'rate_asc':
        return a.rate - b.rate;
      case 'trust':
      default:
        return (
          tierB.compositeTrustScore - tierA.compositeTrustScore ||
          telB.rawMetrics.completedSandboxes - telA.rawMetrics.completedSandboxes
        );
    }
  });
}

export function computeDirectoryCliSummary(
  builders: BuilderProfile[],
  customTelemetry?: Record<string, BuilderTrustTelemetry>
): DirectoryCliSummary {
  const tierCounts: Record<DeveloperTierNumber, number> = {
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  };

  if (builders.length === 0) {
    return {
      totalBerths: 0,
      availableBerths: 0,
      totalLiveUrls: 0,
      avgCommitsPerHour: 0,
      meanReliabilityPct: 0,
      tierCounts,
    };
  }

  let totalLiveUrls = 0;
  let totalCommitsPerHour = 0;
  let totalReliability = 0;
  let availableBerths = 0;

  for (const builder of builders) {
    if (!builder.waitlist) {
      availableBerths += 1;
    }
    const telemetry = getBuilderTrustTelemetry(builder.id, customTelemetry);
    const tier = computeDeveloperTier(telemetry);
    tierCounts[tier.tier] += 1;
    totalLiveUrls += telemetry.cliTracker.activeConcurrency;
    totalCommitsPerHour += telemetry.cliTracker.commitsPerHour;
    totalReliability += telemetry.reliabilityPct;
  }

  return {
    totalBerths: builders.length,
    availableBerths,
    totalLiveUrls,
    avgCommitsPerHour: Number((totalCommitsPerHour / builders.length).toFixed(1)),
    meanReliabilityPct: Math.round(totalReliability / builders.length),
    tierCounts,
  };
}

export function matchBuildersForDomain(
  builders: BuilderProfile[],
  domain: string
): BuilderProfile[] {
  const target = domain.trim().toLowerCase();
  if (!target || target === 'other') {
    return builders.slice(0, 2);
  }
  const exact = builders.filter(
    (b) =>
      b.domainKey.toLowerCase() === target ||
      b.domain.toLowerCase().includes(target)
  );
  if (exact.length > 0) {
    return exact;
  }
  return builders.slice(0, 2);
}

export function validateFounderBrief(
  input: FounderBriefInput
): BriefValidationResult {
  const errors: BriefValidationResult['errors'] = {};
  if (!input.what.trim()) {
    errors.what = 'Describe what you are building before copying or downloading.';
  }
  if (!input.done.trim()) {
    errors.done = 'Define what “done” looks like so builders can scope accurately.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatFounderBrief(input: FounderBriefInput): string {
  const what = input.what.trim() || '(Not specified yet)';
  const done = input.done.trim() || '(Not specified yet)';
  return [
    'SHIPYARDS — FOUNDER BRIEF',
    '------------------------',
    `Building: ${what}`,
    `Domain: ${input.domain}`,
    `Budget: ${input.budget}`,
    `Done looks like: ${done}`,
    '',
    'Looking for: a builder whose berth shows this domain, with live launches I can verify.',
  ].join('\n');
}

export function normalizeGithubHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9-]/g, '')
    .slice(0, 39);
}

export function buildSimulatedBerth(rawHandle: string): SimulatedBerthPreview | null {
  const handle = normalizeGithubHandle(rawHandle);
  if (!handle) {
    return null;
  }

  let hash = 0;
  for (let i = 0; i < handle.length; i += 1) {
    hash = (hash * 31 + handle.charCodeAt(i)) % 10000;
  }

  const berthNum = ((hash % 85) + 15).toString().padStart(3, '0');
  const stacks = [
    'TypeScript · Next.js · Postgres',
    'React · Supabase · Tailwind',
    'Python · FastAPI · SQLite',
    'TypeScript · Vite · Node.js',
  ];
  const repos = ['launch-kit', 'field-ledger', 'ops-console', 'intake-flow'];

  return {
    handle,
    berthNo: berthNum,
    repoSlug: `github.com/${handle}/${repos[hash % repos.length]}`,
    verifiedCommits: 24 + (hash % 48),
    scores: {
      domain: 82 + (hash % 14),
      direction: 84 + ((hash >> 2) % 13),
      verification: 86 + ((hash >> 3) % 12),
    },
    detectedStack: stacks[hash % stacks.length],
  };
}

export function searchCommandEntries(
  query: string,
  builders: BuilderProfile[],
  projects: YardProject[],
  workspaces: YardWorkspace[] = [],
  actions: CommandActionEntry[] = []
): {
  actions: CommandActionEntry[];
  sections: CommandSectionEntry[];
  workspaces: CommandWorkspaceEntry[];
  builders: CommandBuilderEntry[];
  projects: CommandProjectEntry[];
  flat: CommandEntry[];
} {
  const q = query.trim().toLowerCase();

  const filteredActions = actions.filter((act) => {
    if (!q) return true;
    const text = `${act.title} ${act.subtitle} ${act.keywords ?? ''}`.toLowerCase();
    return text.includes(q);
  });

  const sections = COMMAND_SECTIONS.filter((sec) => {
    if (!q) return true;
    const text = `${sec.title} ${sec.subtitle} ${sec.keywords}`.toLowerCase();
    return text.includes(q);
  });

  const workspaceEntries: CommandWorkspaceEntry[] = workspaces
    .filter((ws) => {
      if (!q) return true;
      const text = [
        ws.name,
        ws.domain,
        ws.tagline,
        ws.repoPath,
        ws.escrow?.sandboxUrl ?? '',
        ...ws.workflows.map((w) => `${w.title} ${w.branchName}`),
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    })
    .map((ws) => {
      const verifiedCount = ws.workflows.filter(
        (w) => w.status === 'Verified'
      ).length;
      const statusMeta = ws.escrow
        ? `$${ws.escrow.totalBudgetUsd} escrow · ${ws.escrow.sandboxHealth}`
        : `${verifiedCount}/${ws.workflows.length} verified`;

      return {
        kind: 'workspace' as const,
        id: `workspace-${ws.id}`,
        title: ws.name,
        subtitle: `${ws.domain} · ${ws.tagline}`,
        meta: statusMeta,
        workspace: ws,
      };
    });

  const builderEntries: CommandBuilderEntry[] = builders
    .filter((b) => {
      if (!q) return true;
      const text = [
        b.name,
        `#${b.berth}`,
        b.berth,
        b.domain,
        b.location,
        b.tools,
        b.stackSummary,
        b.latestLaunch.name,
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    })
    .map((b) => ({
      kind: 'builder' as const,
      id: `builder-${b.id}`,
      title: b.name,
      subtitle: `${b.domain} · ${b.stackSummary}`,
      meta: `Berth #${b.berth} · $${b.rate}/hr`,
      builder: b,
    }));

  const projectEntries: CommandProjectEntry[] = projects
    .filter((p) => {
      if (!q) return true;
      const text = [
        p.title,
        p.categoryLabel,
        p.description,
        p.builderName,
        p.stack,
        `berth ${p.berthNo}`,
        p.state,
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    })
    .map((p) => ({
      kind: 'project' as const,
      id: `project-${p.id}`,
      title: p.title,
      subtitle: `${p.categoryLabel} · ${p.stack} · by ${p.builderName}`,
      meta: `Berth ${p.berthNo} · ${p.state}`,
      project: p,
    }));

  return {
    actions: filteredActions,
    sections,
    workspaces: workspaceEntries,
    builders: builderEntries,
    projects: projectEntries,
    flat: [
      ...filteredActions,
      ...sections,
      ...workspaceEntries,
      ...builderEntries,
      ...projectEntries,
    ],
  };
}

export interface MagneticRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function calculateMagneticOffset(
  pointerX: number,
  pointerY: number,
  rect: MagneticRect,
  maxOffset = 4,
  strength = 0.22
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0 || maxOffset <= 0) {
    return { x: 0, y: 0 };
  }
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const rawX = (pointerX - centerX) * strength;
  const rawY = (pointerY - centerY) * strength;

  const clamp = (val: number) =>
    Math.round(Math.max(-maxOffset, Math.min(maxOffset, val)) * 100) / 100;

  return {
    x: clamp(rawX),
    y: clamp(rawY),
  };
}

export function getFeaturedBuilders(): BuilderProfile[] {
  return BUILDERS.slice(0, 3);
}

export function getLatestProjects(): YardProject[] {
  return PROJECTS.slice(0, 3);
}
