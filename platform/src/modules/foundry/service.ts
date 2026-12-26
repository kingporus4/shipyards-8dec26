import type pg from 'pg';
import { withTransaction, type Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { mapEvidence, type Evidence } from '../evidence/service.ts';
import { assertOrgRole, type OrgRole } from '../helm/rbac.ts';
import { createDeliverable, type Deliverable } from '../keel/service.ts';
import { recordEvent } from '../logbook/service.ts';
import {
  AGENT_MODES,
  auditDeliverableOutputSchema,
  draftDeliverableOutputSchema,
  type AgentMode,
  type AiProvider,
  type AiRunOutput,
} from './provider.ts';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Agent {
  slug: string;
  name: string;
  kind: 'founder' | 'builder' | 'reviewer';
  capabilities: string[];
  defaultMode: AgentMode;
  enabled: boolean;
}

export interface AgentRun {
  id: string;
  yardId: string;
  deliverableId: string | null;
  agentSlug: string;
  mode: AgentMode;
  provider: string;
  model: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  requestedBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Approval {
  id: string;
  yardId: string;
  agentRunId: string | null;
  deliverableId: string | null;
  kind: 'deliverable_draft' | 'status_transition';
  summary: string;
  proposal: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'applied';
  requestedBy: string;
  decidedBy: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

interface AgentRow {
  slug: string;
  name: string;
  kind: Agent['kind'];
  capabilities: string[];
  default_mode: AgentMode;
  enabled: boolean;
}

interface RunRow {
  id: string;
  yard_id: string;
  deliverable_id: string | null;
  agent_slug: string;
  mode: AgentMode;
  provider: string;
  model: string;
  status: AgentRun['status'];
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  requested_by: string;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

interface ApprovalRow {
  id: string;
  yard_id: string;
  agent_run_id: string | null;
  deliverable_id: string | null;
  kind: Approval['kind'];
  summary: string;
  proposal: Record<string, unknown>;
  status: Approval['status'];
  requested_by: string;
  decided_by: string | null;
  decision_note: string | null;
  decided_at: Date | null;
  created_at: Date;
}

const mapRun = (r: RunRow): AgentRun => ({
  id: r.id,
  yardId: r.yard_id,
  deliverableId: r.deliverable_id,
  agentSlug: r.agent_slug,
  mode: r.mode,
  provider: r.provider,
  model: r.model,
  status: r.status,
  input: r.input,
  output: r.output,
  error: r.error,
  tokensIn: r.tokens_in,
  tokensOut: r.tokens_out,
  requestedBy: r.requested_by,
  createdAt: r.created_at.toISOString(),
  startedAt: r.started_at ? r.started_at.toISOString() : null,
  finishedAt: r.finished_at ? r.finished_at.toISOString() : null,
});

const mapApproval = (r: ApprovalRow): Approval => ({
  id: r.id,
  yardId: r.yard_id,
  agentRunId: r.agent_run_id,
  deliverableId: r.deliverable_id,
  kind: r.kind,
  summary: r.summary,
  proposal: r.proposal,
  status: r.status,
  requestedBy: r.requested_by,
  decidedBy: r.decided_by,
  decisionNote: r.decision_note,
  decidedAt: r.decided_at ? r.decided_at.toISOString() : null,
  createdAt: r.created_at.toISOString(),
});

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export async function listAgents(db: Queryable): Promise<Agent[]> {
  const res = await db.query<AgentRow>('SELECT * FROM agents WHERE enabled ORDER BY kind, slug');
  return res.rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    kind: r.kind,
    capabilities: r.capabilities,
    defaultMode: r.default_mode,
    enabled: r.enabled,
  }));
}

// ---------------------------------------------------------------------------
// Agent runs
// ---------------------------------------------------------------------------

export interface StartRunInput {
  orgId: string;
  yardId: string;
  actorUserId: string;
  mode: string;
  agentSlug?: string;
  prompt?: string;
  deliverableId?: string;
}

export interface StartRunResult {
  run: AgentRun;
  approval?: Approval;
  evidence?: Evidence;
}

function mapDeliverableForAudit(row: {
  title: string;
  status: string;
  contract_domain_constraint: string;
  contract_architectural_boundary: string;
  contract_definition_of_done: string;
}, stages: Array<{ title: string; completed: boolean }>) {
  return {
    title: row.title,
    status: row.status,
    contract: {
      domainConstraint: row.contract_domain_constraint,
      architecturalBoundary: row.contract_architectural_boundary,
      definitionOfDone: row.contract_definition_of_done,
    },
    stages,
  };
}

async function markFailed(
  pool: pg.Pool,
  run: AgentRun,
  errorMessage: string,
  meta: { orgId: string; yardId: string; actorUserId: string }
): Promise<StartRunResult> {
  const failed = await withTransaction(pool, async (client) => {
    const res = await client.query<RunRow>(
      `UPDATE agent_runs SET status = 'failed', error = $2, finished_at = now()
       WHERE id = $1 RETURNING *`,
      [run.id, errorMessage]
    );
    const updated = mapRun(res.rows[0]!);
    await recordEvent(client, {
      orgId: meta.orgId,
      yardId: meta.yardId,
      actorUserId: meta.actorUserId,
      actorAgentSlug: run.agentSlug,
      verb: 'agent_run.failed',
      subjectType: 'agent_run',
      subjectId: run.id,
      payload: { mode: run.mode, error: errorMessage.slice(0, 500) },
    });
    return updated;
  });
  return { run: failed };
}

export async function startAgentRun(
  deps: { pool: pg.Pool; ai: AiProvider },
  input: StartRunInput
): Promise<StartRunResult> {
  if (!(AGENT_MODES as readonly string[]).includes(input.mode)) {
    throw errors.unprocessable('invalid_mode', `Unknown agent mode "${input.mode}".`, { allowed: AGENT_MODES });
  }
  const mode = input.mode as AgentMode;

  if (!deps.ai.available) {
    throw new AppError(503, 'ai_not_configured', 'AI provider is not configured. Set GEMINI_API_KEY on the server.');
  }

  // ---- resolve agent ------------------------------------------------------
  let agentRow: AgentRow | undefined;
  if (input.agentSlug) {
    const res = await deps.pool.query<AgentRow>('SELECT * FROM agents WHERE slug = $1 AND enabled', [input.agentSlug]);
    agentRow = res.rows[0];
    if (!agentRow) throw errors.unprocessable('agent_unavailable', `Agent "${input.agentSlug}" is not available.`);
    if (agentRow.default_mode !== mode) {
      throw errors.unprocessable('agent_mode_mismatch', `Agent "${input.agentSlug}" does not serve mode "${mode}".`);
    }
  } else {
    const res = await deps.pool.query<AgentRow>(
      'SELECT * FROM agents WHERE enabled AND default_mode = $1 ORDER BY slug LIMIT 1',
      [mode]
    );
    agentRow = res.rows[0];
    if (!agentRow) throw errors.unprocessable('no_agent_for_mode', `No enabled agent serves mode "${mode}".`);
  }
  const agent = agentRow;

  // ---- context --------------------------------------------------------------
  const yardRes = await deps.pool.query<{ name: string; product_brief: string }>(
    'SELECT name, product_brief FROM yards WHERE id = $1',
    [input.yardId]
  );
  const yard = yardRes.rows[0];
  if (!yard) throw errors.notFound('Yard');

  let context: Record<string, unknown>;
  let prompt: string;

  if (mode === 'draft-deliverable') {
    const existing = await deps.pool.query<{ title: string; status: string }>(
      'SELECT title, status FROM deliverables WHERE yard_id = $1 ORDER BY position LIMIT 50',
      [input.yardId]
    );
    context = { yard: { name: yard.name, productBrief: yard.product_brief }, deliverables: existing.rows };
    prompt = input.prompt?.trim() || `Draft a deliverable for the yard "${yard.name}".`;
  } else {
    if (!input.deliverableId) {
      throw errors.badRequest('deliverableId is required for mode "audit-deliverable".');
    }
    const delivRes = await deps.pool.query<{
      title: string;
      status: string;
      contract_domain_constraint: string;
      contract_architectural_boundary: string;
      contract_definition_of_done: string;
    }>(
      `SELECT title, status, contract_domain_constraint, contract_architectural_boundary, contract_definition_of_done
       FROM deliverables WHERE id = $1 AND yard_id = $2`,
      [input.deliverableId, input.yardId]
    );
    const deliv = delivRes.rows[0];
    if (!deliv) throw errors.notFound('Deliverable');
    const stagesRes = await deps.pool.query<{ title: string; completed: boolean }>(
      'SELECT title, completed FROM stages WHERE deliverable_id = $1 ORDER BY position',
      [input.deliverableId]
    );
    context = {
      yard: { name: yard.name, productBrief: yard.product_brief },
      deliverable: mapDeliverableForAudit(deliv, stagesRes.rows),
    };
    prompt = input.prompt?.trim() || `Audit deliverable "${deliv.title}" against its Definition of Done.`;
  }

  // ---- create run (short transaction) ----------------------------------------
  // The run starts executing the moment it is committed, so it is recorded as
  // already running (started_at = now()) and needs no second status update.
  const run = await withTransaction(deps.pool, async (client) => {
    const res = await client.query<RunRow>(
      `INSERT INTO agent_runs
         (yard_id, deliverable_id, agent_slug, mode, provider, model, status, input, started_at, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6, 'running', $7::jsonb, now(), $8)
       RETURNING *`,
      [
        input.yardId,
        mode === 'audit-deliverable' ? input.deliverableId : null,
        agent.slug,
        mode,
        deps.ai.name,
        deps.ai.model,
        JSON.stringify({ prompt, context }),
        input.actorUserId,
      ]
    );
    const created = mapRun(res.rows[0]!);
    await recordEvent(client, {
      orgId: input.orgId,
      yardId: input.yardId,
      actorUserId: input.actorUserId,
      actorAgentSlug: agent.slug,
      verb: 'agent_run.created',
      subjectType: 'agent_run',
      subjectId: created.id,
      payload: { mode, agentSlug: agent.slug, provider: deps.ai.name, model: deps.ai.model },
    });
    return created;
  });

  // ---- execute (no transaction held during the model call) -------------------
  const meta = { orgId: input.orgId, yardId: input.yardId, actorUserId: input.actorUserId };

  let output: AiRunOutput;
  try {
    output = await deps.ai.run({ mode, prompt, context });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return markFailed(deps.pool, run, message, meta);
  }

  const parsed =
    mode === 'draft-deliverable'
      ? draftDeliverableOutputSchema.safeParse(output.structured)
      : auditDeliverableOutputSchema.safeParse(output.structured);
  if (!parsed.success) {
    return markFailed(
      deps.pool,
      run,
      `Model output failed validation: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      meta
    );
  }

  // ---- record result + gate/evidence (short transaction) ---------------------
  return withTransaction(deps.pool, async (client) => {
    const res = await client.query<RunRow>(
      `UPDATE agent_runs
       SET status = 'succeeded', output = $2::jsonb, tokens_in = $3, tokens_out = $4, finished_at = now()
       WHERE id = $1 RETURNING *`,
      [run.id, JSON.stringify(parsed.data), output.tokensIn, output.tokensOut]
    );
    const finished = mapRun(res.rows[0]!);
    await recordEvent(client, {
      orgId: input.orgId,
      yardId: input.yardId,
      actorUserId: input.actorUserId,
      actorAgentSlug: agent.slug,
      verb: 'agent_run.succeeded',
      subjectType: 'agent_run',
      subjectId: run.id,
      payload: { mode, agentSlug: agent.slug, provider: deps.ai.name, model: deps.ai.model },
    });

    if (mode === 'draft-deliverable') {
      const draft = draftDeliverableOutputSchema.parse(parsed.data);
      const approvalRes = await client.query<ApprovalRow>(
        `INSERT INTO approvals (yard_id, agent_run_id, kind, summary, proposal, requested_by)
         VALUES ($1, $2, 'deliverable_draft', $3, $4::jsonb, $5)
         RETURNING *`,
        [input.yardId, run.id, `Draft deliverable: ${draft.title}`, JSON.stringify(draft), input.actorUserId]
      );
      const approval = mapApproval(approvalRes.rows[0]!);
      await recordEvent(client, {
        orgId: input.orgId,
        yardId: input.yardId,
        actorUserId: input.actorUserId,
        verb: 'approval.requested',
        subjectType: 'approval',
        subjectId: approval.id,
        payload: { approvalId: approval.id, agentRunId: run.id, summary: approval.summary },
      });
      return { run: finished, approval };
    }

    const audit = auditDeliverableOutputSchema.parse(parsed.data);
    const evidenceRes = await client.query(
      `INSERT INTO evidence (yard_id, deliverable_id, kind, source, external_ref, summary, created_by)
       VALUES ($1, $2, 'ai_audit', 'foundry', $3, $4::jsonb, $5)
       RETURNING *`,
      [
        input.yardId,
        input.deliverableId,
        run.id,
        JSON.stringify({
          verdict: audit.verdict,
          summary: audit.summary,
          gaps: audit.gaps,
          model: deps.ai.model,
          provider: deps.ai.name,
        }),
        input.actorUserId,
      ]
    );
    const evidence = mapEvidence(evidenceRes.rows[0] as Parameters<typeof mapEvidence>[0]);
    await recordEvent(client, {
      orgId: input.orgId,
      yardId: input.yardId,
      actorUserId: input.actorUserId,
      actorAgentSlug: agent.slug,
      verb: 'evidence.recorded',
      subjectType: 'evidence',
      subjectId: evidence.id,
      payload: { kind: 'ai_audit', deliverableId: input.deliverableId, verdict: audit.verdict, agentRunId: run.id },
    });
    return { run: finished, evidence };
  });
}

// ---------------------------------------------------------------------------
// Approval Gate
// ---------------------------------------------------------------------------

export async function decideApproval(
  pool: pg.Pool,
  input: {
    approvalId: string;
    actorUserId: string;
    decision: 'approved' | 'rejected';
    note?: string;
  }
): Promise<{ approval: Approval; deliverable?: Deliverable; role: OrgRole }> {
  return withTransaction(pool, async (client) => {
    const res = await client.query<ApprovalRow & { org_id: string }>(
      `SELECT a.*, y.org_id
       FROM approvals a
       JOIN yards y ON y.id = a.yard_id
       WHERE a.id = $1
       FOR UPDATE OF a`,
      [input.approvalId]
    );
    const row = res.rows[0];
    if (!row) throw errors.notFound('Approval');

    const role = await assertOrgRole(client, row.org_id, input.actorUserId, 'supervisor');
    if (row.status !== 'pending') {
      throw new AppError(409, 'already_decided', `This approval is already ${row.status}.`, { status: row.status });
    }
    if (row.requested_by === input.actorUserId && role !== 'owner' && role !== 'admin') {
      throw errors.forbidden('You cannot decide your own approval request.');
    }

    const note = input.note?.trim() || null;

    if (input.decision === 'rejected') {
      const upd = await client.query<ApprovalRow>(
        `UPDATE approvals SET status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3
         WHERE id = $1 RETURNING *`,
        [row.id, input.actorUserId, note]
      );
      const approval = mapApproval(upd.rows[0]!);
      await recordEvent(client, {
        orgId: row.org_id,
        yardId: row.yard_id,
        actorUserId: input.actorUserId,
        verb: 'approval.rejected',
        subjectType: 'approval',
        subjectId: row.id,
        payload: { note },
      });
      return { approval, role };
    }

    // Approved → apply the proposal
    if (row.kind !== 'deliverable_draft') {
      throw errors.unprocessable('unsupported_approval_kind', `Approvals of kind "${row.kind}" cannot be applied yet.`);
    }
    const parsedDraft = draftDeliverableOutputSchema.safeParse(row.proposal);
    if (!parsedDraft.success) {
      throw errors.unprocessable('invalid_proposal', 'The stored proposal is malformed and cannot be applied.');
    }
    const draft = parsedDraft.data;
    const deliverable = await createDeliverable(client, {
      yardId: row.yard_id,
      orgId: row.org_id,
      actorUserId: input.actorUserId,
      title: draft.title,
      contract: draft.contract,
      stages: draft.stages,
      sourceRunId: row.agent_run_id,
    });
    const upd = await client.query<ApprovalRow>(
      `UPDATE approvals SET status = 'applied', decided_by = $2, decided_at = now(), decision_note = $3
       WHERE id = $1 RETURNING *`,
      [row.id, input.actorUserId, note]
    );
    const approval = mapApproval(upd.rows[0]!);
    await recordEvent(client, {
      orgId: row.org_id,
      yardId: row.yard_id,
      actorUserId: input.actorUserId,
      verb: 'approval.approved',
      subjectType: 'approval',
      subjectId: row.id,
      payload: { deliverableId: deliverable.id },
    });
    return { approval, deliverable, role };
  });
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export async function listAgentRuns(db: Queryable, yardId: string, limit: number): Promise<AgentRun[]> {
  const res = await db.query<RunRow>(
    'SELECT * FROM agent_runs WHERE yard_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2',
    [yardId, limit]
  );
  return res.rows.map(mapRun);
}

export async function listApprovals(
  db: Queryable,
  opts: { orgId: string; yardId?: string; status?: Approval['status']; limit: number }
): Promise<Approval[]> {
  const params: unknown[] = [opts.orgId, opts.limit];
  const clauses = ['y.org_id = $1'];
  if (opts.yardId) {
    params.push(opts.yardId);
    clauses.push(`a.yard_id = $${params.length}`);
  }
  if (opts.status) {
    params.push(opts.status);
    clauses.push(`a.status = $${params.length}`);
  }
  const res = await db.query<ApprovalRow>(
    `SELECT a.*
     FROM approvals a
     JOIN yards y ON y.id = a.yard_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $2`,
    params
  );
  return res.rows.map(mapApproval);
}
