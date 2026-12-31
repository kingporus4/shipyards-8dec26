import { getCsrfToken } from './session.ts';
import type {
  AddMemberResponse,
  Agent,
  AgentInstallResponse,
  AgentInstall,
  AgentMode,
  Allocation,
  AllocationRequest,
  AllocationRequestStatus,
  AllocationState,
  AgentRun,
  Approval,
  AuthResponse,
  ConnectRepositoryInput,
  ContextContractsResponse,
  CreateAllocationRequestInput,
  DecideApprovalResponse,
  Decision,
  EvaluationsResponse,
  DecisionStatus,
  Deliverable,
  DeliverableContract,
  Document,
  DocumentDetail,
  DocumentKind,
  DocumentSummary,
  DocumentVersion,
  GitHubCheckResponse,
  Handover,
  HandoverSummary,
  HealthResponse,
  LogbookPage,
  ManualSignoffResponse,
  MeResponse,
  Member,
  MembersResponse,
  MetaResponse,
  NotificationItem,
  NotificationListPage,
  NotificationReadAllResult,
  OrganizationResponse,
  OrgLogbookPage,
  OrgLogbookScope,
  OrgRole,
  ProvidersResponse,
  RepositoryContextResponse,
  RepositoryResponse,
  Review,
  ReviewComment,
  ReviewDecision,
  ReviewDetail,
  ReviewStatus,
  SetAllocationInput,
  Stage,
  StartRunResponse,
  Thread,
  ThreadComment,
  ThreadDetail,
  ThreadStatus,
  Yard,
  YardDetail,
  YardWithMomentum,
} from './types.ts';

/**
 * Error thrown by every API call. `status` is 0 for transport failures so the
 * UI can tell "server said no" apart from "server unreachable".
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId: string | null;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId ?? null;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof Error) return new ApiError(0, 'client_error', err.message);
  return new ApiError(0, 'client_error', 'Something went wrong.');
}

export function errorMessage(err: unknown): string {
  return toApiError(err).message;
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

/** AuthProvider registers here so an expired session anywhere signs the user out. */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  onUnauthorized = fn;
}

type ForbiddenHandler = () => void;
let onForbidden: ForbiddenHandler | null = null;

/** AuthProvider registers here so a 403 refreshes server-authoritative org roles. */
export function setForbiddenHandler(fn: ForbiddenHandler | null): void {
  onForbidden = fn;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  /** Login/register and the boot /me probe handle 401 locally without triggering sign-out redirect. */
  skipAuthHandler?: boolean;
}

const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function request<T>(url: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };

  if (!SAFE_METHODS.has(method)) {
    const csrf = getCsrfToken();
    if (csrf) headers[CSRF_HEADER] = csrf;
  }

  let payload: string | undefined;
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: payload,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(
      0,
      'network_error',
      'Could not reach the ShipYards platform. Check that the server is running, then try again.'
    );
  }

  const requestId = res.headers.get('x-request-id');
  if (res.status === 204) return undefined as T;

  const parsed: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const env = (parsed as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    const error = new ApiError(
      res.status,
      env?.code ?? 'http_error',
      env?.message ?? `Request failed with status ${res.status}.`,
      env?.details,
      requestId
    );
    if (res.status === 401 && !opts.skipAuthHandler) onUnauthorized?.();
    if (res.status === 403 && !opts.skipAuthHandler) onForbidden?.();
    throw error;
  }
  return parsed as T;
}

const v1 = <T>(path: string, opts?: RequestOptions) => request<T>(`/api/v1${path}`, opts);

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface CreateYardInput {
  name: string;
  slug?: string;
  productBrief?: string;
}

export interface CreateDeliverableInput {
  title: string;
  contract?: Partial<DeliverableContract>;
  stages?: Array<{ title: string }>;
}

export interface UpdateDeliverableInput {
  title?: string;
  contract?: Partial<DeliverableContract>;
}

export interface UpdateYardInput {
  name?: string;
  productBrief?: string;
}

export interface StartRunInput {
  mode: AgentMode;
  agentSlug?: string;
  prompt?: string;
  deliverableId?: string;
}

function query(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const api = {
  // Ops (unauthenticated)
  health: () => request<HealthResponse>('/api/health'),
  meta: () => v1<MetaResponse>('/meta'),


  // Helm (cookie session + X-CSRF-Token on mutations)
  register: (body: RegisterInput) =>
    v1<AuthResponse>('/auth/register', { method: 'POST', body, skipAuthHandler: true }),
  login: (body: { email: string; password: string }) =>
    v1<AuthResponse>('/auth/login', { method: 'POST', body, skipAuthHandler: true }),
  logout: () => v1<{ ok: true }>('/auth/logout', { method: 'POST' }),
  me: (opts?: { skipAuthHandler?: boolean }) => v1<MeResponse>('/me', opts),
  createOrg: (body: { name: string; slug: string }) =>
    v1<OrganizationResponse>('/orgs', { method: 'POST', body }),
  listMembers: (orgId: string) => v1<MembersResponse>(`/orgs/${orgId}/members`),
  addMember: (orgId: string, body: { email: string; role: OrgRole }) =>
    v1<AddMemberResponse>(`/orgs/${orgId}/members`, { method: 'POST', body }),

  // Keel
  listYards: (orgId: string, opts?: { includeArchived?: boolean }) =>
    v1<{ yards: YardWithMomentum[] }>(
      `/orgs/${orgId}/yards${opts?.includeArchived ? '?includeArchived=true' : ''}`
    ),
  createYard: (orgId: string, body: CreateYardInput) =>
    v1<{ yard: Yard }>(`/orgs/${orgId}/yards`, { method: 'POST', body }),
  yardDetail: (yardId: string, opts?: { limit?: number; after?: number | null }) =>
    v1<YardDetail>(`/yards/${yardId}${query({ limit: opts?.limit, after: opts?.after ?? undefined })}`),
  updateYard: (yardId: string, expectedVersion: number, patch: UpdateYardInput) =>
    v1<{ yard: Yard }>(`/yards/${yardId}`, {
      method: 'PATCH',
      body: patch,
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  changeYardStatus: (yardId: string, to: string, expectedVersion?: number) =>
    v1<{ yard: Yard }>(`/yards/${yardId}/status`, {
      method: 'POST',
      body: expectedVersion ? { to, expectedVersion } : { to },
    }),
  archiveYard: (yardId: string, expectedVersion?: number) =>
    v1<{ yard: Yard }>(`/yards/${yardId}/archive`, {
      method: 'POST',
      body: expectedVersion ? { expectedVersion } : {},
    }),
  restoreYard: (yardId: string, expectedVersion?: number) =>
    v1<{ yard: Yard }>(`/yards/${yardId}/restore`, {
      method: 'POST',
      body: expectedVersion ? { expectedVersion } : {},
    }),
  createDeliverable: (yardId: string, body: CreateDeliverableInput) =>
    v1<{ deliverable: Deliverable }>(`/yards/${yardId}/deliverables`, { method: 'POST', body }),
  updateDeliverable: (deliverableId: string, expectedVersion: number, patch: UpdateDeliverableInput) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}`, {
      method: 'PATCH',
      body: patch,
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  changeDeliverableStatus: (deliverableId: string, to: string, expectedVersion?: number) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/status`, {
      method: 'POST',
      body: expectedVersion ? { to, expectedVersion } : { to },
    }),
  setStageCompleted: (stageId: string, completed: boolean) =>
    v1<{ stage: Stage }>(`/stages/${stageId}/complete`, { method: 'POST', body: { completed } }),
  archiveDeliverable: (deliverableId: string, expectedVersion?: number) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/archive`, {
      method: 'POST',
      body: expectedVersion ? { expectedVersion } : {},
    }),
  restoreDeliverable: (deliverableId: string, expectedVersion?: number) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/restore`, {
      method: 'POST',
      body: expectedVersion ? { expectedVersion } : {},
    }),
  setDeliverableOwner: (deliverableId: string, expectedVersion: number, ownerUserId: string | null) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/owner`, {
      method: 'PUT',
      body: { ownerUserId },
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  addStage: (deliverableId: string, expectedVersion: number, title: string) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/stages`, {
      method: 'POST',
      body: { title },
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  renameStage: (deliverableId: string, stageId: string, expectedVersion: number, title: string) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/stages/${stageId}`, {
      method: 'PATCH',
      body: { title },
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  removeStage: (deliverableId: string, stageId: string, expectedVersion: number) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/stages/${stageId}`, {
      method: 'DELETE',
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  reorderStages: (deliverableId: string, expectedVersion: number, stageIds: string[]) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/stages/order`, {
      method: 'PUT',
      body: { stageIds },
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  addDependency: (deliverableId: string, expectedVersion: number, dependsOnId: string) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/dependencies`, {
      method: 'POST',
      body: { dependsOnId },
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  removeDependency: (deliverableId: string, dependsOnId: string, expectedVersion: number) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/dependencies/${dependsOnId}`, {
      method: 'DELETE',
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),

  // Foundry
  listAgents: () => v1<{ agents: Agent[] }>('/agents'),
  listAutonomy: () => v1<{ taskClasses: import('./types.ts').AutonomyTaskClass[] }>('/autonomy'),
  getContextContracts: () => v1<ContextContractsResponse>('/context-contracts'),
  startAgentRun: (yardId: string, body: StartRunInput) =>
    v1<StartRunResponse>(`/yards/${yardId}/agent-runs`, { method: 'POST', body }),
  getAgentRun: (runId: string) => v1<StartRunResponse>(`/agent-runs/${runId}`),
  cancelAgentRun: (runId: string) => v1<{ run: AgentRun }>(`/agent-runs/${runId}/cancel`, { method: 'POST' }),
  listAgentRuns: (yardId: string) => v1<{ runs: AgentRun[] }>(`/yards/${yardId}/agent-runs`),
  listAgentInstalls: (yardId: string) => v1<{ installs: AgentInstall[] }>(`/yards/${yardId}/agent-installs`),
  listProviders: () => v1<ProvidersResponse>('/providers'),
  listEvaluations: (
    orgId: string,
    filter?: { yardId?: string; agentSlug?: string; mode?: AgentMode; regressions?: boolean; limit?: number }
  ) =>
    v1<EvaluationsResponse>(
      `/orgs/${orgId}/evaluations${query({
        yardId: filter?.yardId,
        agentSlug: filter?.agentSlug,
        mode: filter?.mode,
        regressions: filter?.regressions ? 'true' : undefined,
        limit: filter?.limit,
      })}`
    ),
  installAgent: (yardId: string, body: { agentSlug: string; tools?: string[] }) =>
    v1<AgentInstallResponse>(`/yards/${yardId}/agent-installs`, { method: 'POST', body }),
  uninstallAgent: (yardId: string, agentSlug: string) =>
    v1<{ removed: { agentSlug: string; version: string } }>(
      `/yards/${yardId}/agent-installs/${encodeURIComponent(agentSlug)}`,
      { method: 'DELETE' }
    ),
  getRepository: (yardId: string) => v1<RepositoryResponse>(`/yards/${yardId}/repository`),
  getRepositoryContext: (yardId: string) => v1<RepositoryContextResponse>(`/yards/${yardId}/repository/context`),
  connectRepository: (yardId: string, body: ConnectRepositoryInput) =>
    v1<RepositoryResponse>(`/yards/${yardId}/repository`, { method: 'POST', body }),
  disconnectRepository: (yardId: string) =>
    v1<RepositoryResponse>(`/yards/${yardId}/repository`, { method: 'DELETE' }),
  listApprovals: (orgId: string, filter?: { yardId?: string; status?: string; assignedTo?: string }) =>
    v1<{ approvals: Approval[] }>(
      `/orgs/${orgId}/approvals${query({ yardId: filter?.yardId, status: filter?.status, assignedTo: filter?.assignedTo })}`
    ),
  decideApproval: (approvalId: string, body: { decision: 'approved' | 'rejected'; note?: string }) =>
    v1<DecideApprovalResponse>(`/approvals/${approvalId}/decide`, { method: 'POST', body }),
  assignApproval: (approvalId: string, assigneeId: string | null) =>
    v1<{ approval: Approval }>(`/approvals/${approvalId}/assign`, { method: 'POST', body: { assigneeId } }),

  // Evidence
  githubCheck: (yardId: string, repo: string) =>
    v1<GitHubCheckResponse>(`/yards/${yardId}/evidence/github-check`, { method: 'POST', body: { repo } }),
  manualSignoff: (yardId: string, body: { deliverableId: string; note: string }) =>
    v1<ManualSignoffResponse>(`/yards/${yardId}/evidence/manual-signoff`, { method: 'POST', body }),
  listEvidence: (yardId: string) =>
    v1<{ evidence: import('./types.ts').Evidence[] }>(`/yards/${yardId}/evidence`),

  // Logbook
  listLogbook: (yardId: string, opts?: { limit?: number; before?: number | null }) =>
    v1<LogbookPage>(`/yards/${yardId}/logbook${query({ limit: opts?.limit, before: opts?.before ?? undefined })}`),
  listOrgLogbook: (orgId: string, opts?: { limit?: number; before?: number | null; scope?: OrgLogbookScope }) =>
    v1<OrgLogbookPage>(
      `/orgs/${orgId}/logbook${query({
        limit: opts?.limit,
        before: opts?.before ?? undefined,
        scope: opts?.scope === 'organization' ? 'organization' : undefined,
      })}`
    ),

  // Wardroom — threads
  listThreads: (yardId: string, opts?: { limit?: number; status?: ThreadStatus; deliverableId?: string }) =>
    v1<{ threads: Thread[] }>(
      `/yards/${yardId}/threads${query({ limit: opts?.limit, status: opts?.status, deliverableId: opts?.deliverableId })}`
    ),
  createThread: (yardId: string, body: { title: string; body: string; deliverableId?: string | null }) =>
    v1<{ thread: Thread }>(`/yards/${yardId}/threads`, { method: 'POST', body }),
  threadDetail: (threadId: string) => v1<ThreadDetail>(`/threads/${threadId}`),
  addThreadComment: (threadId: string, body: { body: string }) =>
    v1<{ comment: ThreadComment }>(`/threads/${threadId}/comments`, { method: 'POST', body }),
  resolveThread: (threadId: string) => v1<{ thread: Thread }>(`/threads/${threadId}/resolve`, { method: 'POST' }),
  reopenThread: (threadId: string) => v1<{ thread: Thread }>(`/threads/${threadId}/reopen`, { method: 'POST' }),

  // Wardroom — documents
  listDocuments: (yardId: string, opts?: { limit?: number; kind?: DocumentKind }) =>
    v1<{ documents: DocumentSummary[] }>(`/yards/${yardId}/documents${query({ limit: opts?.limit, kind: opts?.kind })}`),
  createDocument: (yardId: string, body: { title: string; kind: DocumentKind; body: string }) =>
    v1<{ document: Document }>(`/yards/${yardId}/documents`, { method: 'POST', body }),
  documentDetail: (documentId: string) => v1<DocumentDetail>(`/documents/${documentId}`),
  documentVersion: (documentId: string, version: number) =>
    v1<{ version: DocumentVersion }>(`/documents/${documentId}/versions/${version}`),
  updateDocument: (
    documentId: string,
    expectedVersion: number,
    patch: { title?: string; kind?: DocumentKind; body?: string }
  ) =>
    v1<{ document: Document }>(`/documents/${documentId}`, {
      method: 'PATCH',
      body: patch,
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),

  // Wardroom — decisions
  listDecisions: (yardId: string, opts?: { limit?: number; status?: DecisionStatus; deliverableId?: string }) =>
    v1<{ decisions: Decision[] }>(
      `/yards/${yardId}/decisions${query({ limit: opts?.limit, status: opts?.status, deliverableId: opts?.deliverableId })}`
    ),
  recordDecision: (
    yardId: string,
    body: {
      title: string;
      rationale: string;
      deliverableId?: string | null;
      threadId?: string | null;
      supersedesId?: string | null;
    }
  ) => v1<{ decision: Decision }>(`/yards/${yardId}/decisions`, { method: 'POST', body }),

  // Wardroom — reviews
  listReviews: (yardId: string, opts?: { limit?: number; status?: ReviewStatus; deliverableId?: string }) =>
    v1<{ reviews: Review[] }>(
      `/yards/${yardId}/reviews${query({ limit: opts?.limit, status: opts?.status, deliverableId: opts?.deliverableId })}`
    ),
  createReview: (yardId: string, body: { title: string; summary?: string; deliverableId?: string | null }) =>
    v1<{ review: Review }>(`/yards/${yardId}/reviews`, { method: 'POST', body }),
  reviewDetail: (reviewId: string) => v1<ReviewDetail>(`/reviews/${reviewId}`),
  addReviewComment: (reviewId: string, body: { body: string }) =>
    v1<{ comment: ReviewComment }>(`/reviews/${reviewId}/comments`, { method: 'POST', body }),
  decideReview: (reviewId: string, body: { decision: ReviewDecision; note?: string }) =>
    v1<{ review: Review }>(`/reviews/${reviewId}/decision`, { method: 'POST', body }),

  // Notifications (M2.4 — in-app inbox + SSE streams)
  listNotifications: (opts?: { orgId?: string; unread?: boolean; limit?: number; before?: number | null }) =>
    v1<NotificationListPage>(
      `/notifications${query({
        orgId: opts?.orgId,
        unread: opts?.unread ? 'true' : undefined,
        limit: opts?.limit,
        before: opts?.before ?? undefined,
      })}`
    ),
  markNotificationRead: (notificationId: string) =>
    v1<{ notification: NotificationItem }>(`/notifications/${notificationId}/read`, { method: 'POST' }),
  markAllNotificationsRead: (orgId?: string) =>
    v1<NotificationReadAllResult>('/notifications/read-all', { method: 'POST', body: orgId ? { orgId } : {} }),
  notificationStreamUrl: () => '/api/v1/notifications/stream',
  yardStreamUrl: (yardId: string) => `/api/v1/yards/${yardId}/stream`,

  // Handovers (M2.5 — OD-39)
  listHandovers: (yardId: string, opts?: { limit?: number }) =>
    v1<{ handovers: HandoverSummary[] }>(`/yards/${yardId}/handovers${query({ limit: opts?.limit })}`),
  createHandover: (yardId: string, body: { note?: string } = {}) =>
    v1<{ handover: Handover }>(`/yards/${yardId}/handovers`, { method: 'POST', body }),
  handoverDetail: (handoverId: string) => v1<{ handover: Handover }>(`/handovers/${handoverId}`),

  // Allocation (M2.6 — OD-36)
  getAllocationState: (yardId: string) => v1<AllocationState>(`/yards/${yardId}/allocations`),
  setAllocation: (yardId: string, body: SetAllocationInput) =>
    v1<{ allocation: Allocation; created: boolean }>(`/yards/${yardId}/allocations`, { method: 'PUT', body }),
  removeAllocation: (yardId: string, allocationId: string) =>
    v1<{ removed: true }>(`/yards/${yardId}/allocations/${allocationId}`, { method: 'DELETE' }),
  listAllocationRequests: (yardId: string, opts?: { status?: AllocationRequestStatus; limit?: number }) =>
    v1<{ requests: AllocationRequest[] }>(
      `/yards/${yardId}/allocation-requests${query({ status: opts?.status, limit: opts?.limit })}`
    ),
  createAllocationRequest: (yardId: string, body: CreateAllocationRequestInput) =>
    v1<{ request: AllocationRequest }>(`/yards/${yardId}/allocation-requests`, { method: 'POST', body }),
  decideAllocationRequest: (requestId: string, body: { decision: 'approved' | 'rejected'; note?: string }) =>
    v1<{ request: AllocationRequest; allocation: Allocation | null }>(
      `/allocation-requests/${requestId}/decide`,
      { method: 'POST', body }
    ),
};

export type { Member };
