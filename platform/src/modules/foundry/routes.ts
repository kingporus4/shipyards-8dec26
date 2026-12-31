import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps.ts';
import { AppError, errors } from '../../http/errors.ts';
import type { Api } from '../../http/route.ts';
import { limitQuery, strictObject, uuidSchema } from '../../http/validate.ts';
import { assertOrgRole } from '../helm/rbac.ts';
import { assertYardAccess, assertYardWritable } from '../keel/service.ts';
import { AUTONOMY_TABLE } from './autonomy.ts';
import {
  CONTEXT_CONTRACTS,
  CONTEXT_CONTRACT_VERSION,
  ISOLATED_DATA,
  PROVIDER_DATA_TERMS,
  REDACTION_RULE_DESCRIPTORS,
} from './context.ts';
import { listEvaluations } from './evaluation.ts';
import { installAgent, listInstalls, uninstallAgent } from './installs.ts';
import { AGENT_MODES, type AgentMode } from './provider.ts';
import {
  assignApproval,
  cancelAgentRun,
  decideApproval,
  enqueueAgentRun,
  findAgentRun,
  getRunResult,
  listAgentRuns,
  listAgents,
  listApprovals,
} from './service.ts';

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

const assignSchema = strictObject({
  assigneeId: uuidSchema.nullable(),
});

const installAgentSchema = strictObject({
  agentSlug: z.string().trim().min(1).max(80),
  tools: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
});

const agentSlugSchema = z.string().trim().min(1).max(80);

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

  r.get(
    '/yards/:yardId/agent-installs',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      await assertYardAccess(ctx.db, yardId, ctx.auth!.userId, 'reviewer');
      const installs = await listInstalls(ctx.db, yardId);
      return { body: { installs } };
    })
  );

  r.post(
    '/yards/:yardId/agent-installs',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'admin');
      const input = installAgentSchema.parse(ctx.body);
      const result = await installAgent(deps.pool, {
        yardId,
        orgId: access.orgId,
        actorUserId: ctx.auth!.userId,
        agentSlug: input.agentSlug,
        tools: input.tools,
      });
      return { status: result.updated ? 200 : 201, body: result };
    })
  );

  r.delete(
    '/yards/:yardId/agent-installs/:agentSlug',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const yardId = uuidSchema.parse(ctx.params.yardId);
      const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'admin');
      const agentSlug = agentSlugSchema.parse(ctx.params.agentSlug);
      const result = await uninstallAgent(deps.pool, {
        yardId,
        orgId: access.orgId,
        actorUserId: ctx.auth!.userId,
        agentSlug,
      });
      return { body: result };
    })
  );

  r.get(
    '/autonomy',
    api.handle({ auth: true, tx: false }, async () => {
      return { body: { taskClasses: AUTONOMY_TABLE } };
    })
  );

  r.get(
    '/context-contracts',
    api.handle({ auth: true, tx: false }, async () => {
      return {
        body: {
          contractVersion: CONTEXT_CONTRACT_VERSION,
          contracts: AGENT_MODES.map((mode) => CONTEXT_CONTRACTS[mode]),
          isolated: ISOLATED_DATA,
          redactionRules: REDACTION_RULE_DESCRIPTORS,
          provider: { name: deps.ai.name, model: deps.ai.model, ...PROVIDER_DATA_TERMS },
        },
      };
    })
  );

  r.get(
    '/providers',
    api.handle({ auth: true, tx: false }, async () => {
      return { body: deps.ai.describe() };
    })
  );

  r.get(
    '/orgs/:orgId/evaluations',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const orgId = uuidSchema.parse(ctx.params.orgId);
      await assertOrgRole(ctx.db, orgId, ctx.auth!.userId, 'reviewer');
      const yardIdRaw = typeof ctx.query.yardId === 'string' ? ctx.query.yardId : undefined;
      const yardId = yardIdRaw ? uuidSchema.parse(yardIdRaw) : undefined;
      const agentSlugRaw = typeof ctx.query.agentSlug === 'string' ? ctx.query.agentSlug.trim() : undefined;
      if (agentSlugRaw !== undefined && (agentSlugRaw.length < 1 || agentSlugRaw.length > 80)) {
        throw errors.badRequest('agentSlug must be 1–80 characters.');
      }
      const modeRaw = typeof ctx.query.mode === 'string' ? ctx.query.mode : undefined;
      if (modeRaw !== undefined && !(AGENT_MODES as readonly string[]).includes(modeRaw)) {
        throw errors.badRequest(`mode must be one of: ${AGENT_MODES.join(', ')}.`);
      }
      const result = await listEvaluations(ctx.db, {
        orgId,
        yardId,
        agentSlug: agentSlugRaw,
        mode: modeRaw as AgentMode | undefined,
        regressionsOnly: ctx.query.regressions === 'true',
        limit: limitQuery(ctx.query.limit, 25, 100),
      });
      return { body: result };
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
        const access = await assertYardWritable(ctx.db, yardId, ctx.auth!.userId, 'builder');
        const input = startRunSchema.parse(ctx.body);
        const result = await enqueueAgentRun(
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
        // The run row is committed as queued; wake the worker without waiting for its poll interval.
        deps.worker.kick();
        return { status: 202, body: result };
      }
    )
  );

  r.get(
    '/agent-runs/:runId',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const runId = uuidSchema.parse(ctx.params.runId);
      const run = await findAgentRun(ctx.db, runId);
      if (!run) throw errors.notFound('Run');
      await assertYardAccess(ctx.db, run.yardId, ctx.auth!.userId, 'reviewer');
      const result = await getRunResult(ctx.db, run);
      return { body: result };
    })
  );

  r.post(
    '/agent-runs/:runId/cancel',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const runId = uuidSchema.parse(ctx.params.runId);
      const outcome = await cancelAgentRun(deps.pool, { runId, actorUserId: ctx.auth!.userId });
      // Stop the provider call if this process is executing the run; the committed
      // status already makes any late provider answer a no-op.
      if (outcome.wasRunning) deps.worker.abort(outcome.run.id);
      return { body: { run: outcome.run } };
    })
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
      const assignedToRaw = typeof ctx.query.assignedTo === 'string' ? ctx.query.assignedTo : undefined;
      let assignedTo: { userId: string } | 'none' | undefined;
      if (assignedToRaw === 'me') assignedTo = { userId: ctx.auth!.userId };
      else if (assignedToRaw === 'none') assignedTo = 'none';
      else if (assignedToRaw) assignedTo = { userId: uuidSchema.parse(assignedToRaw) };
      const approvals = await listApprovals(ctx.db, {
        orgId,
        yardId,
        status: statusRaw as (typeof APPROVAL_STATUSES)[number] | undefined,
        assignedTo,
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

  r.post(
    '/approvals/:approvalId/assign',
    api.handle({ auth: true, tx: false }, async (ctx) => {
      const approvalId = uuidSchema.parse(ctx.params.approvalId);
      const input = assignSchema.parse(ctx.body);
      const result = await assignApproval(deps.pool, {
        approvalId,
        actorUserId: ctx.auth!.userId,
        assigneeId: input.assigneeId,
      });
      return { body: result };
    })
  );

  return r;
}
