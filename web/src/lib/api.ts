import type {
  AddMemberResponse,
  Agent,
  AgentMode,
  AgentRun,
  Approval,
  AuthResponse,
  DecideApprovalResponse,
  Deliverable,
  DeliverableContract,
  GitHubCheckResponse,
  HealthResponse,
  LogbookPage,
  MeResponse,
  Member,
  MembersResponse,
  MetaResponse,
  OrganizationResponse,
  OrgRole,
  Stage,
  StartRunResponse,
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

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
  /** Login/register answer 401 for bad credentials — that must not sign anyone out. */
  skipAuthHandler?: boolean;
}

async function request<T>(url: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let payload: string | undefined;
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(url, { method: opts.method ?? 'GET', headers, body: payload });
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

  // Helm
  register: (body: RegisterInput) =>
    v1<AuthResponse>('/auth/register', { method: 'POST', body, skipAuthHandler: true }),
  login: (body: { email: string; password: string }) =>
    v1<AuthResponse>('/auth/login', { method: 'POST', body, skipAuthHandler: true }),
  logout: (token: string) => v1<{ ok: true }>('/auth/logout', { method: 'POST', token }),
  me: (token: string) => v1<MeResponse>('/me', { token }),
  createOrg: (token: string, body: { name: string; slug: string }) =>
    v1<OrganizationResponse>('/orgs', { method: 'POST', token, body }),
  listMembers: (token: string, orgId: string) =>
    v1<MembersResponse>(`/orgs/${orgId}/members`, { token }),
  addMember: (token: string, orgId: string, body: { email: string; role: OrgRole }) =>
    v1<AddMemberResponse>(`/orgs/${orgId}/members`, { method: 'POST', token, body }),

  // Keel
  listYards: (token: string, orgId: string) =>
    v1<{ yards: YardWithMomentum[] }>(`/orgs/${orgId}/yards`, { token }),
  createYard: (token: string, orgId: string, body: CreateYardInput) =>
    v1<{ yard: Yard }>(`/orgs/${orgId}/yards`, { method: 'POST', token, body }),
  yardDetail: (token: string, yardId: string) => v1<YardDetail>(`/yards/${yardId}`, { token }),
  createDeliverable: (token: string, yardId: string, body: CreateDeliverableInput) =>
    v1<{ deliverable: Deliverable }>(`/yards/${yardId}/deliverables`, { method: 'POST', token, body }),
  updateDeliverable: (token: string, deliverableId: string, expectedVersion: number, patch: UpdateDeliverableInput) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}`, {
      method: 'PATCH',
      token,
      body: patch,
      headers: { 'if-match': `"v${expectedVersion}"` },
    }),
  changeDeliverableStatus: (token: string, deliverableId: string, to: string, expectedVersion?: number) =>
    v1<{ deliverable: Deliverable }>(`/deliverables/${deliverableId}/status`, {
      method: 'POST',
      token,
      body: expectedVersion ? { to, expectedVersion } : { to },
    }),
  setStageCompleted: (token: string, stageId: string, completed: boolean) =>
    v1<{ stage: Stage }>(`/stages/${stageId}/complete`, { method: 'POST', token, body: { completed } }),

  // Foundry
  listAgents: (token: string) => v1<{ agents: Agent[] }>('/agents', { token }),
  startAgentRun: (token: string, yardId: string, body: StartRunInput) =>
    v1<StartRunResponse>(`/yards/${yardId}/agent-runs`, { method: 'POST', token, body }),
  listAgentRuns: (token: string, yardId: string) =>
    v1<{ runs: AgentRun[] }>(`/yards/${yardId}/agent-runs`, { token }),
  listApprovals: (token: string, orgId: string, filter?: { yardId?: string; status?: string }) =>
    v1<{ approvals: Approval[] }>(`/orgs/${orgId}/approvals${query({ yardId: filter?.yardId, status: filter?.status })}`, {
      token,
    }),
  decideApproval: (token: string, approvalId: string, body: { decision: 'approved' | 'rejected'; note?: string }) =>
    v1<DecideApprovalResponse>(`/approvals/${approvalId}/decide`, { method: 'POST', token, body }),

  // Evidence
  githubCheck: (token: string, yardId: string, repo: string) =>
    v1<GitHubCheckResponse>(`/yards/${yardId}/evidence/github-check`, { method: 'POST', token, body: { repo } }),
  listEvidence: (token: string, yardId: string) =>
    v1<{ evidence: import('./types.ts').Evidence[] }>(`/yards/${yardId}/evidence`, { token }),

  // Logbook
  listLogbook: (token: string, yardId: string, opts?: { limit?: number; before?: number | null }) =>
    v1<LogbookPage>(`/yards/${yardId}/logbook${query({ limit: opts?.limit, before: opts?.before ?? undefined })}`, {
      token,
    }),
};

export type { Member };
