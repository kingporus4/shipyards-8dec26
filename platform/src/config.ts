import 'dotenv/config';

export const PLATFORM_NAME = 'ShipYards Platform';
export const PLATFORM_VERSION = '0.1.0';

export type AiProviderMode = 'gemini' | 'stub';

export interface Config {
  port: number;
  databaseUrl: string;
  sessionTtlDays: number;
  aiProvider: AiProviderMode;
  geminiApiKey: string | null;
  geminiModel: string;
  githubToken: string | null;
  authRateLimitPerMin: number;
  aiRateLimitPerMin: number;
  logRequests: boolean;
  dbPoolMax: number;
}

function readInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const aiProvider = env.AI_PROVIDER === 'stub' ? 'stub' : 'gemini';
  return {
    port: readInt(env, 'PORT', 4100),
    databaseUrl:
      env.DATABASE_URL ?? 'postgres://shipyards:shipyards@127.0.0.1:54329/shipyards',
    sessionTtlDays: readInt(env, 'SESSION_TTL_DAYS', 30),
    aiProvider,
    geminiApiKey: env.GEMINI_API_KEY?.trim() || null,
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite',
    githubToken: env.GITHUB_TOKEN?.trim() || null,
    authRateLimitPerMin: readInt(env, 'AUTH_RATE_LIMIT_PER_MIN', 30),
    aiRateLimitPerMin: readInt(env, 'AI_RATE_LIMIT_PER_MIN', 20),
    logRequests: env.LOG_REQUESTS !== 'false',
    dbPoolMax: readInt(env, 'DB_POOL_MAX', 20),
  };
}

export const DEFAULT_DB_URL =
  'postgres://shipyards:shipyards@127.0.0.1:54329/shipyards';
