import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps.ts';
import { errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { limitQuery, strictObject, uuidSchema } from '../../http/validate.ts';
import { assertOrgRole } from '../helm/rbac.ts';
import { assertYardAccess } from '../keel/service.ts';
import { AGENT_MODES } from './provider.ts';
import { decideApproval, listAgentRuns, listAgents, listApprovals, startAgentRun } from './service.ts';

const startRunSchema = strictObject({
  mode: z.enum(AGENT_MODES),
  agentSlug: z.string().trim().min(1).max(80).optional(),
  prompt: z.string().trim().max(4000).optional(),
  deliverableId: uuidSchema.optional(),
});

const decideSchema = strictObject({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(1000).optional(),
});

const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'applied'] as const;

export function foundryRoutes(api: Api, deps: AppDeps): Router {
  const r = Router();

  r.get(
    '/agents',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const agents = await listAgents(ctx.db);
      return { body: { agents } };
    })
  );

  r.post(
    '/yards/:yardId/agent-runs',
    api.handle(
      {
        auth: true,
        tx: false,
        rateLimit: { bucket: 'agent-run', by: 'user', limit: deps.config.aiRateLimitPerMin, windowMs: 60_000 },
      },
      async (ctx) => {
        const yardId = uuidSchema.parse(ctx.params.yardId);
        const access = await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'builder');
        const input = startRunSchema.parse(ctx.body);
        const result = await startAgentRun(
          { pool: deps.pool, ai: deps.ai },
          {
            orgId: access.orgId,
            yardId,
            actorUserId: ctx.auth!.userId,
            mode: input.mode,
            agentSlug: input.agentSlug,
            prompt: input.prompt,
            deliverableId: input.deliverableId,
          }
        );
        return { status: 201, body: result };
      }
    )
  );

  r.get(
    '/yards/:yardId/agent-runs',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const runs = await listAgentRuns(ctx.db, yardId, limitQuery(ctx.query.limit, 25, 100));
      return { body: { runs } };
    })
  );

  r.get(
    '/orgs/:orgId/approvals',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const statusRaw = typeof ctx.query.status === 'string' ? ctx.query.status : undefined;
      if (statusRaw !== undefined && !(APPROVAL_STATUSES as readonly string[]).includes(statusRaw)) {
        throw errors.badRequest(`status must be one of: ${APPROVAL_STATUSES.join(', ')}.`);
      }
      const yardIdRaw = typeof ctx.query.yardId === 'string' ? ctx.query.yardId : undefined;
      const yardId = yardIdRaw ? uuidSchema.parse(yardIdRaw) : undefined;
      const approvals = await listApprovals(ctx.db, {
        orgId,
        yardId,
        status: statusRaw as (typeof APPROVAL_STATUSES)[number] | undefined,
        limit: limitQuery(ctx.query.limit, 50, 100),
      });
      return { body: { approvals } };
    })
  );

  r.post(
    '/approvals/:approvalId/decide',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const approvalId = uuidSchema.parse(ctx.params.approvalId);
      const input = decideSchema.parse(ctx.body);
      const result = await decideApproval(deps.pool, {
        approvalId,
        actorUserId: ctx.auth!.userId,
        decision: input.decision,
        note: input.note,
      });
      return { body: result };
    })
  );

  return r;
}
