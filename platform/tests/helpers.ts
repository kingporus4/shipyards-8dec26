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
  register(name: string): Promise<{ token: string; userId: string; email: string }>;
  createOrg(token: string, slug?: string): Promise<{ id: string; slug: string; name: string }>;
  createYard(token: string, orgId: string, name?: string): Promise<{ id: string; slug: string; name: string }>;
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
  ai?: AiProvider;
  github?: GitHubClient;
  config?: Partial<Config>;
}): Promise<TestApp> {
  const config: Config = {
    port: 0,
    databaseUrl: TEST_DB_URL,
    sessionTtlDays: 30,
    cookieSecure: 'auto',
    aiProvider: 'stub',
    geminiApiKey: null,
    geminiModel: 'gemini-3.1-flash-lite',
    githubToken: null,
    authRateLimitPerMin: 10_000,
    aiRateLimitPerMin: 10_000,
    logRequests: false,
    dbPoolMax: 10,
    ...overrides?.config,
  };
  const pool = createPool(TEST_DB_URL, 10);
  await migrate(pool);
  await pool.query(
    `TRUNCATE TABLE idempotency_keys, events, evidence, approvals, agent_runs, stages, deliverables,
       yards, memberships, sessions, organizations, users RESTART IDENTITY CASCADE`
  );
  await pool.query('UPDATE agents SET enabled = true');

  const deps: AppDeps = {
    pool,
    config,
    ai: overrides?.ai ?? new StubProvider(),
    github: overrides?.github ?? makeFakeGitHub(),
  };
  const server: Server = createApp(deps).listen(0);
  await once(server, 'listening');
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

  async function register(name: string): Promise<{ token: string; userId: string; email: string }> {
    const email = `${unique(name)}@test.local`;
    const res = await api('POST', '/api/v1/auth/register', {
      body: { email, name, password: 'password-1234' },
    });
    if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
    return { token: res.body.token, userId: res.body.user.id, email };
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
      server.close();
      await once(server, 'close').catch(() => undefined);
      await pool.end();
    },
  };
}
