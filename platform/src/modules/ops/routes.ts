import { Router } from 'express';
import { PLATFORM_NAME, PLATFORM_VERSION } from '../../config.ts';
import type { AppDeps } from '../../deps.ts';
import type { Api } from '../../http/route.ts';

export function opsRoutes(api: Api, deps: AppDeps): Router {
  const r = Router();

  r.get(
    '/health',
    api.handle({ auth: false, tx: false }, async (ctx) => {
      const startedAt = performance.now();
      let dbOk = true;
      try {
        await ctx.db.query('SELECT 1');
      } catch {
        dbOk = false;
      }
      const latencyMs = Math.round((performance.now() - startedAt) * 10) / 10;
      return {
        status: dbOk ? 200 : 503,
        body: {
          status: dbOk ? 'ok' : 'degraded',
          name: PLATFORM_NAME,
          version: PLATFORM_VERSION,
          uptimeSec: Math.round(process.uptime()),
          db: { ok: dbOk, latencyMs },
          ai: { configured: deps.ai.available, provider: deps.ai.name },
          timestamp: new Date().toISOString(),
        },
      };
    })
  );

  r.get(
    '/v1/meta',
    api.handle({ auth: false, tx: false }, async () => {
      return {
        body: {
          name: PLATFORM_NAME,
          version: PLATFORM_VERSION,
          api: 'v1',
          modules: ['helm', 'keel', 'foundry', 'evidence', 'logbook', 'wardroom'],
          capabilities: {
            ai: deps.ai.available
              ? { available: true, provider: deps.ai.name, model: deps.ai.model }
              : { available: false, reason: 'Set GEMINI_API_KEY or OPENAI_API_KEY on the server.' },
            github: { tokenConfigured: Boolean(deps.config.githubToken) },
          },
        },
      };
    })
  );

  return r;
}
