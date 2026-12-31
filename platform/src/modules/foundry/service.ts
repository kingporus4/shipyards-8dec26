import type pg from 'pg';
import { withTransaction, type Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { allocationExceededError, checkAllocation } from '../allocation/service.ts';
import { mapEvidence, type Evidence } from '../evidence/service.ts';
import { assertOrgRole, roleAtLeast, type OrgRole } from '../helm/rbac.ts';
import { createDeliverable, changeDeliverableStatus, type Deliverable } from '../keel/service.ts';
import { nextStatus, type DeliverableStatus } from '../keel/lifecycle.ts';
import { recordEvent } from '../logbook/service.ts';
import { createDocument, type Document as YardDocument } from '../wardroom/service.ts';
import { autonomyFor } from './autonomy.ts';
import { assembleRunInput, type ContextManifest } from './context.ts';
import {
  findEvaluationByRun,
  recordRunEvaluation,
  setEvaluationReviewOutcome,
  type AgentEvaluation,
} from './evaluation.ts';
import { requiredTools, type AgentReviewStatus, type AgentSource } from './installs.ts';
import type { ProviderRouter } from './routing.ts';
import {
  AGENT_MODES,
  auditDeliverableOutputSchema,
  documentDraftProposalSchema,
  documentationDraftOutputSchema,
  draftDeliverableOutputSchema,
  qaTestPlanOutputSchema,
  securityRiskReviewOutputSchema,
  statusTransitionProposalSchema,
  transitionDeliverableOutputSchema,
  type AgentMode,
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
  /** M3.4 (OD-43): registry version, declared tool scopes, origin and review status. */
  version: string;
  tools: string[];
  source: AgentSource;
  reviewStatus: AgentReviewStatus;
}

export type AgentRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export const RUN_ERROR_CODES = [
  'provider_error',
  'invalid_output',
  'timeout',
  'cancelled',
  'worker_lost',
  'worker_shutdown',
  'yard_archived',
] as const;
export type RunErrorCode = (typeof RUN_ERROR_CODES)[number];

export interface AgentRun {
  id: string;
  yardId: string;
  deliverableId: string | null;
  agentSlug: string;
  /** The agent version installed in the Yard when the run was queued (M3.4); null for runs created before 0011. */
  agentVersion: string | null;
  mode: AgentMode;
  provider: string;
  model: string;
  status: AgentRunStatus;
  input: Record<string, unknown>;
  /** The context contract record for this run (M3.3); null for runs created before 0010. */
  contextManifest: ContextManifest | null;
  output: Record<string, unknown> | null;
  error: string | null;
  errorCode: RunErrorCode | null;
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
  kind: 'deliverable_draft' | 'status_transition' | 'document_draft';
  summary: string;
  proposal: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'applied';
  requestedBy: string;
  decidedBy: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  /** Assigned decider (OD-47); all three assignment fields are null while the approval is in the pool. */
  assignedTo: string | null;
  assignedBy: string | null;
  assignedAt: string | null;
  /** M3.6: the Document a `document_draft` approval created when it was applied; null otherwise. */
  documentId: string | null;
  createdAt: string;
}

interface AgentRow {
  slug: string;
  name: string;
  kind: Agent['kind'];
  capabilities: string[];
  default_mode: AgentMode;
  enabled: boolean;
  version: string;
  tools: string[];
  source: AgentSource;
  review_status: AgentReviewStatus;
}

export interface RunRow {
  id: string;
  yard_id: string;
  deliverable_id: string | null;
  agent_slug: string;
  agent_version: string | null;
  mode: AgentMode;
  provider: string;
  model: string;
  status: AgentRunStatus;
  input: Record<string, unknown>;
  context_manifest: ContextManifest | null;
  output: Record<string, unknown> | null;
  error: string | null;
  error_code: RunErrorCode | null;
  tokens_in: number | null;
  tokens_out: number | null;
  requested_by: string;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

/** A claimed run joined with its Yard's organization — what the worker executes. */
export interface ClaimedRun extends RunRow {
  org_id: string;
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
  assigned_to: string | null;
  assigned_by: string | null;
  assigned_at: Date | null;
  document_id: string | null;
  created_at: Date;
}

export const mapRun = (r: RunRow): AgentRun => ({
  id: r.id,
  yardId: r.yard_id,
  deliverableId: r.deliverable_id,
  agentSlug: r.agent_slug,
  agentVersion: r.agent_version ?? null,
  mode: r.mode,
  provider: r.provider,
  model: r.model,
  status: r.status,
  input: r.input,
  contextManifest: r.context_manifest ?? null,
  output: r.output,
  error: r.error,
  errorCode: r.error_code ?? null,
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
  assignedTo: r.assigned_to ?? null,
  assignedBy: r.assigned_by ?? null,
  assignedAt: r.assigned_at ? r.assigned_at.toISOString() : null,
  documentId: r.document_id ?? null,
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
    version: r.version,
    tools: r.tools,
    source: r.source,
    reviewStatus: r.review_status,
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
  /** M3.5 (OD-46): the evaluation recorded with the run's terminal state. */
  evaluation?: AgentEvaluation;
}

/** Why the worker stopped waiting on a provider call. */
export type RunAbortReason = 'timeout' | 'cancelled' | 'shutdown' | 'halted';

export interface RunControl {
  signal: AbortSignal;
  reason(): RunAbortReason | null;
}

interface RunMeta {
  orgId: string;
  yardId: string;
  actorUserId: string;
}

async function markFailed(
  pool: pg.Pool,
  run: RunRow,
  failure: { code: RunErrorCode; message: string },
  meta: RunMeta
): Promise<StartRunResult | null> {
  return withTransaction(pool, async (client) => {
    // Only a run still marked running can fail — a cancel that won the race is final.
    const res = await client.query<RunRow>(
      `UPDATE agent_runs SET status = 'failed', error = $2, error_code = $3, finished_at = now()
       WHERE id = $1 AND status = 'running' RETURNING *`,
      [run.id, failure.message, failure.code]
    );
    if (res.rowCount === 0) return null;
    const failed = mapRun(res.rows[0]!);
    await recordEvent(client, {
      orgId: meta.orgId,
      yardId: meta.yardId,
      actorUserId: meta.actorUserId,
      actorAgentSlug: run.agent_slug,
      verb: 'agent_run.failed',
      subjectType: 'agent_run',
      subjectId: run.id,
      payload: {
        mode: run.mode,
        agentSlug: run.agent_slug,
        errorCode: failure.code,
        error: failure.message.slice(0, 500),
      },
    });
    await recordRunEvaluation(client, { orgId: meta.orgId, run: failed, outcome: 'failed', errorCode: failure.code });
    return { run: failed };
  });
}

/**
 * Validates a run request and queues it: the row is committed as `queued` and
 * the request returns immediately. A background worker claims and executes it.
 */
export async function enqueueAgentRun(
  deps: { pool: pg.Pool; ai: ProviderRouter },
  input: StartRunInput
): Promise<StartRunResult> {
  if (!(AGENT_MODES as readonly string[]).includes(input.mode)) {
    throw errors.unprocessable('invalid_mode', `Unknown agent mode "${input.mode}".`, { allowed: AGENT_MODES });
  }
  const mode = input.mode as AgentMode;

  // Routing (M3.5, OD-45): the mode's rule picks the first approved, configured provider.
  const provider = deps.ai.select(mode);
  if (!provider) {
    throw new AppError(
      503,
      'ai_not_configured',
      'No approved AI provider is configured. Set GEMINI_API_KEY or OPENAI_API_KEY on the server.'
    );
  }

  // ---- resolve agent (M3.4, OD-43) ---------------------------------------
  // An agent acts in a Yard only when it is approved in the registry AND installed
  // in that Yard, and only with the tool scopes this task class's contract needs.
  let agentRow: AgentRow | undefined;
  if (input.agentSlug) {
    const res = await deps.pool.query<AgentRow>('SELECT * FROM agents WHERE slug = $1 AND enabled', [input.agentSlug]);
    agentRow = res.rows[0];
    if (!agentRow) throw errors.unprocessable('agent_unavailable', `Agent "${input.agentSlug}" is not available.`);
    if (agentRow.review_status !== 'approved') {
      throw errors.unprocessable(
        'agent_not_approved',
        `Agent "${input.agentSlug}" has not been approved for use (review status: ${agentRow.review_status}).`,
        { agentSlug: input.agentSlug, reviewStatus: agentRow.review_status }
      );
    }
    if (agentRow.default_mode !== mode) {
      throw errors.unprocessable('agent_mode_mismatch', `Agent "${input.agentSlug}" does not serve mode "${mode}".`);
    }
  } else {
    const res = await deps.pool.query<AgentRow>(
      `SELECT a.* FROM agents a
       JOIN agent_installs i ON i.agent_slug = a.slug AND i.yard_id = $2
       WHERE a.enabled AND a.review_status = 'approved' AND a.default_mode = $1
       ORDER BY a.slug LIMIT 1`,
      [mode, input.yardId]
    );
    agentRow = res.rows[0];
    if (!agentRow) throw errors.unprocessable('no_agent_for_mode', `No enabled agent serves mode "${mode}".`);
  }
  const agent = agentRow;

  const installRes = await deps.pool.query<{ version: string; tools: string[] }>(
    'SELECT version, tools FROM agent_installs WHERE yard_id = $1 AND agent_slug = $2',
    [input.yardId, agent.slug]
  );
  const install = installRes.rows[0];
  if (!install) {
    throw errors.unprocessable(
      'agent_not_installed',
      `Agent "${agent.slug}" is not installed in this Yard. Install it in the Yard first.`,
      { agentSlug: agent.slug, yardId: input.yardId }
    );
  }
  const missingTools = requiredTools(mode).filter((t) => !install.tools.includes(t));
  if (missingTools.length > 0) {
    throw errors.unprocessable(
      'tool_not_granted',
      `Agent "${agent.slug}" is not granted the tools this task needs: ${missingTools.join(', ')}.`,
      { agentSlug: agent.slug, missing: missingTools, granted: install.tools }
    );
  }

  // ---- context (M3.3, OD-44) -------------------------------------------------
  // Only the task class's declared sources are read; every string is redacted
  // before the run row is written, and the manifest records the versions used.
  const assembled = await assembleRunInput(deps.pool, {
    mode,
    yardId: input.yardId,
    deliverableId: input.deliverableId,
    prompt: input.prompt,
  });

  // Allocation admission (M2.6, OD-36): refuse before a run row exists when the
  // applicable monthly token allocation is already used up. A refused run is
  // not recorded in the Logbook and leaves no agent_runs row behind.
  const blocked = await checkAllocation(deps.pool, {
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    agentSlug: agent.slug,
  });
  if (blocked) throw allocationExceededError(blocked);

  // ---- queue the run (short transaction) --------------------------------------
  // The run is committed as queued; the worker claims it after this commit and
  // stamps started_at. The request never waits for the model.
  const run = await withTransaction(deps.pool, async (client) => {
    const res = await client.query<RunRow>(
      `INSERT INTO agent_runs
         (yard_id, deliverable_id, agent_slug, agent_version, mode, provider, model, status, input, context_manifest, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'queued', $8::jsonb, $9::jsonb, $10)
       RETURNING *`,
      [
        input.yardId,
        mode === 'draft-deliverable' ? null : input.deliverableId,
        agent.slug,
        install.version,
        mode,
        provider.name,
        provider.model,
        JSON.stringify({ prompt: assembled.prompt, context: assembled.context }),
        JSON.stringify(assembled.manifest),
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
      payload: { mode, agentSlug: agent.slug, provider: provider.name, model: provider.model },
    });
    return created;
  });

  return { run };
}

export interface ExecuteRunDeps {
  pool: pg.Pool;
  ai: ProviderRouter;
  timeoutMs: number;
}

/**
 * Executes a claimed run outside any transaction. The model call is bounded by
 * the worker's abort signal; every write is guarded on `status = 'running'` so
 * a cancel that landed meanwhile stays final and nothing is attached to it.
 */
export async function executeRun(
  deps: ExecuteRunDeps,
  run: ClaimedRun,
  control: RunControl
): Promise<StartRunResult | null> {
  const meta: RunMeta = { orgId: run.org_id, yardId: run.yard_id, actorUserId: run.requested_by };
  const mode = run.mode;
  const stored = run.input as { prompt?: unknown; context?: unknown };
  const prompt = typeof stored.prompt === 'string' ? stored.prompt : '';
  const context =
    stored.context && typeof stored.context === 'object' ? (stored.context as Record<string, unknown>) : {};

  // An archived Yard is read-only: a run queued before the archive does not land anything in it.
  const yardRes = await deps.pool.query<{ archived_at: Date | null }>(
    'SELECT archived_at FROM yards WHERE id = $1',
    [run.yard_id]
  );
  if (yardRes.rows[0]?.archived_at) {
    return markFailed(
      deps.pool,
      run,
      { code: 'yard_archived', message: 'This yard was archived before the run started, so the run was stopped.' },
      meta
    );
  }

  // A run is executed by the provider it recorded, as long as it is still approved and configured.
  const provider = deps.ai.bySlug(run.provider) ?? deps.ai.select(mode);
  if (!provider) {
    return markFailed(
      deps.pool,
      run,
      {
        code: 'provider_error',
        message: `The provider "${run.provider}" recorded on this run is no longer configured, and no other approved provider is available.`,
      },
      meta
    );
  }

  let output: AiRunOutput;
  try {
    output = await provider.run({ mode, prompt, context }, { signal: control.signal });
  } catch (err) {
    const reason = control.reason();
    if (reason === 'halted') return null;
    if (reason === 'timeout') {
      return markFailed(
        deps.pool,
        run,
        {
          code: 'timeout',
          message: `Timed out: the AI provider did not respond within ${deps.timeoutMs} ms and the run was stopped.`,
        },
        meta
      );
    }
    if (reason === 'shutdown') {
      return markFailed(
        deps.pool,
        run,
        { code: 'worker_shutdown', message: 'The worker stopped before this run finished. Start a new run.' },
        meta
      );
    }
    if (reason === 'cancelled') {
      // The cancel request already wrote status 'cancelled'; the guarded update is a no-op.
      return markFailed(deps.pool, run, { code: 'cancelled', message: 'Run cancelled.' }, meta);
    }
    const message = err instanceof Error ? err.message : String(err);
    return markFailed(deps.pool, run, { code: 'provider_error', message }, meta);
  }
  if (control.reason() === 'halted') return null;

  const parsed =
    mode === 'draft-deliverable'
      ? draftDeliverableOutputSchema.safeParse(output.structured)
      : mode === 'audit-deliverable'
        ? auditDeliverableOutputSchema.safeParse(output.structured)
        : mode === 'transition-deliverable'
          ? transitionDeliverableOutputSchema.safeParse(output.structured)
          : mode === 'qa-test-plan'
            ? qaTestPlanOutputSchema.safeParse(output.structured)
            : mode === 'security-risk-review'
              ? securityRiskReviewOutputSchema.safeParse(output.structured)
              : documentationDraftOutputSchema.safeParse(output.structured);
  if (!parsed.success) {
    return markFailed(
      deps.pool,
      run,
      {
        code: 'invalid_output',
        message: `Model output failed validation: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      },
      meta
    );
  }

  // ---- record result + gate/evidence (short transaction) ---------------------
  return withTransaction(deps.pool, async (client) => {
    // A status transition proposal is only valid against the Deliverable as it is
    // now: the lifecycle may have moved (or the Deliverable been archived) while
    // the model was answering. The Deliverable row is locked for this check.
    let transition: {
      from: DeliverableStatus;
      to: DeliverableStatus;
      rationale: string;
      deliverableTitle: string;
    } | null = null;
    if (mode === 'transition-deliverable') {
      const proposal = transitionDeliverableOutputSchema.parse(parsed.data);
      const delivRes = await client.query<{
        id: string;
        title: string;
        status: DeliverableStatus;
        archived_at: Date | null;
      }>('SELECT id, title, status, archived_at FROM deliverables WHERE id = $1 FOR UPDATE', [run.deliverable_id]);
      const deliv = delivRes.rows[0];
      const allowedNext = deliv && !deliv.archived_at ? nextStatus(deliv.status) : null;
      if (!deliv || allowedNext === null || proposal.to !== allowedNext) {
        const why = !deliv
          ? 'the deliverable no longer exists'
          : deliv.archived_at
            ? `deliverable "${deliv.title}" is archived`
            : allowedNext === null
              ? `deliverable "${deliv.title}" is already ${deliv.status} and has no next status`
              : `"${proposal.to}" is not the next status of "${deliv.title}" (currently ${deliv.status}, next is ${allowedNext})`;
        const message = `Model output failed validation: ${why}.`;
        const failedRes = await client.query<RunRow>(
          `UPDATE agent_runs SET status = 'failed', error = $2, error_code = 'invalid_output', finished_at = now()
           WHERE id = $1 AND status = 'running' RETURNING *`,
          [run.id, message]
        );
        // Cancelled while the provider was answering: the failure is discarded too.
        if (failedRes.rowCount === 0) return null;
        const failed = mapRun(failedRes.rows[0]!);
        await recordEvent(client, {
          orgId: run.org_id,
          yardId: run.yard_id,
          actorUserId: run.requested_by,
          actorAgentSlug: run.agent_slug,
          verb: 'agent_run.failed',
          subjectType: 'agent_run',
          subjectId: run.id,
          payload: { mode, agentSlug: run.agent_slug, errorCode: 'invalid_output', error: message.slice(0, 500) },
        });
        await recordRunEvaluation(client, {
          orgId: run.org_id,
          run: failed,
          outcome: 'failed',
          errorCode: 'invalid_output',
        });
        return { run: failed };
      }
      transition = {
        from: deliv.status,
        to: proposal.to,
        rationale: proposal.rationale,
        deliverableTitle: deliv.title,
      };
    }

    // A document draft is only valid for a Deliverable that is still live: the
    // Deliverable may have been archived while the model was answering. Checked
    // (under the row lock) before the run is marked succeeded.
    let docDraft: (ReturnType<typeof documentationDraftOutputSchema.parse> & { deliverableTitle: string }) | null = null;
    if (mode === 'documentation-draft') {
      const draft = documentationDraftOutputSchema.parse(parsed.data);
      const delivRes = await client.query<{ title: string; archived_at: Date | null }>(
        'SELECT title, archived_at FROM deliverables WHERE id = $1 FOR UPDATE',
        [run.deliverable_id]
      );
      const deliv = delivRes.rows[0];
      if (!deliv || deliv.archived_at) {
        const why = !deliv
          ? 'the deliverable no longer exists'
          : `deliverable "${deliv.title}" is archived`;
        const message = `Model output failed validation: ${why}, so no document can be drafted for it.`;
        const failedRes = await client.query<RunRow>(
          `UPDATE agent_runs SET status = 'failed', error = $2, error_code = 'invalid_output', finished_at = now()
           WHERE id = $1 AND status = 'running' RETURNING *`,
          [run.id, message]
        );
        // Cancelled while the provider was answering: the failure is discarded too.
        if (failedRes.rowCount === 0) return null;
        const failed = mapRun(failedRes.rows[0]!);
        await recordEvent(client, {
          orgId: run.org_id,
          yardId: run.yard_id,
          actorUserId: run.requested_by,
          actorAgentSlug: run.agent_slug,
          verb: 'agent_run.failed',
          subjectType: 'agent_run',
          subjectId: run.id,
          payload: { mode, agentSlug: run.agent_slug, errorCode: 'invalid_output', error: message.slice(0, 500) },
        });
        await recordRunEvaluation(client, {
          orgId: run.org_id,
          run: failed,
          outcome: 'failed',
          errorCode: 'invalid_output',
        });
        return { run: failed };
      }
      docDraft = { ...draft, deliverableTitle: deliv.title };
    }

    const res = await client.query<RunRow>(
      `UPDATE agent_runs
       SET status = 'succeeded', output = $2::jsonb, tokens_in = $3, tokens_out = $4, finished_at = now()
       WHERE id = $1 AND status = 'running' RETURNING *`,
      [run.id, JSON.stringify(parsed.data), output.tokensIn, output.tokensOut]
    );
    // Cancelled while the provider was answering: the result is discarded — no approval, no evidence.
    if (res.rowCount === 0) return null;
    const finished = mapRun(res.rows[0]!);
    await recordEvent(client, {
      orgId: run.org_id,
      yardId: run.yard_id,
      actorUserId: run.requested_by,
      actorAgentSlug: run.agent_slug,
      verb: 'agent_run.succeeded',
      subjectType: 'agent_run',
      subjectId: run.id,
      payload: { mode, agentSlug: run.agent_slug, provider: run.provider, model: run.model },
    });

    if (mode === 'draft-deliverable') {
      const draft = draftDeliverableOutputSchema.parse(parsed.data);
      const approvalRes = await client.query<ApprovalRow>(
        `INSERT INTO approvals (yard_id, agent_run_id, kind, summary, proposal, requested_by)
         VALUES ($1, $2, 'deliverable_draft', $3, $4::jsonb, $5)
         RETURNING *`,
        [run.yard_id, run.id, `Draft deliverable: ${draft.title}`, JSON.stringify(draft), run.requested_by]
      );
      const approval = mapApproval(approvalRes.rows[0]!);
      await recordEvent(client, {
        orgId: run.org_id,
        yardId: run.yard_id,
        actorUserId: run.requested_by,
        verb: 'approval.requested',
        subjectType: 'approval',
        subjectId: approval.id,
        payload: { approvalId: approval.id, agentRunId: run.id, summary: approval.summary },
      });
      const evaluation = await recordRunEvaluation(client, {
        orgId: run.org_id,
        run: finished,
        outcome: 'succeeded',
        approvalId: approval.id,
      });
      return { run: finished, approval, evaluation };
    }

    if (mode === 'transition-deliverable' && transition) {
      const approvalRes = await client.query<ApprovalRow>(
        `INSERT INTO approvals (yard_id, agent_run_id, deliverable_id, kind, summary, proposal, requested_by)
         VALUES ($1, $2, $3, 'status_transition', $4, $5::jsonb, $6)
         RETURNING *`,
        [
          run.yard_id,
          run.id,
          run.deliverable_id,
          `Status transition: "${transition.deliverableTitle}" ${transition.from} → ${transition.to}`,
          JSON.stringify(transition),
          run.requested_by,
        ]
      );
      const approval = mapApproval(approvalRes.rows[0]!);
      await recordEvent(client, {
        orgId: run.org_id,
        yardId: run.yard_id,
        actorUserId: run.requested_by,
        verb: 'approval.requested',
        subjectType: 'approval',
        subjectId: approval.id,
        payload: {
          approvalId: approval.id,
          agentRunId: run.id,
          deliverableId: run.deliverable_id,
          kind: 'status_transition',
          from: transition.from,
          to: transition.to,
          summary: approval.summary,
        },
      });
      const evaluation = await recordRunEvaluation(client, {
        orgId: run.org_id,
        run: finished,
        outcome: 'succeeded',
        approvalId: approval.id,
      });
      return { run: finished, approval, evaluation };
    }

    if (mode === 'qa-test-plan' || mode === 'security-risk-review') {
      const actorRes = await client.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [
        run.requested_by,
      ]);
      const actorName = actorRes.rows[0]?.name ?? 'Unknown member';
      const base = {
        model: run.model,
        provider: run.provider,
        requestedByUserId: run.requested_by,
        requestedByName: actorName,
      };
      const qa = mode === 'qa-test-plan' ? qaTestPlanOutputSchema.parse(parsed.data) : null;
      const risk = mode === 'security-risk-review' ? securityRiskReviewOutputSchema.parse(parsed.data) : null;
      const evidenceKind = qa ? 'ai_test_plan' : 'ai_risk_review';
      const evidenceSummary = qa ? { ...qa, ...base } : { ...risk!, ...base };
      const evidenceRes = await client.query(
        `INSERT INTO evidence (yard_id, deliverable_id, kind, source, external_ref, summary, created_by)
         VALUES ($1, $2, $3, 'foundry', $4, $5::jsonb, $6)
         RETURNING *`,
        [run.yard_id, run.deliverable_id, evidenceKind, run.id, JSON.stringify(evidenceSummary), run.requested_by]
      );
      const evidence = mapEvidence(evidenceRes.rows[0] as Parameters<typeof mapEvidence>[0]);
      await recordEvent(client, {
        orgId: run.org_id,
        yardId: run.yard_id,
        actorUserId: run.requested_by,
        actorAgentSlug: run.agent_slug,
        verb: 'evidence.recorded',
        subjectType: 'evidence',
        subjectId: evidence.id,
        payload: qa
          ? {
              kind: 'ai_test_plan',
              deliverableId: run.deliverable_id,
              cases: qa.cases.length,
              agentRunId: run.id,
              requestedByUserId: run.requested_by,
            }
          : {
              kind: 'ai_risk_review',
              deliverableId: run.deliverable_id,
              risk: risk!.risk,
              findings: risk!.findings.length,
              agentRunId: run.id,
              requestedByUserId: run.requested_by,
            },
      });
      const evaluation = await recordRunEvaluation(client, {
        orgId: run.org_id,
        run: finished,
        outcome: 'succeeded',
      });
      return { run: finished, evidence, evaluation };
    }

    if (mode === 'documentation-draft' && docDraft) {
      const draft = docDraft;
      const proposal = {
        title: draft.title,
        kind: draft.kind,
        body: draft.body,
        deliverableTitle: draft.deliverableTitle,
      };
      const approvalRes = await client.query<ApprovalRow>(
        `INSERT INTO approvals (yard_id, agent_run_id, deliverable_id, kind, summary, proposal, requested_by)
         VALUES ($1, $2, $3, 'document_draft', $4, $5::jsonb, $6)
         RETURNING *`,
        [
          run.yard_id,
          run.id,
          run.deliverable_id,
          `Document draft: ${draft.title}`,
          JSON.stringify(proposal),
          run.requested_by,
        ]
      );
      const approval = mapApproval(approvalRes.rows[0]!);
      await recordEvent(client, {
        orgId: run.org_id,
        yardId: run.yard_id,
        actorUserId: run.requested_by,
        verb: 'approval.requested',
        subjectType: 'approval',
        subjectId: approval.id,
        payload: {
          approvalId: approval.id,
          agentRunId: run.id,
          deliverableId: run.deliverable_id,
          kind: 'document_draft',
          documentKind: draft.kind,
          summary: approval.summary,
        },
      });
      const evaluation = await recordRunEvaluation(client, {
        orgId: run.org_id,
        run: finished,
        outcome: 'succeeded',
        approvalId: approval.id,
      });
      return { run: finished, approval, evaluation };
    }

    const audit = auditDeliverableOutputSchema.parse(parsed.data);
    const actorRes = await client.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [
      run.requested_by,
    ]);
    const actorName = actorRes.rows[0]?.name ?? 'Unknown member';
    const evidenceRes = await client.query(
      `INSERT INTO evidence (yard_id, deliverable_id, kind, source, external_ref, summary, created_by)
       VALUES ($1, $2, 'ai_audit', 'foundry', $3, $4::jsonb, $5)
       RETURNING *`,
      [
        run.yard_id,
        run.deliverable_id,
        run.id,
        JSON.stringify({
          verdict: audit.verdict,
          summary: audit.summary,
          gaps: audit.gaps,
          model: run.model,
          provider: run.provider,
          requestedByUserId: run.requested_by,
          requestedByName: actorName,
        }),
        run.requested_by,
      ]
    );
    const evidence = mapEvidence(evidenceRes.rows[0] as Parameters<typeof mapEvidence>[0]);
    await recordEvent(client, {
      orgId: run.org_id,
      yardId: run.yard_id,
      actorUserId: run.requested_by,
      actorAgentSlug: run.agent_slug,
      verb: 'evidence.recorded',
      subjectType: 'evidence',
      subjectId: evidence.id,
      payload: {
        kind: 'ai_audit',
        deliverableId: run.deliverable_id,
        verdict: audit.verdict,
        agentRunId: run.id,
        requestedByUserId: run.requested_by,
      },
    });
    const evaluation = await recordRunEvaluation(client, {
      orgId: run.org_id,
      run: finished,
      outcome: 'succeeded',
      verdict: audit.verdict,
      gaps: audit.gaps.length,
    });
    return { run: finished, evidence, evaluation };
  });
}

export async function findAgentRun(db: Queryable, runId: string): Promise<AgentRun | null> {
  const res = await db.query<RunRow>('SELECT * FROM agent_runs WHERE id = $1', [runId]);
  return res.rows[0] ? mapRun(res.rows[0]) : null;
}

/** A run with whatever it produced: its approval request or its audit evidence. */
export async function getRunResult(db: Queryable, run: AgentRun): Promise<StartRunResult> {
  const approvalRes = await db.query<ApprovalRow>(
    'SELECT * FROM approvals WHERE agent_run_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1',
    [run.id]
  );
  const evidenceRes = await db.query(
    `SELECT * FROM evidence
     WHERE kind IN ('ai_audit', 'ai_test_plan', 'ai_risk_review') AND source = 'foundry' AND external_ref = $1
     ORDER BY observed_at DESC LIMIT 1`,
    [run.id]
  );
  const result: StartRunResult = { run };
  if (approvalRes.rows[0]) result.approval = mapApproval(approvalRes.rows[0]);
  if (evidenceRes.rows[0]) result.evidence = mapEvidence(evidenceRes.rows[0] as Parameters<typeof mapEvidence>[0]);
  const evaluation = await findEvaluationByRun(db, run.id);
  if (evaluation) result.evaluation = evaluation;
  return result;
}

export async function cancelAgentRun(
  pool: pg.Pool,
  input: { runId: string; actorUserId: string }
): Promise<{ run: AgentRun; wasRunning: boolean }> {
  return withTransaction(pool, async (client) => {
    const res = await client.query<RunRow & { org_id: string; role: OrgRole | null }>(
      `SELECT r.*, y.org_id, m.role
       FROM agent_runs r
       JOIN yards y ON y.id = r.yard_id
       LEFT JOIN memberships m ON m.org_id = y.org_id AND m.user_id = $2
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [input.runId, input.actorUserId]
    );
    const row = res.rows[0];
    if (!row) throw errors.notFound('Run');
    if (!row.role) throw errors.forbidden('You are not a member of this organization.');
    if (row.requested_by !== input.actorUserId && !roleAtLeast(row.role, 'supervisor')) {
      throw errors.forbidden('Only the member who started this run or a supervisor can cancel it.');
    }
    if (row.status !== 'queued' && row.status !== 'running') {
      throw new AppError(409, 'run_finished', `This run has already finished (${row.status}).`, {
        status: row.status,
      });
    }
    const wasRunning = row.status === 'running';
    const upd = await client.query<RunRow>(
      `UPDATE agent_runs
       SET status = 'cancelled', error_code = 'cancelled', error = 'Run cancelled.', finished_at = now()
       WHERE id = $1 RETURNING *`,
      [row.id]
    );
    const run = mapRun(upd.rows[0]!);
    await recordEvent(client, {
      orgId: row.org_id,
      yardId: row.yard_id,
      actorUserId: input.actorUserId,
      actorAgentSlug: row.agent_slug,
      verb: 'agent_run.cancelled',
      subjectType: 'agent_run',
      subjectId: row.id,
      payload: { mode: row.mode, agentSlug: row.agent_slug, errorCode: 'cancelled', wasRunning },
    });
    await recordRunEvaluation(client, { orgId: row.org_id, run, outcome: 'cancelled', errorCode: 'cancelled' });
    return { run, wasRunning };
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
): Promise<{ approval: Approval; deliverable?: Deliverable; document?: YardDocument; role: OrgRole }> {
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
    // Assignment narrows, never widens (OD-47): role and self-approval rules were
    // checked first; an approval assigned to someone else can only be decided by
    // that assignee until a supervisor reassigns or returns it to the pool.
    if (row.assigned_to && row.assigned_to !== input.actorUserId) {
      throw errors.forbidden('This approval is assigned to another decider.');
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
      await setEvaluationReviewOutcome(client, row.agent_run_id, 'rejected');
      return { approval, role };
    }

    // Approved → apply the proposal
    if (row.kind === 'status_transition') {
      if (!row.deliverable_id) {
        throw errors.unprocessable('invalid_proposal', 'The stored proposal is malformed and cannot be applied.');
      }
      const parsedTransition = statusTransitionProposalSchema.safeParse(row.proposal);
      if (!parsedTransition.success) {
        throw errors.unprocessable('invalid_proposal', 'The stored proposal is malformed and cannot be applied.');
      }
      const transition = parsedTransition.data;
      // Keel owns the lifecycle: its rules (next status, complete contract,
      // verification gate, archived/frozen) apply to the decision too. Any refusal
      // throws and rolls this transaction back, so the approval stays pending.
      const deliverable = await changeDeliverableStatus(client, {
        deliverableId: row.deliverable_id,
        actorUserId: input.actorUserId,
        to: transition.to,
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
        payload: { deliverableId: deliverable.id, kind: 'status_transition', from: transition.from, to: transition.to },
      });
      await setEvaluationReviewOutcome(client, row.agent_run_id, 'applied');
      return { approval, deliverable, role };
    }
    if (row.kind === 'document_draft') {
      const parsedDoc = documentDraftProposalSchema.safeParse(row.proposal);
      if (!parsedDoc.success) {
        throw errors.unprocessable('invalid_proposal', 'The stored proposal is malformed and cannot be applied.');
      }
      const draft = parsedDoc.data;
      // Wardroom owns documents: createDocument writes the document, its first version
      // and `document.created` in this transaction (it refuses an archived Yard).
      const document = await createDocument(client, {
        yardId: row.yard_id,
        actorUserId: input.actorUserId,
        title: draft.title,
        kind: draft.kind,
        body: draft.body,
      });
      const upd = await client.query<ApprovalRow>(
        `UPDATE approvals SET status = 'applied', decided_by = $2, decided_at = now(), decision_note = $3, document_id = $4
         WHERE id = $1 RETURNING *`,
        [row.id, input.actorUserId, note, document.id]
      );
      const approval = mapApproval(upd.rows[0]!);
      await recordEvent(client, {
        orgId: row.org_id,
        yardId: row.yard_id,
        actorUserId: input.actorUserId,
        verb: 'approval.approved',
        subjectType: 'approval',
        subjectId: row.id,
        payload: {
          kind: 'document_draft',
          documentId: document.id,
          deliverableId: row.deliverable_id,
          title: document.title,
        },
      });
      await setEvaluationReviewOutcome(client, row.agent_run_id, 'applied');
      return { approval, document, role };
    }
    if (row.kind !== 'deliverable_draft') {
      throw errors.unprocessable('unsupported_approval_kind', `Approvals of kind "${row.kind}" cannot be applied.`);
    }
    const parsedDraft = draftDeliverableOutputSchema.safeParse(row.proposal);
    if (!parsedDraft.success) {
      const contractMissing = parsedDraft.error.issues.some((i) => i.path[0] === 'contract');
      if (contractMissing) {
        const missingFields = parsedDraft.error.issues
          .filter((i) => i.path[0] === 'contract' && typeof i.path[1] === 'string')
          .map((i) => i.path[1] as string);
        throw errors.unprocessable(
          'contract_incomplete',
          'All three contract fields (domain constraint, architectural boundary, and definition of done) are required to approve a draft deliverable.',
          { missingFields }
        );
      }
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
    await setEvaluationReviewOutcome(client, row.agent_run_id, 'applied');
    return { approval, deliverable, role };
  });
}

/**
 * Assigns a pending approval to one eligible decider (supervisor, admin or
 * owner in the same organization) or returns it to the pool with `assigneeId:
 * null` (OD-47). Assignment never widens who may decide: role and self-approval
 * rules still apply on the decision.
 */
export async function assignApproval(
  pool: pg.Pool,
  input: { approvalId: string; actorUserId: string; assigneeId: string | null }
): Promise<{ approval: Approval }> {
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

    await assertOrgRole(client, row.org_id, input.actorUserId, 'supervisor');
    if (row.status !== 'pending') {
      throw new AppError(409, 'already_decided', `This approval is already ${row.status}.`, { status: row.status });
    }
    if (input.assigneeId !== null) {
      const member = await client.query<{ role: OrgRole }>(
        'SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2',
        [row.org_id, input.assigneeId]
      );
      const assigneeRole = member.rows[0]?.role;
      if (!assigneeRole || !roleAtLeast(assigneeRole, 'supervisor')) {
        throw errors.unprocessable(
          'assignee_not_eligible',
          'The assignee must be a supervisor, admin or owner in this organization.',
          { assigneeId: input.assigneeId }
        );
      }
    }
    const previousAssigneeId = row.assigned_to ?? null;
    if (previousAssigneeId === input.assigneeId) return { approval: mapApproval(row) };

    // Assigning sets the triple; returning to the pool clears it.
    const assignedBy = input.assigneeId === null ? null : input.actorUserId;
    const assignedAt = input.assigneeId === null ? null : new Date();
    const upd = await client.query<ApprovalRow>(
      `UPDATE approvals SET assigned_to = $2, assigned_by = $3, assigned_at = $4
       WHERE id = $1 RETURNING *`,
      [row.id, input.assigneeId, assignedBy, assignedAt]
    );
    const approval = mapApproval(upd.rows[0]!);
    await recordEvent(client, {
      orgId: row.org_id,
      yardId: row.yard_id,
      actorUserId: input.actorUserId,
      verb: 'approval.assigned',
      subjectType: 'approval',
      subjectId: row.id,
      payload: { assigneeId: input.assigneeId, previousAssigneeId },
    });
    return { approval };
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
  opts: {
    orgId: string;
    yardId?: string;
    status?: Approval['status'];
    /** `{ userId }` → only approvals assigned to that user; `'none'` → only unassigned (in the pool). */
    assignedTo?: { userId: string } | 'none';
    limit: number;
  }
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
  if (opts.assignedTo === 'none') {
    clauses.push('a.assigned_to IS NULL');
  } else if (opts.assignedTo) {
    params.push(opts.assignedTo.userId);
    clauses.push(`a.assigned_to = $${params.length}`);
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
