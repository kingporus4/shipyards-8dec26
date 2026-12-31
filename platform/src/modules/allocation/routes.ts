import { Router } from 'express';
import { z } from 'zod';
import { errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { limitQuery, strictObject, uuidSchema } from '../../http/validate.ts';
import * as allocation from './service.ts';

const limitTokensSchema = z.number().int().min(0).max(allocation.ALLOCATION_LIMIT_MAX);
const requestedTokensSchema = z.number().int().min(1).max(allocation.ALLOCATION_LIMIT_MAX);
const agentSlugSchema = z.string().trim().min(1).max(80);
const reasonSchema = z.string().trim().min(1).max(allocation.ALLOCATION_REASON_MAX);
const noteSchema = z.string().trim().max(allocation.ALLOCATION_NOTE_MAX);

const setAllocationSchema = z.discriminatedUnion('scope', [
  strictObject({ scope: z.literal('yard'), limitTokens: limitTokensSchema }),
  strictObject({ scope: z.literal('member'), userId: uuidSchema, limitTokens: limitTokensSchema }),
  strictObject({ scope: z.literal('agent'), agentSlug: agentSlugSchema, limitTokens: limitTokensSchema }),
]);

const createRequestSchema = z.discriminatedUnion('scope', [
  strictObject({ scope: z.literal('yard'), requestedTokens: requestedTokensSchema, reason: reasonSchema }),
  strictObject({
    scope: z.literal('member'),
    userId: uuidSchema,
    requestedTokens: requestedTokensSchema,
    reason: reasonSchema,
  }),
  strictObject({
    scope: z.literal('agent'),
    agentSlug: agentSlugSchema,
    requestedTokens: requestedTokensSchema,
    reason: reasonSchema,
  }),
]);

const decideRequestSchema = strictObject({
  decision: z.enum(['approved', 'rejected']),
  note: noteSchema.optional(),
});

function statusFilter<T extends string>(raw: unknown, allowed: readonly T[], name: string): T | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !(allowed as readonly string[]).includes(raw)) {
    throw errors.badRequest(`${name} must be one of: ${allowed.join(', ')}.`);
  }
  return raw as T;
}

export function allocationRoutes(api: Api): Router {
  const r = Router();

  // ----- Allocation state (M2.6, OD-36) --------------------------------------

  r.get(
    '/yards/:yardId/allocations',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const state = await allocation.getAllocationState(ctx.db, { yardId, actorUserId: ctx.auth!.userId });
      return { body: { ...state } };
    })
  );

  r.put(
    '/yards/:yardId/allocations',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = setAllocationSchema.parse(ctx.body);
      const result = await allocation.setAllocation(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        scope: input.scope,
        limitTokens: input.limitTokens,
        ...(input.scope === 'member' ? { userId: input.userId } : {}),
        ...(input.scope === 'agent' ? { agentSlug: input.agentSlug } : {}),
      });
      return {
        status: result.created ? 201 : 200,
        body: { allocation: result.allocation, created: result.created },
      };
    })
  );

  r.delete(
    '/yards/:yardId/allocations/:allocationId',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const allocationId = uuidSchema.parse(ctx.params.allocationId);
      const result = await allocation.removeAllocation(ctx.db, {
        yardId,
        allocationId,
        actorUserId: ctx.auth!.userId,
      });
      return { body: result };
    })
  );

  // ----- Capacity requests ---------------------------------------------------

  r.get(
    '/yards/:yardId/allocation-requests',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const status = statusFilter(ctx.query.status, allocation.ALLOCATION_REQUEST_STATUSES, 'status');
      const limit = limitQuery(
        ctx.query.limit,
        allocation.ALLOCATION_REQUEST_LIST_DEFAULT,
        allocation.ALLOCATION_REQUEST_LIST_MAX
      );
      const requests = await allocation.listAllocationRequests(ctx.db, yardId, {
        actorUserId: ctx.auth!.userId,
        status,
        limit,
      });
      return { body: { requests } };
    })
  );

  r.post(
    '/yards/:yardId/allocation-requests',
    api.handle({ auth: true }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const input = createRequestSchema.parse(ctx.body);
      const request = await allocation.createAllocationRequest(ctx.db, {
        yardId,
        actorUserId: ctx.auth!.userId,
        scope: input.scope,
        requestedTokens: input.requestedTokens,
        reason: input.reason,
        ...(input.scope === 'member' ? { userId: input.userId } : {}),
        ...(input.scope === 'agent' ? { agentSlug: input.agentSlug } : {}),
      });
      return { status: 201, body: { request } };
    })
  );

  r.post(
    '/allocation-requests/:requestId/decide',
    api.handle({ auth: true }, async (ctx) => {
      const requestId = uuidSchema.parse(ctx.params.requestId);
      const input = decideRequestSchema.parse(ctx.body);
      const result = await allocation.decideAllocationRequest(ctx.db, {
        requestId,
        actorUserId: ctx.auth!.userId,
        decision: input.decision,
        note: input.note,
      });
      return { body: result };
    })
  );

  return r;
}
