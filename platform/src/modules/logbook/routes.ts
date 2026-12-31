import { Router } from 'express';
import { errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { openSse, pumpSse, SSE_POLL_MS, SSE_REPLAY_LIMIT, streamSince } from '../../http/sse.ts';
import { limitQuery, uuidSchema } from '../../http/validate.ts';
import { assertOrgRole } from '../helm/rbac.ts';
import { assertYardAccess } from '../keel/service.ts';
import {
  LOGBOOK_SCOPES,
  currentYardEventId,
  listOrgEvents,
  listYardEvents,
  listYardEventsAfter,
  type LogbookScope,
} from './service.ts';

/** Rows delivered per poll tick on a Yard stream. */
const STREAM_PAGE = 100;

function parseBefore(raw: unknown): number | undefined {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function logbookRoutes(api: Api): Router {
  const r = Router();

  r.get(
    '/yards/:yardId/logbook',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      await assertYardAccess(ctx.db, ctx.params.yardId!, ctx.auth!.userId, 'reviewer');
      const limit = limitQuery(ctx.query.limit, 50, 100);
      const page = await listYardEvents(ctx.db, ctx.params.yardId!, { limit, before: parseBefore(ctx.query.before) });
      return { body: page };
    })
  );

  r.get(
    '/orgs/:orgId/logbook',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const scopeRaw = ctx.query.scope;
      if (scopeRaw !== undefined && !(LOGBOOK_SCOPES as readonly unknown[]).includes(scopeRaw)) {
        throw errors.badRequest(`scope must be one of: ${LOGBOOK_SCOPES.join(', ')}.`);
      }
      const page = await listOrgEvents(ctx.db, orgId, {
        limit: limitQuery(ctx.query.limit, 50, 100),
        before: parseBefore(ctx.query.before),
        scope: (scopeRaw as LogbookScope | undefined) ?? 'all',
      });
      return { body: page };
    })
  );

  // Live Yard activity (`OD-40`, `OD-87`): the Logbook event stream over SSE.
  // Realtime is an enhancement — the stream replays from `since` / Last-Event-ID
  // after a reconnect, and authorization is re-checked on every poll.
  r.get(
    '/yards/:yardId/stream',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const userId = ctx.auth!.userId;
      await assertYardAccess(ctx.db, yardId, userId, 'reviewer');
      const since = streamSince(ctx);
      const channel = openSse(ctx);
      try {
        let cursor: number;
        let replayed = 0;
        if (since === null) {
          cursor = await currentYardEventId(ctx.db, yardId);
        } else {
          cursor = since;
          const missed = await listYardEventsAfter(ctx.db, yardId, cursor, SSE_REPLAY_LIMIT);
          for (const event of missed) {
            channel.send('logbook', { event }, event.id);
            cursor = event.id;
            replayed += 1;
          }
        }
        channel.send('ready', {
          yardId,
          latestEventId: Math.max(cursor, await currentYardEventId(ctx.db, yardId)),
          replayed,
        });
        await pumpSse(channel, SSE_POLL_MS, async () => {
          const access = await ctx.db.query(
            `SELECT 1 FROM yards y JOIN memberships m ON m.org_id = y.org_id AND m.user_id = $2 WHERE y.id = $1`,
            [yardId, userId]
          );
          if ((access.rowCount ?? 0) === 0) {
            channel.send('revoked', { yardId, reason: 'access_revoked' });
            return 'close';
          }
          const events = await listYardEventsAfter(ctx.db, yardId, cursor, STREAM_PAGE);
          for (const event of events) {
            channel.send('logbook', { event }, event.id);
            cursor = event.id;
          }
          return 'continue';
        });
      } catch (err) {
        channel.close();
        throw err;
      }
      return { streamed: true };
    })
  );

  return r;
}
