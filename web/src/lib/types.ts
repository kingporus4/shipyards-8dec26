// Wire types mirroring platform/src/modules/*/service.ts. Kept in one place so
// a contract change on the platform surfaces as a compile error here.

export type OrgRole = 'owner' | 'admin' | 'supervisor' | 'builder' | 'reviewer';

export const ORG_ROLES: readonly OrgRole[] = ['owner', 'admin', 'supervisor', 'builder', 'reviewer'];

const ROLE_RANK: Record<OrgRole, number> = {
  owner: 4,
  admin: 3,
  supervisor: 2,
  builder: 1,
  reviewer: 0,
};

export function roleAtLeast(role: OrgRole | null | undefined, min: OrgRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdBy: string;
  createdAt: string;
}

export interface MyOrganization extends Organization {
  role: OrgRole;
}

export interface Member {
  userId: string;
  email: string;
  name: string;
  role: OrgRole;
  joinedAt: string;
}

export interface AuthResponse {
  user: User;
  token: string;
  tokenType: 'Bearer';
  expiresAt: string;
}

export interface MeResponse {
  user: User;
  organizations: MyOrganization[];
}

export interface OrganizationResponse {
  organization: Organization;
}

export interface MembersResponse {
  members: Member[];
}

export interface AddMemberResponse {
  member: Member;
  change: 'added' | 'unchanged' | 'role_changed';
}

// ---------------------------------------------------------------------------
// Keel: yards, deliverables, stages
// ---------------------------------------------------------------------------

export type YardStatus = 'in_dry_dock' | 'launched' | 'refitting';

export interface Yard {
  id: string;
  orgId: string;
  slug: string;
  name: string;
  productBrief: string;
  status: YardStatus;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type DeliverableStatus = 'scoped' | 'executing' | 'checks_passing' | 'verified';

export const DELIVERABLE_STATUSES: readonly DeliverableStatus[] = [
  'scoped',
  'executing',
  'checks_passing',
  'verified',
];

export const NEXT_STATUS: Record<DeliverableStatus, DeliverableStatus | null> = {
  scoped: 'executing',
  executing: 'checks_passing',
  checks_passing: 'verified',
  verified: null,
};

export type MomentumTone = 'emerald' | 'amber' | 'neutral';

export interface Momentum {
  totalDeliverables: number;
  verifiedCount: number;
  checksPassingCount: number;
  inBuildCount: number;
  scopedCount: number;
  stepsDone: number;
  stepsTotal: number;
  completionPct: number;
  readinessLabel: string;
  readinessTone: MomentumTone;
}

export interface YardWithMomentum extends Yard {
  momentum: Momentum;
}

export interface Stage {
  id: string;
  deliverableId: string;
  title: string;
  position: number;
  completed: boolean;
  completedAt: string | null;
}

export interface DeliverableContract {
  domainConstraint: string;
  architecturalBoundary: string;
  definitionOfDone: string;
}

export interface Deliverable {
  id: string;
  yardId: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  version: number;
  sourceRunId: string | null;
  contract: DeliverableContract;
  stages: Stage[];
  createdAt: string;
  updatedAt: string;
}

export interface YardDetail {
  yard: Yard;
  deliverables: Deliverable[];
  momentum: Momentum;
}

// ---------------------------------------------------------------------------
// Foundry: agents, runs, approvals
// ---------------------------------------------------------------------------

export type AgentMode = 'draft-deliverable' | 'audit-deliverable';

export type AgentKind = 'founder' | 'builder' | 'reviewer';

export interface Agent {
  slug: string;
  name: string;
  kind: AgentKind;
  capabilities: string[];
  defaultMode: AgentMode;
  enabled: boolean;
}

export type AgentRunStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface AgentRun {
  id: string;
  yardId: string;
  deliverableId: string | null;
  agentSlug: string;
  mode: AgentMode;
  provider: string;
  model: string;
  status: AgentRunStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  requestedBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface DeliverableDraftProposal {
  title: string;
  contract: DeliverableContract;
  stages: Array<{ title: string }>;
}

export type ApprovalKind = 'deliverable_draft' | 'status_transition';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'applied';

export interface Approval {
  id: string;
  yardId: string;
  agentRunId: string | null;
  deliverableId: string | null;
  kind: ApprovalKind;
  summary: string;
  proposal: Record<string, unknown>;
  status: ApprovalStatus;
  requestedBy: string;
  decidedBy: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface StartRunResponse {
  run: AgentRun;
  approval?: Approval;
  evidence?: Evidence;
}

export interface DecideApprovalResponse {
  approval: Approval;
  deliverable?: Deliverable;
  role: OrgRole;
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

export type EvidenceKind = 'github_repo' | 'ai_audit' | 'manual_signoff';

export type GitHubRepoStatusCode = 'live' | 'not_found' | 'rate_limited' | 'invalid_repo' | 'error';

export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface GitHubSummary {
  ok: boolean;
  status: GitHubRepoStatusCode;
  repo: string;
  htmlUrl: string | null;
  defaultBranch: string | null;
  stars: number | null;
  openIssues: number | null;
  isPrivate: boolean | null;
  pushedAt: string | null;
  latestCommit: GitHubCommitSummary | null;
  message: string;
  checkedAt: string;
}

export interface AiAuditSummary {
  verdict: 'pass' | 'needs-work';
  summary: string;
  gaps: string[];
  model?: string;
  provider?: string;
}

export interface Evidence {
  id: string;
  yardId: string;
  deliverableId: string | null;
  kind: EvidenceKind;
  source: string;
  externalRef: string;
  url: string | null;
  summary: Record<string, unknown>;
  observedAt: string;
  createdBy: string;
}

export interface GitHubCheckResponse {
  evidence: Evidence;
  status: GitHubSummary;
}

// ---------------------------------------------------------------------------
// Logbook
// ---------------------------------------------------------------------------

export interface LogbookEvent {
  id: number;
  orgId: string;
  yardId: string | null;
  actorUserId: string | null;
  actorAgentSlug: string | null;
  verb: string;
  subjectType: string;
  subjectId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface LogbookPage {
  events: LogbookEvent[];
  nextBefore: number | null;
}

// ---------------------------------------------------------------------------
// Ops
// ---------------------------------------------------------------------------

export interface HealthResponse {
  status: 'ok' | 'degraded';
  name: string;
  version: string;
  uptimeSec: number;
  db: { ok: boolean; latencyMs: number };
  ai: { configured: boolean; provider: string };
  timestamp: string;
}

export type AiCapability =
  | { available: true; provider: string; model: string }
  | { available: false; reason: string };

export interface MetaResponse {
  name: string;
  version: string;
  api: string;
  modules: string[];
  capabilities: {
    ai: AiCapability;
    github: { tokenConfigured: boolean };
  };
}
