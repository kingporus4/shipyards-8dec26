import { Router } from 'express';
import { z } from 'zod';
import { errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { strictObject, uuidSchema } from '../../http/validate.ts';
import { assertOrgRole } from '../helm/rbac.ts';
import * as keel from './service.ts';

const contractSchema = strictObject({
  domainConstraint: z.string().max(2000).optional(),
  architecturalBoundary: z.string().max(2000).optional(),
  definitionOfDone: z.string().max(2000).optional(),
});

const createYardSchema = strictObject({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(48).optional(),
  productBrief: z.string().max(4000).optional(),
});

const createDeliverableSchema = strictObject({
  title: z.string().trim().min(2).max(200),
  contract: contractSchema.optional(),
  stages: z.array(strictObject({ title: z.string().trim().min(1).max(200) })).max(30).optional(),
});

const updateDeliverableSchema = strictObject({
  title: z.string().trim().min(2).max(200).optional(),
  contract: contractSchema.optional(),
});

const statusSchema = strictObject({
  to: z.string().trim().min(1).max(40),
  expectedVersion: z.number().int().positive().optional(),
});

const stageCompleteSchema = strictObject({
  completed: z.boolean(),
});

function parseIfMatch(header: string | undefined): number | null {
  if (!header) return null;
  const cleaned = header.trim().replace(/^W\//i, '').replace(/^"|"$/g, '').replace(/^v/i, '');
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const etag = (version: number) => `"v${version}"`;

export function keelRoutes(api: Api): Router {
  const r = Router();

  r.post(
    '/orgs/:orgId/yards',
    api.handle({ auth: true, idempotent: true }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      const input = createYardSchema.parse(ctx.body);
      const yard = await keel.createYard(ctx.db, {
        orgId,
        actorUserId: ctx.auth!.userId,
        name: input.name,
        slug: input.slug,
        productBrief: input.productBrief,
      });
      return { status: 201, body: { yard } };
    })
  );

  r.get(
    '/orgs/:orgId/yards',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const yards = await keel.listYards(ctx.db, orgId);
      return { body: { yards } };
    })
  );

  r.get(
    '/yards/:yardId',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await keel.assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const detail = await keel.getYardDetail(ctx.db, yardId, access.yard);
      return { body: detail };
    })
  );

  r.post(
    '/yards/:yardId/deliverables',
    api.handle({ auth: true, idempotent: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await keel.assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'builder');
      const input = createDeliverableSchema.parse(ctx.body);
      const deliverable = await keel.createDeliverable(ctx.db, {
        yardId,
        orgId: access.orgId,
        actorUserId: ctx.auth!.userId,
        title: input.title,
        contract: input.contract,
        stages: input.stages,
      });
      return {
        status: 201,
        body: { deliverable },
        headers: { etag: etag(deliverable.version) },
      };
    })
  );

  r.patch(
    '/deliverables/:deliverableId',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const expectedVersion = parseIfMatch(ctx.req.header('if-match'));
      if (expectedVersion === null) {
        throw errors.unprocessable(
          'precondition_required',
          'PATCH requires an If-Match header carrying the current version (e.g. If-Match: "v3").'
        );
      }
      const input = updateDeliverableSchema.parse(ctx.body);
      if (input.title === undefined && input.contract === undefined) {
        throw errors.badRequest('Provide at least one of "title" or "contract".');
      }
      const deliverable = await keel.updateDeliverable(ctx.db, {
        deliverableId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        patch: input,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.post(
    '/deliverables/:deliverableId/status',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const input = statusSchema.parse(ctx.body);
      const headerVersion = parseIfMatch(ctx.req.header('if-match'));
      const expectedVersion = input.expectedVersion ?? headerVersion ?? undefined;
      const deliverable = await keel.changeDeliverableStatus(ctx.db, {
        deliverableId,
        actorUserId: ctx.auth!.userId,
        to: input.to,
        expectedVersion,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.post(
    '/stages/:stageId/complete',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const stageId = uuidSchema.parse(ctx.params.stageId);
      const input = stageCompleteSchema.parse(ctx.body);
      const stage = await keel.setStageCompleted(ctx.db, {
        stageId,
        actorUserId: ctx.auth!.userId,
        completed: input.completed,
      });
      return { body: { stage } };
    })
  );

  return r;
}
