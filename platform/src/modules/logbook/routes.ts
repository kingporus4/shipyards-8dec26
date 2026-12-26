import { Router } from 'express';
import type { Api } from '../../http/route.ts';
import { limitQuery } from '../../http/validate.ts';
import { assertYardAccess } from '../keel/service.ts';
import { listYardEvents } from './service.ts';

export function logbookRoutes(api: Api): Router {
  const r = Router();

  r.get(
    '/yards/:yardId/logbook',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      await assertYardAccess(ctx.db, ctx.params.yardId!, ctx.auth!.userId, 'reviewer');
      const limit = limitQuery(ctx.query.limit, 50, 100);
      const beforeRaw = typeof ctx.query.before === 'string' ? Number.parseInt(ctx.query.before, 10) : NaN;
      const before = Number.isFinite(beforeRaw) && beforeRaw > 0 ? beforeRaw : undefined;
      const page = await listYardEvents(ctx.db, ctx.params.yardId!, { limit, before });
      return { body: page };
    })
  );

  return r;
}
