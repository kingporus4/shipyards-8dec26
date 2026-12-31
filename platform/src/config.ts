import 'dotenv/config';

export const PLATFORM_NAME = 'ShipYards Platform';
export const PLATFORM_VERSION = '0.1.0';

export type AiProviderMode = 'gemini' | 'stub';
export type CookieSecureMode = 'auto' | 'true' | 'false';

export interface Config {
  port: number;
  databaseUrl: string;
  sessionTtlDays: number;
  cookieSecure: CookieSecureMode;
  aiProvider: AiProviderMode;
  geminiApiKey: string | null;
  geminiModel: string;
  /** Second approved external provider (OD-45): an OpenAI-compatible Chat Completions endpoint. */
  openaiApiKey: string | null;
  openaiBaseUrl: string;
  openaiModel: string;
  /** Per-task-class provider order (OD-45, `AI_ROUTING`), e.g. `audit-deliverable=openai,gemini`; empty → default order. */
  aiRouting: Record<string, string[]>;
  githubToken: string | null;
  authRateLimitPerMin: number;
  aiRateLimitPerMin: number;
  logRequests: boolean;
  dbPoolMax: number;
  /** Run worker: claims queued agent runs and executes them outside the request (OD-41). */
  runWorker: boolean;
  runWorkerPollMs: number;
  runWorkerConcurrency: number;
  /** Upper bound on one provider call; the worker aborts it and records the run failed `timeout` (OD-48). */
  aiRunTimeoutMs: number;
  /** Simulated provider latency for the explicit stub only (tests, walks, bench). */
  aiStubDelayMs: number;
}

function readInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseRouting(raw: string | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const mode = part.slice(0, eq).trim();
    const slugs = part
      .slice(eq + 1)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (mode && slugs.length > 0) out[mode] = slugs;
  }
  return out;
}

function readCookieSecure(env: NodeJS.ProcessEnv): CookieSecureMode {
  const raw = env.COOKIE_SECURE?.trim().toLowerCase();
  if (raw === 'true' || raw === '1') return 'true';
  if (raw === 'false' || raw === '0') return 'false';
  return 'auto';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const aiProvider = env.AI_PROVIDER === 'stub' ? 'stub' : 'gemini';
  return {
    port: readInt(env, 'PORT', 4100),
    databaseUrl:
      env.DATABASE_URL ?? 'postgres://shipyards:shipyards@127.0.0.1:54329/shipyards',
    sessionTtlDays: readInt(env, 'SESSION_TTL_DAYS', 30),
    cookieSecure: readCookieSecure(env),
    aiProvider,
    geminiApiKey: env.GEMINI_API_KEY?.trim() || null,
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite',
    openaiApiKey: env.OPENAI_API_KEY?.trim() || null,
    openaiBaseUrl: env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1',
    openaiModel: env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    aiRouting: parseRouting(env.AI_ROUTING),
    githubToken: env.GITHUB_TOKEN?.trim() || null,
    authRateLimitPerMin: readInt(env, 'AUTH_RATE_LIMIT_PER_MIN', 30),
    aiRateLimitPerMin: readInt(env, 'AI_RATE_LIMIT_PER_MIN', 20),
    logRequests: env.LOG_REQUESTS !== 'false',
    dbPoolMax: readInt(env, 'DB_POOL_MAX', 20),
    runWorker: !['off', 'false', '0'].includes((env.RUN_WORKER ?? '').trim().toLowerCase()),
    runWorkerPollMs: readInt(env, 'RUN_WORKER_POLL_MS', 200),
    runWorkerConcurrency: readInt(env, 'RUN_WORKER_CONCURRENCY', 4),
    aiRunTimeoutMs: readInt(env, 'AI_RUN_TIMEOUT_MS', 60_000),
    aiStubDelayMs: readInt(env, 'AI_STUB_DELAY_MS', 0),
  };
}

export const DEFAULT_DB_URL =
  'postgres://shipyards:shipyards@127.0.0.1:54329/shipyards';
