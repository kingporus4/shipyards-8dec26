import { Router } from 'express';
import { z } from 'zod';
import type { Api } from '../../http/route.ts';
import { limitQuery, strictObject, uuidSchema } from '../../http/validate.ts';
import * as handover from './service.ts';

const createHandoverSchema = strictObject({
  note: z
    .string()
    .trim()
    .max(handover.HANDOVER_NOTE_MAX, `Handover note must be ${handover.HANDOVER_NOTE_MAX} characters or fewer.`)
    .optional(),
});

export function handoverRoutes(api: Api): Router {
  const r = Router();

  // ----- Handovers (OD-39) ---------------------------------------------------

  r.post(
    '/yards/:yardId/handovers',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = createHandoverSchema.parse(ctx.body);
      const generated = await handover.generateHandover(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        note: input.note,
      });
      return { status: 201, body: { handover: generated } };
    })
  );

  r.get(
    '/yards/:yardId/handovers',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const limit = limitQuery(ctx.query.limit, handover.HANDOVER_LIST_DEFAULT, handover.HANDOVER_LIST_MAX);
      const handovers = await handover.listHandovers(ctx.db, yardId, {
        actorUserId: ctx.auth!.userId,
        limit,
      });
      return { body: { handovers } };
    })
  );

  r.get(
    '/handovers/:handoverId',
    api.handle({ auth: true }, async (ctx) => {
      const handoverId = uuidSchema.parse(ctx.params.handoverId);
      const detail = await handover.getHandover(ctx.db, handoverId, ctx.auth!.userId);
      return { body: { handover: detail } };
    })
  );

  return r;
}
