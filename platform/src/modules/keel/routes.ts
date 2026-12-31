import { Router } from 'express';
import { z } from 'zod';
import { errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { etag, limitQuery, parseIfMatch, requireVersion, strictObject, uuidSchema } from '../../http/validate.ts';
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

const updateYardSchema = strictObject({
  name: z.string().trim().min(2).max(120).optional(),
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

const stageTitleSchema = strictObject({
  title: z.string().trim().min(1).max(200),
});

const stageOrderSchema = strictObject({
  stageIds: z.array(uuidSchema).max(30),
});

const ownerSchema = strictObject({
  ownerUserId: uuidSchema.nullable(),
});

const dependencySchema = strictObject({
  dependsOnId: uuidSchema,
});

const versionedSchema = strictObject({
  expectedVersion: z.number().int().positive().optional(),
});

export function keelRoutes(api: Api): Router {
  const r = Router();

  // ----- Yards ---------------------------------------------------------------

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
      return { status: 201, body: { yard }, headers: { etag: etag(yard.version) } };
    })
  );

  r.get(
    '/orgs/:orgId/yards',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const includeArchived = ctx.query.includeArchived === 'true' || ctx.query.includeArchived === '1';
      const yards = await keel.listYards(ctx.db, orgId, { includeArchived });
      return { body: { yards } };
    })
  );

  r.get(
    '/yards/:yardId',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await keel.assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const limit = limitQuery(ctx.query.limit, keel.DEFAULT_DELIVERABLES_LIMIT, keel.MAX_DELIVERABLES_LIMIT);
      const afterRaw = typeof ctx.query.after === 'string' ? Number.parseInt(ctx.query.after, 10) : NaN;
      const after = Number.isFinite(afterRaw) && afterRaw >= 0 ? afterRaw : null;
      const detail = await keel.getYardDetail(ctx.db, yardId, access.yard, { limit, after });
      return { body: detail };
    })
  );

  r.patch(
    '/yards/:yardId',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = updateYardSchema.parse(ctx.body);
      if (input.name === undefined && input.productBrief === undefined) {
        throw errors.badRequest('Provide at least one of "name" or "productBrief".');
      }
      const yard = await keel.updateYard(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        patch: input,
      });
      return { body: { yard }, headers: { etag: etag(yard.version) } };
    })
  );

  r.post(
    '/yards/:yardId/status',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = statusSchema.parse(ctx.body);
      const expectedVersion = input.expectedVersion ?? parseIfMatch(ctx.req.header('if-match')) ?? undefined;
      const yard = await keel.changeYardStatus(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        to: input.to,
        expectedVersion,
      });
      return { body: { yard }, headers: { etag: etag(yard.version) } };
    })
  );

  r.post(
    '/yards/:yardId/archive',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = versionedSchema.parse(ctx.body ?? {});
      const expectedVersion = input.expectedVersion ?? parseIfMatch(ctx.req.header('if-match')) ?? undefined;
      const yard = await keel.setYardArchived(ctx.db, { yardId, actorUserId: ctx.auth!.userId, expectedVersion, archived: true });
      return { body: { yard }, headers: { etag: etag(yard.version) } };
    })
  );

  r.post(
    '/yards/:yardId/restore',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = versionedSchema.parse(ctx.body ?? {});
      const expectedVersion = input.expectedVersion ?? parseIfMatch(ctx.req.header('if-match')) ?? undefined;
      const yard = await keel.setYardArchived(ctx.db, { yardId, actorUserId: ctx.auth!.userId, expectedVersion, archived: false });
      return { body: { yard }, headers: { etag: etag(yard.version) } };
    })
  );

  // ----- Deliverables --------------------------------------------------------

  r.post(
    '/yards/:yardId/deliverables',
    api.handle({ auth: true, idempotent: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await keel.assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'builder');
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
    '/deliverables/:deliverableId/archive',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const input = versionedSchema.parse(ctx.body ?? {});
      const expectedVersion = input.expectedVersion ?? parseIfMatch(ctx.req.header('if-match')) ?? undefined;
      const deliverable = await keel.setDeliverableArchived(ctx.db, {
        deliverableId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        archived: true,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.post(
    '/deliverables/:deliverableId/restore',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const input = versionedSchema.parse(ctx.body ?? {});
      const expectedVersion = input.expectedVersion ?? parseIfMatch(ctx.req.header('if-match')) ?? undefined;
      const deliverable = await keel.setDeliverableArchived(ctx.db, {
        deliverableId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        archived: false,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  // ----- Ownership -----------------------------------------------------------

  r.put(
    '/deliverables/:deliverableId/owner',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = ownerSchema.parse(ctx.body);
      const deliverable = await keel.setDeliverableOwner(ctx.db, {
        deliverableId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        ownerUserId: input.ownerUserId,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  // ----- Dependencies --------------------------------------------------------

  r.post(
    '/deliverables/:deliverableId/dependencies',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = dependencySchema.parse(ctx.body);
      const deliverable = await keel.addDependency(ctx.db, {
        deliverableId,
        dependsOnId: input.dependsOnId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
      });
      return { status: 201, body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.delete(
    '/deliverables/:deliverableId/dependencies/:dependsOnId',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const dependsOnId = uuidSchema.parse(ctx.params.dependsOnId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const deliverable = await keel.removeDependency(ctx.db, {
        deliverableId,
        dependsOnId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  // ----- Stages --------------------------------------------------------------

  r.post(
    '/deliverables/:deliverableId/stages',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = stageTitleSchema.parse(ctx.body);
      const deliverable = await keel.addStage(ctx.db, {
        deliverableId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        title: input.title,
      });
      return { status: 201, body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.put(
    '/deliverables/:deliverableId/stages/order',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = stageOrderSchema.parse(ctx.body);
      const deliverable = await keel.reorderStages(ctx.db, {
        deliverableId,
        stageIds: input.stageIds,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.patch(
    '/deliverables/:deliverableId/stages/:stageId',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const stageId = uuidSchema.parse(ctx.params.stageId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const input = stageTitleSchema.parse(ctx.body);
      const deliverable = await keel.renameStage(ctx.db, {
        deliverableId,
        stageId,
        actorUserId: ctx.auth!.userId,
        expectedVersion,
        title: input.title,
      });
      return { body: { deliverable }, headers: { etag: etag(deliverable.version) } };
    })
  );

  r.delete(
    '/deliverables/:deliverableId/stages/:stageId',
    api.handle({ auth: true, tx: true }, async (ctx) => {
      const deliverableId = uuidSchema.parse(ctx.params.deliverableId);
      const stageId = uuidSchema.parse(ctx.params.stageId);
      const expectedVersion = requireVersion(ctx.req.header('if-match'));
      const deliverable = await keel.removeStage(ctx.db, {
        deliverableId,
        stageId,
        actorUserId: ctx.auth!.userId,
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
