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

export const YARD_STATUSES: readonly YardStatus[] = ['in_dry_dock', 'launched', 'refitting'];

/** OD-29: the single next status a yard may move to (hand-set until layer 6 deployments). */
export const YARD_NEXT: Record<YardStatus, YardStatus | null> = {
  in_dry_dock: 'launched',
  launched: 'refitting',
  refitting: 'launched',
};

export interface Yard {
  id: string;
  orgId: string;
  slug: string;
  name: string;
  productBrief: string;
  status: YardStatus;
  version: number;
  archivedAt: string | null;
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

export interface DeliverableOwner {
  userId: string;
  name: string;
  email: string;
}

export interface DependencyRef {
  id: string;
  title: string;
  status: DeliverableStatus;
}

/** Derived per read on the server from lifecycle + evidence; never stored, never editable. */
export type ReviewState = 'not_in_review' | 'awaiting_evidence' | 'evidence_on_record' | 'closed';

export interface Deliverable {
  id: string;
  yardId: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  version: number;
  archivedAt: string | null;
  sourceRunId: string | null;
  contract: DeliverableContract;
  stages: Stage[];
  owner: DeliverableOwner | null;
  dependsOn: DependencyRef[];
  blockedBy: DependencyRef[];
  blocked: boolean;
  blocks: DependencyRef[];
  reviewState: ReviewState;
  createdAt: string;
  updatedAt: string;
}

export interface DeliverablesPage {
  limit: number;
  after: number | null;
  returned: number;
  total: number;
  nextAfter: number | null;
}

export interface YardDetail {
  yard: Yard;
  deliverables: Deliverable[];
  momentum: Momentum;
  deliverablesPage: DeliverablesPage;
  archivedDeliverables: Deliverable[];
  archivedDeliverablesTotal: number;
}

// ---------------------------------------------------------------------------
// Foundry: agents, runs, approvals
// ---------------------------------------------------------------------------

export type AgentMode =
  | 'draft-deliverable'
  | 'audit-deliverable'
  | 'transition-deliverable'
  | 'qa-test-plan'
  | 'security-risk-review'
  | 'documentation-draft';

/** OD-42: whether a task class runs on its own or always waits for a human decision. */
export type AutonomyLevel = 'autonomous' | 'approval_required';

export interface AutonomyTaskClass {
  mode: AgentMode;
  label: string;
  autonomy: AutonomyLevel;
  approvalKind: ApprovalKind | null;
  produces: string;
  rationale: string;
}

export type AgentKind = 'founder' | 'builder' | 'reviewer';

export type AgentSource = 'builtin' | 'catalog';
export type AgentReviewStatus = 'approved' | 'pending' | 'rejected';

export interface Agent {
  slug: string;
  name: string;
  kind: AgentKind;
  capabilities: string[];
  defaultMode: AgentMode;
  enabled: boolean;
  /** M3.4 (OD-43): registry version, declared tool scopes, origin and review status. */
  version: string;
  tools: string[];
  source: AgentSource;
  reviewStatus: AgentReviewStatus;
}

/** M3.4 (OD-43): an agent installed in one Yard with a pinned version and granted tool scopes. */
export interface AgentInstall {
  agentSlug: string;
  name: string;
  kind: AgentKind;
  defaultMode: AgentMode;
  version: string;
  currentVersion: string;
  outdated: boolean;
  tools: string[];
  installedBy: string | null;
  installedAt: string;
}

export interface AgentInstallResponse {
  install: AgentInstall;
  updated: boolean;
}

export type AgentRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type RunErrorCode =
  | 'provider_error'
  | 'invalid_output'
  | 'timeout'
  | 'cancelled'
  | 'worker_lost'
  | 'worker_shutdown'
  | 'yard_archived';

export interface AgentRun {
  id: string;
  yardId: string;
  deliverableId: string | null;
  agentSlug: string;
  /** M3.4: the installed agent version the run was queued under; null for runs created before migration 0011. */
  agentVersion: string | null;
  mode: AgentMode;
  provider: string;
  model: string;
  status: AgentRunStatus;
  input: Record<string, unknown>;
  /** M3.3 context record; null for runs created before migration 0010. */
  contextManifest: ContextManifest | null;
  output: Record<string, unknown> | null;
  error: string | null;
  errorCode: RunErrorCode | null;
  tokensIn: number | null;
  tokensOut: number | null;
  requestedBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export type RedactionKind = 'private_key' | 'bearer_token' | 'secret_assignment' | 'api_token' | 'email';

export type ContextSourceKind = 'yard' | 'deliverables' | 'deliverable' | 'evidence' | 'repository';

/** OD-44: one declared source a task class may send to a model provider. */
export interface ContextSourceDecl {
  kind: ContextSourceKind;
  label: string;
  fields: string[];
  scope: string;
  limit: number;
  versionedBy: string;
}

export interface ContextContract {
  mode: AgentMode;
  label: string;
  sources: ContextSourceDecl[];
  maxBytes: number;
}

export interface ContextSourceRecord {
  kind: ContextSourceKind;
  label: string;
  rows: number;
  bytes: number;
  truncated: boolean;
  refs: Array<{ id: string; version: number | string }>;
}

/** The record kept on every run: which sources and versions it used, its size, and its redactions. */
export interface ContextManifest {
  contractVersion: number;
  mode: AgentMode;
  sources: ContextSourceRecord[];
  contextBytes: number;
  maxContextBytes: number;
  promptBytes: number;
  redactions: Array<{ kind: RedactionKind; count: number }>;
}

export interface ContextContractsResponse {
  contractVersion: number;
  contracts: ContextContract[];
  isolated: string[];
  redactionRules: Array<{ kind: RedactionKind; label: string }>;
  provider: {
    name: string;
    model: string;
    sent: string;
    neverSent: string;
    retention: string;
    redaction: string;
  };
}

export interface DeliverableDraftProposal {
  title: string;
  contract: DeliverableContract;
  stages: Array<{ title: string }>;
}

export interface StatusTransitionProposal {
  from: DeliverableStatus;
  to: DeliverableStatus;
  rationale: string;
  deliverableTitle: string;
}

export interface DocumentDraftProposal {
  title: string;
  kind: DocumentKind;
  body: string;
  deliverableTitle: string;
}

export type ApprovalKind = 'deliverable_draft' | 'status_transition' | 'document_draft';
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
  /** OD-47: the one decider allowed to decide it while assigned; null means open to any eligible decider. */
  assignedTo: string | null;
  assignedBy: string | null;
  assignedAt: string | null;
  /** M3.6 (OD-5): the Document a `document_draft` approval created when it was applied. */
  documentId: string | null;
  createdAt: string;
}

export interface StartRunResponse {
  run: AgentRun;
  approval?: Approval;
  evidence?: Evidence;
  /** M3.5 (OD-46): the evaluation recorded with the run's terminal state. */
  evaluation?: AgentEvaluation;
}

// ---------------------------------------------------------------------------
// Foundry: routing and evaluation (M3.5, OD-45 / OD-46)
// ---------------------------------------------------------------------------

export type EvaluationOutcome = 'succeeded' | 'failed' | 'cancelled';
export type EvaluationVerdict = 'pass' | 'needs-work';
export type EvaluationReviewOutcome = 'pending' | 'applied' | 'rejected';

/** OD-46: one evaluation row per finished agent run, owned by the organization and the Yard. */
export interface AgentEvaluation {
  id: string;
  orgId: string;
  yardId: string;
  runId: string;
  deliverableId: string | null;
  agentSlug: string;
  agentVersion: string | null;
  mode: AgentMode;
  provider: string;
  model: string;
  evaluator: string;
  outcome: EvaluationOutcome;
  errorCode: RunErrorCode | null;
  verdict: EvaluationVerdict | null;
  gaps: number | null;
  previousVerdict: EvaluationVerdict | null;
  regression: boolean;
  regressionReason: string | null;
  approvalId: string | null;
  reviewOutcome: EvaluationReviewOutcome | null;
  tokensIn: number | null;
  tokensOut: number | null;
  createdAt: string;
}

export interface AgentEvaluationSummary {
  agentSlug: string;
  agentVersion: string | null;
  mode: AgentMode;
  evaluations: number;
  succeeded: number;
  failed: number;
  pass: number;
  needsWork: number;
  regressions: number;
  lastAt: string;
}

export interface EvaluationsResponse {
  evaluations: AgentEvaluation[];
  summary: AgentEvaluationSummary[];
}

/** OD-45: an approved provider in the catalog, with whether this deployment has it configured. */
export interface ProviderStatus {
  slug: string;
  label: string;
  kind: 'external' | 'stub';
  approved: boolean;
  configured: boolean;
  available: boolean;
  model: string | null;
  requires: string;
}

export interface RouteRule {
  mode: AgentMode;
  label: string;
  providers: string[];
}

export interface ProvidersResponse {
  providers: ProviderStatus[];
  routing: RouteRule[];
  active: string | null;
  defaultOrder: Record<AgentMode, string[]>;
}

export interface DecideApprovalResponse {
  approval: Approval;
  deliverable?: Deliverable;
  /** M3.6 (OD-5): the Document created when a `document_draft` approval is applied. */
  document?: Document;
  role: OrgRole;
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

export type EvidenceKind = 'github_repo' | 'ai_audit' | 'manual_signoff' | 'ai_test_plan' | 'ai_risk_review';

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
  requestedByUserId?: string;
  requestedByName?: string;
}

export interface ManualSignoffSummary {
  note: string;
  signedOffByUserId?: string;
  signedOffByName?: string;
  signedOffByRole?: OrgRole | string;
}

export interface TestPlanCase {
  title: string;
  steps: string[];
  expected: string;
}

/** M3.6 (OD-5): advisory QA test plan evidence produced by `qa-test-plan` runs. */
export interface AiTestPlanSummary {
  summary: string;
  cases: TestPlanCase[];
  model?: string;
  provider?: string;
  requestedByUserId?: string;
  requestedByName?: string;
}

export type SecurityRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface SecurityRiskFinding {
  title: string;
  severity: SecurityRiskLevel;
  detail: string;
  recommendation: string;
}

/** M3.6 (OD-5): advisory security and delivery risk evidence produced by `security-risk-review` runs. */
export interface AiRiskReviewSummary {
  risk: SecurityRiskLevel;
  summary: string;
  findings: SecurityRiskFinding[];
  model?: string;
  provider?: string;
  requestedByUserId?: string;
  requestedByName?: string;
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

export interface ManualSignoffResponse {
  evidence: Evidence;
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

export type OrgLogbookScope = 'all' | 'organization';

/** A Yard referenced by a page of the organization Logbook (OD-37). */
export interface LogbookYardRef {
  id: string;
  name: string;
  slug: string;
  status: YardStatus;
  archivedAt: string | null;
}

export interface OrgLogbookPage {
  events: LogbookEvent[];
  nextBefore: number | null;
  yards: LogbookYardRef[];
}

// ---------------------------------------------------------------------------
// Wardroom — Yard work objects (M2.3, OD-32–OD-35)
// ---------------------------------------------------------------------------

export type ThreadStatus = 'open' | 'resolved';

export interface Thread {
  id: string;
  yardId: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  title: string;
  body: string;
  status: ThreadStatus;
  createdBy: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  commentCount: number;
}

export interface ThreadComment {
  id: string;
  threadId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
}

export type DecisionStatus = 'active' | 'superseded';

export interface Decision {
  id: string;
  yardId: string;
  title: string;
  rationale: string;
  status: DecisionStatus;
  deliverableId: string | null;
  deliverableTitle: string | null;
  sourceThreadId: string | null;
  sourceThreadTitle: string | null;
  supersedesId: string | null;
  supersedesTitle: string | null;
  supersededById: string | null;
  supersededByTitle: string | null;
  createdBy: string;
  createdAt: string;
}

export interface ThreadDetail {
  thread: Thread;
  comments: ThreadComment[];
  decisions: Decision[];
}

export type DocumentKind = 'requirements' | 'architecture' | 'api' | 'runbook' | 'handover' | 'note';

export const DOCUMENT_KINDS: readonly DocumentKind[] = [
  'requirements',
  'architecture',
  'api',
  'runbook',
  'handover',
  'note',
];

export interface DocumentSummary {
  id: string;
  yardId: string;
  title: string;
  kind: DocumentKind;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Document extends DocumentSummary {
  body: string;
}

export interface DocumentVersionMeta {
  version: number;
  title: string;
  kind: DocumentKind;
  createdBy: string;
  createdAt: string;
}

export interface DocumentVersion extends DocumentVersionMeta {
  documentId: string;
  body: string;
}

export interface DocumentDetail {
  document: Document;
  versions: DocumentVersionMeta[];
}

export type ReviewStatus = 'requested' | 'approved' | 'changes_requested';
export type ReviewDecision = 'approved' | 'changes_requested';

export interface Review {
  id: string;
  yardId: string;
  title: string;
  summary: string;
  status: ReviewStatus;
  deliverableId: string | null;
  deliverableTitle: string | null;
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  commentCount: number;
}

export interface ReviewComment {
  id: string;
  reviewId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
}

export interface ReviewDetail {
  review: Review;
  comments: ReviewComment[];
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

// ---------------------------------------------------------------------------
// Notifications (M2.4 — OD-38)
// ---------------------------------------------------------------------------

export type NotificationType =
  | 'review.requested'
  | 'review.approved'
  | 'review.changes_requested'
  | 'review.comment_added'
  | 'thread.comment_added'
  | 'thread.resolved'
  | 'allocation.requested'
  | 'allocation.approved'
  | 'allocation.rejected';

export type NotificationSubjectType = 'review' | 'thread' | 'allocation_request';

/** One row of the signed-in user's private inbox. */
export interface NotificationItem {
  id: string;
  seq: number;
  orgId: string;
  yardId: string | null;
  yardName: string | null;
  type: NotificationType;
  subjectType: NotificationSubjectType;
  subjectId: string;
  title: string;
  actorUserId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListPage {
  notifications: NotificationItem[];
  unreadCount: number;
  nextBefore: number | null;
}

export interface NotificationReadAllResult {
  updated: number;
  unreadCount: number;
}

// ---------------------------------------------------------------------------
// Handovers (M2.5 — OD-39)
// ---------------------------------------------------------------------------

/** A member as frozen into a handover snapshot at generation time. */
export interface HandoverPerson {
  userId: string;
  name: string;
}

export interface HandoverEvidenceLink {
  evidenceId: string;
  deliverableId: string | null;
  kind: EvidenceKind;
  source: string;
  externalRef: string;
  url: string | null;
  observedAt: string;
}

export interface HandoverStage {
  id: string;
  title: string;
  completed: boolean;
  completedAt: string | null;
}

export interface HandoverDeliverable {
  id: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  owner: DeliverableOwner | null;
  contract: DeliverableContract;
  stages: HandoverStage[];
  progress: { completed: number; total: number };
  reviewState: ReviewState;
  blocked: boolean;
  dependsOn: DependencyRef[];
  blockedBy: DependencyRef[];
  evidence: HandoverEvidenceLink[];
  updatedAt: string;
}

export interface HandoverDecision {
  id: string;
  title: string;
  rationale: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  sourceThreadId: string | null;
  sourceThreadTitle: string | null;
  createdBy: HandoverPerson | null;
  createdAt: string;
}

export interface HandoverThread {
  id: string;
  title: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  createdBy: HandoverPerson | null;
  commentCount: number;
  createdAt: string;
}

export interface HandoverReview {
  id: string;
  title: string;
  summary: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  requestedBy: HandoverPerson | null;
  createdAt: string;
}

export interface HandoverDocument {
  id: string;
  title: string;
  kind: DocumentKind;
  version: number;
  updatedBy: HandoverPerson | null;
  updatedAt: string;
}

export interface HandoverCounts {
  deliverables: number;
  deliverablesByStatus: Record<DeliverableStatus, number>;
  archivedDeliverables: number;
  evidence: number;
  activeDecisions: number;
  openThreads: number;
  requestedReviews: number;
  documents: number;
  logbookEvents: number;
}

export interface HandoverLogbookCursor {
  eventCount: number;
  latestEventId: number | null;
  latestEventAt: string | null;
}

export interface HandoverTruncated {
  deliverables: boolean;
  evidence: boolean;
  decisions: boolean;
  threads: boolean;
  reviews: boolean;
  documents: boolean;
}

export interface HandoverSnapshot {
  yard: {
    id: string;
    name: string;
    slug: string;
    productBrief: string;
    status: YardStatus;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  momentum: Momentum;
  counts: HandoverCounts;
  deliverables: HandoverDeliverable[];
  evidence: HandoverEvidenceLink[];
  decisions: HandoverDecision[];
  threads: HandoverThread[];
  reviews: HandoverReview[];
  documents: HandoverDocument[];
  logbook: HandoverLogbookCursor;
  truncated: HandoverTruncated;
}

/** List row — the snapshot is fetched on demand for the detail view. */
export interface HandoverSummary {
  id: string;
  yardId: string;
  note: string;
  generatedBy: string;
  generatedByName: string;
  createdAt: string;
  counts: HandoverCounts;
  logbook: HandoverLogbookCursor;
}

export interface Handover extends HandoverSummary {
  snapshot: HandoverSnapshot;
}

// ---------------------------------------------------------------------------
// Allocation (M2.6 — OD-36)
// ---------------------------------------------------------------------------

export type AllocationScope = 'yard' | 'member' | 'agent';
export const ALLOCATION_SCOPES: readonly AllocationScope[] = ['yard', 'member', 'agent'];

export type AllocationRequestStatus = 'pending' | 'approved' | 'rejected';

/** The current UTC calendar month that usage is summed over. */
export interface AllocationPeriod {
  start: string;
  end: string;
}

export interface UsageBucket {
  tokensIn: number;
  tokensOut: number;
  tokens: number;
  runs: number;
}

export interface MemberUsage extends UsageBucket {
  userId: string;
  name: string;
}

export interface AgentUsage extends UsageBucket {
  agentSlug: string;
  agentName: string;
}

/** Succeeded runs in the period — a resource signal, never a score. */
export interface AllocationUsage extends UsageBucket {
  byMember: MemberUsage[];
  byAgent: AgentUsage[];
}

export interface Allocation {
  id: string;
  yardId: string;
  scope: AllocationScope;
  userId: string | null;
  userName: string | null;
  agentSlug: string | null;
  agentName: string | null;
  limitTokens: number;
  usedTokens: number;
  remainingTokens: number;
  setBy: string;
  setByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AllocationState {
  period: AllocationPeriod;
  usage: AllocationUsage;
  allocations: Allocation[];
}

export interface AllocationRequest {
  id: string;
  yardId: string;
  scope: AllocationScope;
  userId: string | null;
  userName: string | null;
  agentSlug: string | null;
  agentName: string | null;
  requestedTokens: number;
  currentLimitTokens: number | null;
  reason: string;
  status: AllocationRequestStatus;
  requestedBy: string;
  requestedByName: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export type SetAllocationInput =
  | { scope: 'yard'; limitTokens: number }
  | { scope: 'member'; userId: string; limitTokens: number }
  | { scope: 'agent'; agentSlug: string; limitTokens: number };

export type CreateAllocationRequestInput =
  | { scope: 'yard'; requestedTokens: number; reason: string }
  | { scope: 'member'; userId: string; requestedTokens: number; reason: string }
  | { scope: 'agent'; agentSlug: string; requestedTokens: number; reason: string };

// ---------------------------------------------------------------------------
// Slipway — repository connection and read context (M4.1; OD-49, OD-50, OD-56, OD-58)
// ---------------------------------------------------------------------------

export interface RepositoryCommit {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string | null;
  url: string | null;
}

export interface RepositoryConnectionFile {
  path: string;
  sha: string | null;
  bytes: number;
  truncated: boolean;
}

export interface RepositoryUnreadFile {
  path: string;
  status: string;
  message: string;
}

export interface RepositoryConnection {
  id: string;
  orgId: string;
  yardId: string;
  provider: 'github';
  repo: string;
  htmlUrl: string;
  defaultBranch: string;
  isPrivate: boolean;
  status: 'connected' | 'disconnected';
  paths: string[];
  ref: string;
  refKind: 'commit';
  commit: RepositoryCommit | null;
  snapshotAt: string;
  files: RepositoryConnectionFile[];
  missing: string[];
  unread: RepositoryUnreadFile[];
  omitted: string[];
  totalBytes: number;
  connectedBy: string | null;
  connectedByName: string | null;
  connectedAt: string;
  disconnectedBy: string | null;
  disconnectedByName: string | null;
  disconnectedAt: string | null;
}

export interface RepositorySnapshotFile {
  path: string;
  sha: string | null;
  bytes: number;
  truncated: boolean;
  content: string;
}

export interface RepositoryReadContext {
  connectionId: string;
  provider: 'github';
  repo: string;
  htmlUrl: string;
  ref: string;
  refKind: 'commit';
  commit: RepositoryCommit | null;
  pinnedAt: string;
  isPrivate: boolean;
  files: RepositorySnapshotFile[];
  missing: string[];
  unread: RepositoryUnreadFile[];
  omitted: string[];
  bytes: number;
}

export interface RepositoryResponse {
  connection: RepositoryConnection | null;
}

export interface RepositoryContextResponse {
  context: RepositoryReadContext;
}

export interface ConnectRepositoryInput {
  repo: string;
  paths?: string[];
}
