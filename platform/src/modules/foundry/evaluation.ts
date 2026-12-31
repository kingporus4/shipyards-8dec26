import type { Queryable } from '../../db/pool.ts';
import type { AgentMode } from './provider.ts';
import type { AgentRun, RunErrorCode } from './service.ts';

/**
 * Evaluation of agent output (M3.5, OD-46 — builder default).
 *
 * Every finished agent run (succeeded, failed or cancelled) gets exactly one
 * evaluation row, written in the same transaction as the run's terminal state.
 * Evaluations are per organization and per Yard; the evaluator `rules-v1`
 * records the outcome, the audit verdict and gaps when there is one, and
 * flags a regression when an audit verdict falls from `pass` to `needs-work`
 * against the previous audit of the same deliverable.
 */

export const EVALUATOR_VERSION = 'rules-v1';

export type EvaluationOutcome = 'succeeded' | 'failed' | 'cancelled';
export type EvaluationVerdict = 'pass' | 'needs-work';
export type ReviewOutcome = 'pending' | 'applied' | 'rejected';

export interface AgentEvaluation {
  id: string;
  orgId: string;
  yardId: string;
  runId: string;
  deliverableId: string | null;
  agentSlug: string;
  agentVersion: string | null;
  mode: AgentMode;
  provider: string;
  model: string;
  evaluator: string;
  outcome: EvaluationOutcome;
  errorCode: RunErrorCode | null;
  verdict: EvaluationVerdict | null;
  gaps: number | null;
  previousVerdict: EvaluationVerdict | null;
  regression: boolean;
  regressionReason: string | null;
  approvalId: string | null;
  reviewOutcome: ReviewOutcome | null;
  tokensIn: number | null;
  tokensOut: number | null;
  createdAt: string;
}

export interface AgentEvaluationSummary {
  agentSlug: string;
  agentVersion: string | null;
  mode: AgentMode;
  evaluations: number;
  succeeded: number;
  failed: number;
  pass: number;
  needsWork: number;
  regressions: number;
  lastAt: string;
}

export interface ListEvaluationsFilter {
  orgId: string;
  yardId?: string;
  agentSlug?: string;
  mode?: AgentMode;
  regressionsOnly?: boolean;
  limit: number;
}

export interface RecordEvaluationInput {
  orgId: string;
  run: AgentRun;
  outcome: EvaluationOutcome;
  errorCode?: RunErrorCode | null;
  verdict?: EvaluationVerdict | null;
  gaps?: number | null;
  approvalId?: string | null;
}

interface EvaluationRow {
  id: string;
  org_id: string;
  yard_id: string;
  run_id: string;
  deliverable_id: string | null;
  agent_slug: string;
  agent_version: string | null;
  mode: AgentMode;
  provider: string;
  model: string;
  evaluator: string;
  outcome: EvaluationOutcome;
  error_code: RunErrorCode | null;
  verdict: EvaluationVerdict | null;
  gaps: number | null;
  previous_verdict: EvaluationVerdict | null;
  regression: boolean;
  regression_reason: string | null;
  approval_id: string | null;
  review_outcome: ReviewOutcome | null;
  tokens_in: number | null;
  tokens_out: number | null;
  created_at: Date | string;
}

interface SummaryRow {
  agent_slug: string;
  agent_version: string | null;
  mode: AgentMode;
  evaluations: number;
  succeeded: number;
  failed: number;
  pass: number;
  needs_work: number;
  regressions: number;
  last_at: Date | string;
}

const iso = (value: Date | string): string => (value instanceof Date ? value.toISOString() : new Date(value).toISOString());

function mapEvaluation(r: EvaluationRow): AgentEvaluation {
  return {
    id: r.id,
    orgId: r.org_id,
    yardId: r.yard_id,
    runId: r.run_id,
    deliverableId: r.deliverable_id,
    agentSlug: r.agent_slug,
    agentVersion: r.agent_version,
    mode: r.mode,
    provider: r.provider,
    model: r.model,
    evaluator: r.evaluator,
    outcome: r.outcome,
    errorCode: r.error_code,
    verdict: r.verdict,
    gaps: r.gaps,
    previousVerdict: r.previous_verdict,
    regression: r.regression,
    regressionReason: r.regression_reason,
    approvalId: r.approval_id,
    reviewOutcome: r.review_outcome,
    tokensIn: r.tokens_in,
    tokensOut: r.tokens_out,
    createdAt: iso(r.created_at),
  };
}

function mapSummary(r: SummaryRow): AgentEvaluationSummary {
  return {
    agentSlug: r.agent_slug,
    agentVersion: r.agent_version,
    mode: r.mode,
    evaluations: r.evaluations,
    succeeded: r.succeeded,
    failed: r.failed,
    pass: r.pass,
    needsWork: r.needs_work,
    regressions: r.regressions,
    lastAt: iso(r.last_at),
  };
}

/**
 * Records the evaluation of a finished run. Must run inside the transaction
 * that writes the run's terminal state. For audit verdicts the previous
 * evaluation of the same deliverable (other run) is looked up to detect a
 * regression: `pass` → `needs-work`.
 */
export async function recordRunEvaluation(db: Queryable, input: RecordEvaluationInput): Promise<AgentEvaluation> {
  const { orgId, run, outcome } = input;
  const verdict = input.verdict ?? null;
  let previousVerdict: EvaluationVerdict | null = null;
  let previousId: string | null = null;
  if (verdict !== null && run.deliverableId) {
    const prev = await db.query<{ id: string; verdict: EvaluationVerdict }>(
      `SELECT id, verdict FROM agent_evaluations
       WHERE org_id = $1 AND deliverable_id = $2 AND mode = 'audit-deliverable'
         AND verdict IS NOT NULL AND run_id <> $3
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [orgId, run.deliverableId, run.id]
    );
    previousVerdict = prev.rows[0]?.verdict ?? null;
    previousId = prev.rows[0]?.id ?? null;
  }
  const regression = verdict === 'needs-work' && previousVerdict === 'pass';
  const regressionReason = regression
    ? `audit verdict regressed: pass → needs-work (previous evaluation ${previousId ?? 'unknown'})`
    : null;
  const approvalId = input.approvalId ?? null;
  const reviewOutcome: ReviewOutcome | null = approvalId ? 'pending' : null;
  const res = await db.query<EvaluationRow>(
    `INSERT INTO agent_evaluations
       (org_id, yard_id, run_id, deliverable_id, agent_slug, agent_version, mode, provider, model, evaluator,
        outcome, error_code, verdict, gaps, previous_verdict, regression, regression_reason, approval_id, review_outcome,
        tokens_in, tokens_out)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
     RETURNING *`,
    [
      orgId,
      run.yardId,
      run.id,
      run.deliverableId,
      run.agentSlug,
      run.agentVersion,
      run.mode,
      run.provider,
      run.model,
      EVALUATOR_VERSION,
      outcome,
      input.errorCode ?? run.errorCode ?? null,
      verdict,
      input.gaps ?? null,
      previousVerdict,
      regression,
      regressionReason,
      approvalId,
      reviewOutcome,
      run.tokensIn,
      run.tokensOut,
    ]
  );
  return mapEvaluation(res.rows[0]!);
}

export async function listEvaluations(
  db: Queryable,
  filter: ListEvaluationsFilter
): Promise<{ evaluations: AgentEvaluation[]; summary: AgentEvaluationSummary[] }> {
  const params: unknown[] = [filter.orgId];
  const clauses = ['org_id = $1'];
  if (filter.yardId) {
    params.push(filter.yardId);
    clauses.push(`yard_id = $${params.length}`);
  }
  if (filter.agentSlug) {
    params.push(filter.agentSlug);
    clauses.push(`agent_slug = $${params.length}`);
  }
  if (filter.mode) {
    params.push(filter.mode);
    clauses.push(`mode = $${params.length}`);
  }
  if (filter.regressionsOnly) clauses.push('regression');
  const where = clauses.join(' AND ');

  const listParams = [...params, filter.limit];
  const rows = await db.query<EvaluationRow>(
    `SELECT * FROM agent_evaluations
     WHERE ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listParams.length}`,
    listParams
  );
  const summary = await db.query<SummaryRow>(
    `SELECT agent_slug, agent_version, mode,
            count(*)::int AS evaluations,
            count(*) FILTER (WHERE outcome = 'succeeded')::int AS succeeded,
            count(*) FILTER (WHERE outcome = 'failed')::int AS failed,
            count(*) FILTER (WHERE verdict = 'pass')::int AS pass,
            count(*) FILTER (WHERE verdict = 'needs-work')::int AS needs_work,
            count(*) FILTER (WHERE regression)::int AS regressions,
            max(created_at) AS last_at
     FROM agent_evaluations
     WHERE ${where}
     GROUP BY agent_slug, agent_version, mode
     ORDER BY agent_slug, agent_version NULLS LAST, mode`,
    params
  );
  return { evaluations: rows.rows.map(mapEvaluation), summary: summary.rows.map(mapSummary) };
}

export async function findEvaluationByRun(db: Queryable, runId: string): Promise<AgentEvaluation | null> {
  const res = await db.query<EvaluationRow>('SELECT * FROM agent_evaluations WHERE run_id = $1', [runId]);
  return res.rows[0] ? mapEvaluation(res.rows[0]) : null;
}

/** Review outcome of an approval-linked evaluation: pending → applied | rejected when the approval is decided. */
export async function setEvaluationReviewOutcome(
  db: Queryable,
  runId: string | null,
  outcome: Exclude<ReviewOutcome, 'pending'>
): Promise<void> {
  if (!runId) return;
  await db.query(`UPDATE agent_evaluations SET review_outcome = $2 WHERE run_id = $1 AND review_outcome = 'pending'`, [
    runId,
    outcome,
  ]);
}
