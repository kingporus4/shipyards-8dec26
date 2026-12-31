import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import type { Config } from '../src/config.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import type { AppDeps } from '../src/deps.ts';
import { createGitHubClient, type GitHubClient } from '../src/modules/evidence/github.ts';
import { StubProvider, type AiProvider } from '../src/modules/foundry/provider.ts';
import { createProviderRouter, singleProviderRouter } from '../src/modules/foundry/routing.ts';
import { RunWorker } from '../src/modules/foundry/worker.ts';

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://shipyards:shipyards@127.0.0.1:54329/shipyards_test';

export interface ApiResponse<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export interface TestApp {
  baseUrl: string;
  pool: pg.Pool;
  deps: AppDeps;
  close(): Promise<void>;
  api<T = any>(
    method: string,
    path: string,
    opts?: { token?: string; body?: unknown; headers?: Record<string, string> }
  ): Promise<ApiResponse<T>>;
  register(name: string): Promise<{ token: string; userId: string; email: string; name: string }>;
  createOrg(token: string, slug?: string): Promise<{ id: string; slug: string; name: string }>;
  createYard(
    token: string,
    orgId: string,
    name?: string
  ): Promise<{
    id: string;
    slug: string;
    name: string;
    status: string;
    version: number;
    archivedAt: string | null;
    [key: string]: unknown;
  }>;
  addMember(ownerToken: string, orgId: string, email: string, role: string): Promise<ApiResponse>;
}

let counter = 0;
const unique = (name: string) => `${name}-${++counter}`;

export function makeFakeGitHub(): GitHubClient {
  return createGitHubClient({
    token: null,
    fetchImpl: (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/repos/vercel/next.js/commits?per_page=1')) {
        return new Response(
          JSON.stringify([
            {
              sha: 'abcdef1234567890abcdef1234567890abcdef12',
              html_url: 'https://github.com/vercel/next.js/commit/abcdef1',
              commit: {
                message: 'Fix router cache invalidation\n\nLong description here',
                author: { name: 'Jane Dev', date: '2026-12-20T10:00:00Z' },
              },
              author: { login: 'janedev' },
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.endsWith('/repos/vercel/next.js')) {
        return new Response(
          JSON.stringify({
            full_name: 'vercel/next.js',
            html_url: 'https://github.com/vercel/next.js',
            default_branch: 'canary',
            stargazers_count: 130000,
            open_issues_count: 2500,
            private: false,
            pushed_at: '2026-12-26T09:00:00Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.endsWith('/repos/acme/private-thing')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }) as typeof fetch,
  });
}

export async function setupTestApp(overrides?: {
  /** One provider wrapped as a single-provider router (every mode routes to it). */
  ai?: AiProvider;
  /** Providers keyed by catalog slug, injected in place of the real Gemini/OpenAI clients. */
  providers?: Record<string, AiProvider>;
  github?: GitHubClient;
  config?: Partial<Config>;
  /** Default true. Set false to keep existing rows (e.g. a crash-recovery restart over the same database). */
  truncate?: boolean;
}): Promise<TestApp> {
  const config: Config = {
    port: 0,
    databaseUrl: TEST_DB_URL,
    sessionTtlDays: 30,
    cookieSecure: 'auto',
    aiProvider: 'stub',
    geminiApiKey: null,
    geminiModel: 'gemini-3.1-flash-lite',
    openaiApiKey: null,
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    aiRouting: {},
    githubToken: null,
    authRateLimitPerMin: 10_000,
    aiRateLimitPerMin: 10_000,
    logRequests: false,
    dbPoolMax: 10,
    runWorker: true,
    runWorkerPollMs: 200,
    runWorkerConcurrency: 4,
    aiRunTimeoutMs: 60_000,
    aiStubDelayMs: 0,
    ...overrides?.config,
  };
  const pool = createPool(TEST_DB_URL, 10);
  await migrate(pool);
  if (overrides?.truncate !== false) {
    await pool.query(
      `TRUNCATE TABLE idempotency_keys, notifications, handovers, allocation_requests, allocations, events, evidence, approvals, agent_evaluations, agent_runs, deliverable_dependencies,
         stages, deliverables, thread_comments, threads, document_versions, documents,
         review_comments, reviews, decisions,
         yards, memberships, sessions, organizations, users RESTART IDENTITY CASCADE`
    );
  }
  await pool.query('UPDATE agents SET enabled = true');

  const ai = overrides?.ai
    ? singleProviderRouter(overrides.ai)
    : createProviderRouter(config, { providerOverrides: overrides?.providers });
  const worker = new RunWorker({
    pool,
    ai,
    pollMs: config.runWorkerPollMs,
    concurrency: config.runWorkerConcurrency,
    timeoutMs: config.aiRunTimeoutMs,
    log: () => undefined,
  });
  const deps: AppDeps = {
    pool,
    config,
    ai,
    github: overrides?.github ?? makeFakeGitHub(),
    worker,
  };
  const server: Server = createApp(deps).listen(0);
  await once(server, 'listening');
  if (config.runWorker) await worker.start();
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api<T = any>(
    method: string,
    path: string,
    opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
  ): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: res.status, body: body as T, headers: res.headers };
  }

  async function register(name: string): Promise<{ token: string; userId: string; email: string; name: string }> {
    const email = `${unique(name)}@test.local`;
    const res = await api('POST', '/api/v1/auth/register', {
      body: { email, name, password: 'password-1234' },
    });
    if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
    return { token: res.body.token, userId: res.body.user.id, email, name: res.body.user.name };
  }

  async function createOrg(token: string, slug?: string) {
    const s = slug ?? unique('org');
    const res = await api('POST', '/api/v1/orgs', { token, body: { name: `Org ${s}`, slug: s } });
    if (res.status !== 201) throw new Error(`createOrg failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.organization;
  }

  async function createYard(token: string, orgId: string, name = 'PropPulse AI') {
    const res = await api('POST', `/api/v1/orgs/${orgId}/yards`, {
      token,
      body: { name, productBrief: 'AI deal underwriting for independent real-estate brokers.' },
    });
    if (res.status !== 201) throw new Error(`createYard failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.yard;
  }

  async function addMember(ownerToken: string, orgId: string, email: string, role: string) {
    return api('POST', `/api/v1/orgs/${orgId}/members`, { token: ownerToken, body: { email, role } });
  }

  return {
    baseUrl,
    pool,
    deps,
    api,
    register,
    createOrg,
    createYard,
    addMember,
    async close() {
      await worker.stop();
      server.close();
      await once(server, 'close').catch(() => undefined);
      await pool.end();
    },
  };
}

/** Polls GET /api/v1/agent-runs/:runId until the run reaches a terminal status. */
export async function waitForRun(
  app: TestApp,
  token: string,
  runId: string,
  opts: { timeoutMs?: number; intervalMs?: number } = {}
): Promise<ApiResponse> {
  const deadline = Date.now() + (opts.timeoutMs ?? 8000);
  for (;;) {
    const res = await app.api('GET', `/api/v1/agent-runs/${runId}`, { token });
    if (res.status !== 200) throw new Error(`waitForRun failed: ${res.status} ${JSON.stringify(res.body)}`);
    const status = res.body?.run?.status;
    if (status === 'succeeded' || status === 'failed' || status === 'cancelled') return res;
    if (Date.now() > deadline) throw new Error(`waitForRun timed out: ${JSON.stringify(res.body)}`);
    await new Promise((resolve) => setTimeout(resolve, opts.intervalMs ?? 20));
  }
}
