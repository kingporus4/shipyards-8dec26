import type { Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { assertOrgRole } from '../helm/rbac.ts';
import { assertYardAccess, assertYardWritable } from '../keel/service.ts';
import { recordEvent } from '../logbook/service.ts';
import { notifyAllocationRequested, notifyUser } from '../wardroom/notifications.ts';

/**
 * Allocation (M2.6, `OD-36`; AG-3; INV-YARD-5). Resource governance, not a
 * score: supervisors set a standing monthly token limit per Yard, per member
 * and per agent; Foundry refuses a new agent run once the applicable limit is
 * used up; anyone in the Yard may ask for more capacity and a supervisor
 * decides. Usage is derived from succeeded `agent_runs` rows in the current
 * UTC calendar month — there is no second usage table.
 */

export const ALLOCATION_SCOPES = ['yard', 'member', 'agent'] as const;
export type AllocationScope = (typeof ALLOCATION_SCOPES)[number];

export const ALLOCATION_REQUEST_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type AllocationRequestStatus = (typeof ALLOCATION_REQUEST_STATUSES)[number];

export const ALLOCATION_LIMIT_MAX = 1_000_000_000;
export const ALLOCATION_REASON_MAX = 1000;
export const ALLOCATION_NOTE_MAX = 2000;
export const ALLOCATION_REQUEST_LIST_DEFAULT = 25;
export const ALLOCATION_REQUEST_LIST_MAX = 100;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AllocationPeriod {
  start: string;
  end: string;
}

export interface UsageBucket {
  tokensIn: number;
  tokensOut: number;
  tokens: number;
  runs: number;
}

export interface MemberUsage extends UsageBucket {
  userId: string;
  name: string;
}

export interface AgentUsage extends UsageBucket {
  agentSlug: string;
  agentName: string;
}

export interface AllocationUsage extends UsageBucket {
  /** Ordered by member name — never by usage (no leaderboard). */
  byMember: MemberUsage[];
  /** Ordered by agent name — never by usage. */
  byAgent: AgentUsage[];
}

export interface Allocation {
  id: string;
  yardId: string;
  scope: AllocationScope;
  userId: string | null;
  userName: string | null;
  agentSlug: string | null;
  agentName: string | null;
  limitTokens: number;
  usedTokens: number;
  remainingTokens: number;
  setBy: string;
  setByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AllocationState {
  period: AllocationPeriod;
  usage: AllocationUsage;
  allocations: Allocation[];
}

export interface AllocationRequest {
  id: string;
  yardId: string;
  scope: AllocationScope;
  userId: string | null;
  userName: string | null;
  agentSlug: string | null;
  agentName: string | null;
  requestedTokens: number;
  currentLimitTokens: number | null;
  reason: string;
  status: AllocationRequestStatus;
  requestedBy: string;
  requestedByName: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** The allocation that refuses a run at admission (returned by `checkAllocation`). */
export interface AllocationBlock {
  scope: AllocationScope;
  allocationId: string;
  limitTokens: number;
  usedTokens: number;
  userId: string | null;
  agentSlug: string | null;
  agentName: string | null;
}

// ---------------------------------------------------------------------------
// Period
// ---------------------------------------------------------------------------

/** The current UTC calendar month: [start, end). */
export function currentPeriod(now: Date = new Date()): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

function formatTokens(n: number): string {
  return n.toLocaleString('en-US');
}

// ---------------------------------------------------------------------------
// Rows & mappers
// ---------------------------------------------------------------------------

interface AllocationRow {
  id: string;
  yard_id: string;
  scope: AllocationScope;
  user_id: string | null;
  agent_slug: string | null;
  limit_tokens: number;
  set_by: string;
  created_at: Date;
  updated_at: Date;
  user_name: string | null;
  agent_name: string | null;
  set_by_name: string;
}

const ALLOCATION_SELECT = `
  SELECT a.id, a.yard_id, a.scope, a.user_id, a.agent_slug, a.limit_tokens, a.set_by,
         a.created_at, a.updated_at,
         u.name AS user_name, ag.name AS agent_name, su.name AS set_by_name
  FROM allocations a
  JOIN users su ON su.id = a.set_by
  LEFT JOIN users u ON u.id = a.user_id
  LEFT JOIN agents ag ON ag.slug = a.agent_slug`;

function mapAllocation(row: AllocationRow, usedTokens: number): Allocation {
  return {
    id: row.id,
    yardId: row.yard_id,
    scope: row.scope,
    userId: row.user_id,
    userName: row.user_name,
    agentSlug: row.agent_slug,
    agentName: row.agent_name,
    limitTokens: row.limit_tokens,
    usedTokens,
    remainingTokens: Math.max(row.limit_tokens - usedTokens, 0),
    setBy: row.set_by,
    setByName: row.set_by_name,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

interface AllocationRequestRow {
  id: string;
  yard_id: string;
  scope: AllocationScope;
  user_id: string | null;
  agent_slug: string | null;
  requested_tokens: number;
  reason: string;
  status: AllocationRequestStatus;
  requested_by: string;
  decided_by: string | null;
  decision_note: string | null;
  decided_at: Date | null;
  created_at: Date;
  user_name: string | null;
  agent_name: string | null;
  requested_by_name: string;
  decided_by_name: string | null;
  current_limit_tokens: number | null;
}

const REQUEST_SELECT = `
  SELECT r.id, r.yard_id, r.scope, r.user_id, r.agent_slug, r.requested_tokens, r.reason, r.status,
         r.requested_by, r.decided_by, r.decision_note, r.decided_at, r.created_at,
         u.name AS user_name, ag.name AS agent_name,
         ru.name AS requested_by_name, du.name AS decided_by_name,
         cur.limit_tokens AS current_limit_tokens
  FROM allocation_requests r
  JOIN users ru ON ru.id = r.requested_by
  LEFT JOIN users du ON du.id = r.decided_by
  LEFT JOIN users u ON u.id = r.user_id
  LEFT JOIN agents ag ON ag.slug = r.agent_slug
  LEFT JOIN allocations cur
    ON cur.yard_id = r.yard_id AND cur.scope = r.scope
   AND cur.user_id IS NOT DISTINCT FROM r.user_id
   AND cur.agent_slug IS NOT DISTINCT FROM r.agent_slug`;

function mapRequest(row: AllocationRequestRow): AllocationRequest {
  return {
    id: row.id,
    yardId: row.yard_id,
    scope: row.scope,
    userId: row.user_id,
    userName: row.user_name,
    agentSlug: row.agent_slug,
    agentName: row.agent_name,
    requestedTokens: row.requested_tokens,
    currentLimitTokens: row.current_limit_tokens,
    reason: row.reason,
    status: row.status,
    requestedBy: row.requested_by,
    requestedByName: row.requested_by_name,
    decidedBy: row.decided_by,
    decidedByName: row.decided_by_name,
    decisionNote: row.decision_note,
    decidedAt: row.decided_at ? row.decided_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

function targetFields(row: {
  scope: AllocationScope;
  user_id: string | null;
  user_name: string | null;
  agent_slug: string | null;
  agent_name: string | null;
}): Record<string, unknown> {
  if (row.scope === 'member') {
    return { scope: 'member', userId: row.user_id, userName: row.user_name };
  }
  if (row.scope === 'agent') {
    return { scope: 'agent', agentSlug: row.agent_slug, agentName: row.agent_name };
  }
  return { scope: 'yard' };
}

function targetLabel(row: { scope: AllocationScope; user_name: string | null; agent_name: string | null }): string {
  if (row.scope === 'member') return row.user_name ?? 'a member';
  if (row.scope === 'agent') return row.agent_name ?? 'an agent';
  return 'the whole yard';
}

// ---------------------------------------------------------------------------
// Usage — derived from succeeded agent_runs rows in the current period
// ---------------------------------------------------------------------------

interface UsageTotalsRow {
  tokens_in: string | number | null;
  tokens_out: string | number | null;
  runs: number;
}

function bucket(row: UsageTotalsRow): UsageBucket {
  const tokensIn = Number(row.tokens_in ?? 0);
  const tokensOut = Number(row.tokens_out ?? 0);
  return { tokensIn, tokensOut, tokens: tokensIn + tokensOut, runs: row.runs };
}

const USAGE_WHERE = `r.yard_id = $1 AND r.status = 'succeeded' AND r.created_at >= $2 AND r.created_at < $3`;

async function loadUsage(db: Queryable, yardId: string, period: { start: Date; end: Date }): Promise<AllocationUsage> {
  const [totalsRes, memberRes, agentRes] = await Promise.all([
    db.query<UsageTotalsRow>(
      `SELECT coalesce(sum(coalesce(r.tokens_in, 0)), 0)::bigint AS tokens_in,
              coalesce(sum(coalesce(r.tokens_out, 0)), 0)::bigint AS tokens_out,
              count(*)::int AS runs
       FROM agent_runs r WHERE ${USAGE_WHERE}`,
      [yardId, period.start, period.end]
    ),
    db.query<UsageTotalsRow & { user_id: string; name: string }>(
      `SELECT r.requested_by AS user_id, u.name,
              coalesce(sum(coalesce(r.tokens_in, 0)), 0)::bigint AS tokens_in,
              coalesce(sum(coalesce(r.tokens_out, 0)), 0)::bigint AS tokens_out,
              count(*)::int AS runs
       FROM agent_runs r JOIN users u ON u.id = r.requested_by
       WHERE ${USAGE_WHERE}
       GROUP BY r.requested_by, u.name
       ORDER BY u.name ASC, r.requested_by ASC`,
      [yardId, period.start, period.end]
    ),
    db.query<UsageTotalsRow & { agent_slug: string; agent_name: string }>(
      `SELECT r.agent_slug, ag.name AS agent_name,
              coalesce(sum(coalesce(r.tokens_in, 0)), 0)::bigint AS tokens_in,
              coalesce(sum(coalesce(r.tokens_out, 0)), 0)::bigint AS tokens_out,
              count(*)::int AS runs
       FROM agent_runs r JOIN agents ag ON ag.slug = r.agent_slug
       WHERE ${USAGE_WHERE}
       GROUP BY r.agent_slug, ag.name
       ORDER BY ag.name ASC, r.agent_slug ASC`,
      [yardId, period.start, period.end]
    ),
  ]);
  return {
    ...bucket(totalsRes.rows[0] ?? { tokens_in: 0, tokens_out: 0, runs: 0 }),
    byMember: memberRes.rows.map((r) => ({ userId: r.user_id, name: r.name, ...bucket(r) })),
    byAgent: agentRes.rows.map((r) => ({ agentSlug: r.agent_slug, agentName: r.agent_name, ...bucket(r) })),
  };
}

async function usedTokensForScope(
  db: Queryable,
  yardId: string,
  scope: AllocationScope,
  userId: string | null,
  agentSlug: string | null,
  period: { start: Date; end: Date }
): Promise<number> {
  const res = await db.query<{ used: string | number }>(
    `SELECT coalesce(sum(coalesce(r.tokens_in, 0) + coalesce(r.tokens_out, 0)), 0)::bigint AS used
     FROM agent_runs r
     WHERE ${USAGE_WHERE}
       AND ($4 = 'yard'
            OR ($4 = 'member' AND r.requested_by = $5)
            OR ($4 = 'agent' AND r.agent_slug = $6))`,
    [yardId, period.start, period.end, scope, userId, agentSlug]
  );
  return Number(res.rows[0]?.used ?? 0);
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export async function getAllocationState(
  db: Queryable,
  opts: { yardId: string; actorUserId: string }
): Promise<AllocationState> {
  await assertYardAccess(db, opts.yardId, opts.actorUserId, 'reviewer');
  const period = currentPeriod();
  const [allocRes, usage] = await Promise.all([
    db.query<AllocationRow>(
      `${ALLOCATION_SELECT}
       WHERE a.yard_id = $1
       ORDER BY CASE a.scope WHEN 'yard' THEN 0 WHEN 'member' THEN 1 ELSE 2 END,
                lower(coalesce(u.name, ag.name, '')), a.seq`,
      [opts.yardId]
    ),
    loadUsage(db, opts.yardId, period),
  ]);
  const allocations = allocRes.rows.map((row) => {
    let used = 0;
    if (row.scope === 'yard') used = usage.tokens;
    else if (row.scope === 'member') used = usage.byMember.find((m) => m.userId === row.user_id)?.tokens ?? 0;
    else used = usage.byAgent.find((a) => a.agentSlug === row.agent_slug)?.tokens ?? 0;
    return mapAllocation(row, used);
  });
  return {
    period: { start: period.start.toISOString(), end: period.end.toISOString() },
    usage,
    allocations,
  };
}

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

interface Target {
  userId: string | null;
  agentSlug: string | null;
  name: string;
}

async function resolveTarget(
  db: Queryable,
  yardId: string,
  scope: AllocationScope,
  userId: string | undefined,
  agentSlug: string | undefined
): Promise<Target> {
  if (scope === 'yard') return { userId: null, agentSlug: null, name: 'the whole yard' };
  if (scope === 'member') {
    if (!userId) {
      throw errors.unprocessable('allocation_target_invalid', 'A member allocation needs a userId.', {
        scope,
        field: 'userId',
      });
    }
    const res = await db.query<{ name: string }>(
      `SELECT u.name
       FROM memberships m
       JOIN yards y ON y.org_id = m.org_id
       JOIN users u ON u.id = m.user_id
       WHERE y.id = $1 AND m.user_id = $2`,
      [yardId, userId]
    );
    const row = res.rows[0];
    if (!row) {
      throw errors.unprocessable('allocation_target_invalid', 'That member is not part of this organization.', {
        scope,
        field: 'userId',
        userId,
      });
    }
    return { userId, agentSlug: null, name: row.name };
  }
  if (!agentSlug) {
    throw errors.unprocessable('allocation_target_invalid', 'An agent allocation needs an agentSlug.', {
      scope,
      field: 'agentSlug',
    });
  }
  const res = await db.query<{ name: string }>('SELECT name FROM agents WHERE slug = $1 AND enabled', [agentSlug]);
  const row = res.rows[0];
  if (!row) {
    throw errors.unprocessable('allocation_target_invalid', `Agent "${agentSlug}" is not available.`, {
      scope,
      field: 'agentSlug',
      agentSlug,
    });
  }
  return { userId: null, agentSlug, name: row.name };
}

async function lockYard(db: Queryable, yardId: string): Promise<void> {
  await db.query('SELECT id FROM yards WHERE id = $1 FOR UPDATE', [yardId]);
}

async function findScopeAllocation(
  db: Queryable,
  yardId: string,
  scope: AllocationScope,
  userId: string | null,
  agentSlug: string | null
): Promise<AllocationRow | undefined> {
  const res = await db.query<AllocationRow>(
    `${ALLOCATION_SELECT}
     WHERE a.yard_id = $1 AND a.scope = $2
       AND a.user_id IS NOT DISTINCT FROM $3::uuid
       AND a.agent_slug IS NOT DISTINCT FROM $4::text`,
    [yardId, scope, userId, agentSlug]
  );
  return res.rows[0];
}

// ---------------------------------------------------------------------------
// Budgets — set / remove (supervisor+)
// ---------------------------------------------------------------------------

export async function setAllocation(
  db: Queryable,
  input: {
    yardId: string;
    actorUserId: string;
    scope: AllocationScope;
    userId?: string;
    agentSlug?: string;
    limitTokens: number;
  }
): Promise<{ allocation: Allocation; created: boolean }> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'supervisor');
  const target = await resolveTarget(db, input.yardId, input.scope, input.userId, input.agentSlug);
  // Serialize budget writes per Yard so concurrent upserts cannot race the
  // select-then-insert below.
  await lockYard(db, input.yardId);
  const existing = await findScopeAllocation(db, input.yardId, input.scope, target.userId, target.agentSlug);
  const period = currentPeriod();

  if (existing && existing.limit_tokens === input.limitTokens) {
    const used = await usedTokensForScope(db, input.yardId, input.scope, target.userId, target.agentSlug, period);
    return { allocation: mapAllocation(existing, used), created: false };
  }

  let id: string;
  if (existing) {
    await db.query(
      'UPDATE allocations SET limit_tokens = $1, set_by = $2, updated_at = now() WHERE id = $3',
      [input.limitTokens, input.actorUserId, existing.id]
    );
    id = existing.id;
  } else {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO allocations (yard_id, scope, user_id, agent_slug, limit_tokens, set_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [input.yardId, input.scope, target.userId, target.agentSlug, input.limitTokens, input.actorUserId]
    );
    id = ins.rows[0]!.id;
  }

  const rowRes = await db.query<AllocationRow>(`${ALLOCATION_SELECT} WHERE a.id = $1`, [id]);
  const row = rowRes.rows[0]!;
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'allocation.budget_set',
    subjectType: 'allocation',
    subjectId: row.id,
    payload: {
      ...targetFields(row),
      limitTokens: input.limitTokens,
      previousLimitTokens: existing ? existing.limit_tokens : null,
    },
  });
  const used = await usedTokensForScope(db, input.yardId, input.scope, target.userId, target.agentSlug, period);
  return { allocation: mapAllocation(row, used), created: !existing };
}

export async function removeAllocation(
  db: Queryable,
  input: { yardId: string; actorUserId: string; allocationId: string }
): Promise<{ removed: true }> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'supervisor');
  await lockYard(db, input.yardId);
  const res = await db.query<AllocationRow>(
    `${ALLOCATION_SELECT} WHERE a.id = $1 AND a.yard_id = $2 FOR UPDATE OF a`,
    [input.allocationId, input.yardId]
  );
  const row = res.rows[0];
  if (!row) throw errors.notFound('Allocation');
  await db.query('DELETE FROM allocations WHERE id = $1', [row.id]);
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'allocation.budget_removed',
    subjectType: 'allocation',
    subjectId: row.id,
    payload: { ...targetFields(row), previousLimitTokens: row.limit_tokens },
  });
  return { removed: true };
}

// ---------------------------------------------------------------------------
// Capacity requests
// ---------------------------------------------------------------------------

export async function listAllocationRequests(
  db: Queryable,
  yardId: string,
  opts: { actorUserId: string; status?: AllocationRequestStatus; limit: number }
): Promise<AllocationRequest[]> {
  await assertYardAccess(db, yardId, opts.actorUserId, 'reviewer');
  const params: unknown[] = [yardId];
  let statusClause = '';
  if (opts.status) {
    params.push(opts.status);
    statusClause = ` AND r.status = $${params.length}`;
  }
  params.push(opts.limit);
  const res = await db.query<AllocationRequestRow>(
    `${REQUEST_SELECT} WHERE r.yard_id = $1${statusClause} ORDER BY r.seq DESC LIMIT $${params.length}`,
    params
  );
  return res.rows.map(mapRequest);
}

export async function createAllocationRequest(
  db: Queryable,
  input: {
    yardId: string;
    actorUserId: string;
    scope: AllocationScope;
    userId?: string;
    agentSlug?: string;
    requestedTokens: number;
    reason: string;
  }
): Promise<AllocationRequest> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'builder');
  const target = await resolveTarget(db, input.yardId, input.scope, input.userId, input.agentSlug);
  await lockYard(db, input.yardId);
  const pending = await db.query(
    `SELECT 1 FROM allocation_requests
     WHERE yard_id = $1 AND scope = $2 AND status = 'pending'
       AND user_id IS NOT DISTINCT FROM $3::uuid
       AND agent_slug IS NOT DISTINCT FROM $4::text`,
    [input.yardId, input.scope, target.userId, target.agentSlug]
  );
  if ((pending.rowCount ?? 0) > 0) {
    throw new AppError(409, 'allocation_request_pending', 'A pending allocation request already exists for this scope.');
  }
  const reason = input.reason.trim();
  const ins = await db.query<{ id: string }>(
    `INSERT INTO allocation_requests (yard_id, scope, user_id, agent_slug, requested_tokens, reason, requested_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [input.yardId, input.scope, target.userId, target.agentSlug, input.requestedTokens, reason, input.actorUserId]
  );
  const id = ins.rows[0]!.id;
  const reqRes = await db.query<AllocationRequestRow>(`${REQUEST_SELECT} WHERE r.id = $1`, [id]);
  const request = mapRequest(reqRes.rows[0]!);
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'allocation.requested',
    subjectType: 'allocation_request',
    subjectId: request.id,
    payload: {
      scope: input.scope,
      ...(input.scope === 'member' ? { userId: target.userId, userName: target.name } : {}),
      ...(input.scope === 'agent' ? { agentSlug: target.agentSlug, agentName: target.name } : {}),
      requestedTokens: input.requestedTokens,
      reason,
    },
  });
  await notifyAllocationRequested(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    requestId: request.id,
    title: `${formatTokens(input.requestedTokens)} tokens/month for ${target.name}`,
    actorUserId: input.actorUserId,
  });
  return request;
}

export async function decideAllocationRequest(
  db: Queryable,
  input: {
    requestId: string;
    actorUserId: string;
    decision: 'approved' | 'rejected';
    note?: string;
  }
): Promise<{ request: AllocationRequest; allocation: Allocation | null }> {
  const lock = await db.query<
    AllocationRequestRow & { org_id: string; yard_archived_at: Date | null }
  >(
    `SELECT r.id, r.yard_id, r.scope, r.user_id, r.agent_slug, r.requested_tokens, r.reason, r.status,
            r.requested_by, r.decided_by, r.decision_note, r.decided_at, r.created_at,
            y.org_id, y.archived_at AS yard_archived_at,
            u.name AS user_name, ag.name AS agent_name,
            ru.name AS requested_by_name, du.name AS decided_by_name,
            0::int AS current_limit_tokens
     FROM allocation_requests r
     JOIN yards y ON y.id = r.yard_id
     JOIN users ru ON ru.id = r.requested_by
     LEFT JOIN users du ON du.id = r.decided_by
     LEFT JOIN users u ON u.id = r.user_id
     LEFT JOIN agents ag ON ag.slug = r.agent_slug
     WHERE r.id = $1
     FOR UPDATE OF r`,
    [input.requestId]
  );
  const row = lock.rows[0];
  if (!row) throw errors.notFound('Allocation request');

  const role = await assertOrgRole(db, row.org_id, input.actorUserId, 'supervisor');
  if (row.status !== 'pending') {
    throw new AppError(409, 'already_decided', `This allocation request is already ${row.status}.`, {
      status: row.status,
    });
  }
  if (row.yard_archived_at) {
    throw errors.unprocessable('yard_archived', 'This yard is archived and read-only. Restore the yard first.', {
      yardId: row.yard_id,
    });
  }
  if (row.requested_by === input.actorUserId && role !== 'owner' && role !== 'admin') {
    throw errors.forbidden('You cannot decide your own allocation request.');
  }

  const note = input.note?.trim() || null;
  const target = targetLabel(row);
  const title = `${formatTokens(row.requested_tokens)} tokens/month for ${target}`;

  if (input.decision === 'rejected') {
    await db.query(
      `UPDATE allocation_requests SET status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3
       WHERE id = $1`,
      [row.id, input.actorUserId, note]
    );
    await recordEvent(db, {
      orgId: row.org_id,
      yardId: row.yard_id,
      actorUserId: input.actorUserId,
      verb: 'allocation.request_rejected',
      subjectType: 'allocation_request',
      subjectId: row.id,
      payload: { ...targetFields(row), requestedTokens: row.requested_tokens, note },
    });
    await notifyUser(db, {
      orgId: row.org_id,
      yardId: row.yard_id,
      userId: row.requested_by,
      type: 'allocation.rejected',
      subjectType: 'allocation_request',
      subjectId: row.id,
      title,
      actorUserId: input.actorUserId,
    });
    return { request: await fetchRequest(db, row.id), allocation: null };
  }

  // Approved → the budget becomes the requested limit in the same transaction.
  await lockYard(db, row.yard_id);
  const existing = await findScopeAllocation(db, row.yard_id, row.scope, row.user_id, row.agent_slug);
  let allocationId: string;
  if (existing) {
    await db.query('UPDATE allocations SET limit_tokens = $1, set_by = $2, updated_at = now() WHERE id = $3', [
      row.requested_tokens,
      input.actorUserId,
      existing.id,
    ]);
    allocationId = existing.id;
  } else {
    const ins = await db.query<{ id: string }>(
      `INSERT INTO allocations (yard_id, scope, user_id, agent_slug, limit_tokens, set_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [row.yard_id, row.scope, row.user_id, row.agent_slug, row.requested_tokens, input.actorUserId]
    );
    allocationId = ins.rows[0]!.id;
  }
  await db.query(
    `UPDATE allocation_requests SET status = 'approved', decided_by = $2, decided_at = now(), decision_note = $3
     WHERE id = $1`,
    [row.id, input.actorUserId, note]
  );
  await recordEvent(db, {
    orgId: row.org_id,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'allocation.request_approved',
    subjectType: 'allocation_request',
    subjectId: row.id,
    payload: {
      ...targetFields(row),
      limitTokens: row.requested_tokens,
      previousLimitTokens: existing ? existing.limit_tokens : null,
      allocationId,
    },
  });
  await notifyUser(db, {
    orgId: row.org_id,
    yardId: row.yard_id,
    userId: row.requested_by,
    type: 'allocation.approved',
    subjectType: 'allocation_request',
    subjectId: row.id,
    title,
    actorUserId: input.actorUserId,
  });
  const allocRes = await db.query<AllocationRow>(`${ALLOCATION_SELECT} WHERE a.id = $1`, [allocationId]);
  const allocRow = allocRes.rows[0]!;
  const used = await usedTokensForScope(db, row.yard_id, row.scope, row.user_id, row.agent_slug, currentPeriod());
  return { request: await fetchRequest(db, row.id), allocation: mapAllocation(allocRow, used) };
}

async function fetchRequest(db: Queryable, id: string): Promise<AllocationRequest> {
  const res = await db.query<AllocationRequestRow>(`${REQUEST_SELECT} WHERE r.id = $1`, [id]);
  return mapRequest(res.rows[0]!);
}

// ---------------------------------------------------------------------------
// Admission check — called by Foundry before a run row is created
// ---------------------------------------------------------------------------

/**
 * Returns the allocation that refuses a new run, or null when the run may
 * start. Precedence: Yard → member → agent. A limit is "used up" when the
 * period's succeeded tokens already reach it (`used >= limit`; a zero limit
 * admits nothing). Token cost is only known after a provider call, so a run
 * that is admitted may finish above the limit, and concurrent runs may
 * overshoot together — documented in docs/13.
 */
export async function checkAllocation(
  db: Queryable,
  input: { yardId: string; actorUserId: string; agentSlug: string }
): Promise<AllocationBlock | null> {
  const allocRes = await db.query<{
    id: string;
    scope: AllocationScope;
    user_id: string | null;
    agent_slug: string | null;
    agent_name: string | null;
    limit_tokens: number;
  }>(
    `SELECT a.id, a.scope, a.user_id, a.agent_slug, ag.name AS agent_name, a.limit_tokens
     FROM allocations a
     LEFT JOIN agents ag ON ag.slug = a.agent_slug
     WHERE a.yard_id = $1
       AND (a.scope = 'yard'
            OR (a.scope = 'member' AND a.user_id = $2)
            OR (a.scope = 'agent' AND a.agent_slug = $3))
     ORDER BY CASE a.scope WHEN 'yard' THEN 0 WHEN 'member' THEN 1 ELSE 2 END`,
    [input.yardId, input.actorUserId, input.agentSlug]
  );
  if (allocRes.rows.length === 0) return null;

  const period = currentPeriod();
  const usedRes = await db.query<{ total_used: string; member_used: string; agent_used: string }>(
    `SELECT
       coalesce(sum(coalesce(r.tokens_in, 0) + coalesce(r.tokens_out, 0)), 0)::bigint AS total_used,
       coalesce(sum(coalesce(r.tokens_in, 0) + coalesce(r.tokens_out, 0))
                FILTER (WHERE r.requested_by = $2), 0)::bigint AS member_used,
       coalesce(sum(coalesce(r.tokens_in, 0) + coalesce(r.tokens_out, 0))
                FILTER (WHERE r.agent_slug = $3), 0)::bigint AS agent_used
     FROM agent_runs r
     WHERE r.yard_id = $1 AND r.status = 'succeeded' AND r.created_at >= $4 AND r.created_at < $5`,
    [input.yardId, input.actorUserId, input.agentSlug, period.start, period.end]
  );
  const used = usedRes.rows[0]!;
  for (const row of allocRes.rows) {
    const usedTokens = Number(
      row.scope === 'yard' ? used.total_used : row.scope === 'member' ? used.member_used : used.agent_used
    );
    if (usedTokens >= row.limit_tokens) {
      return {
        scope: row.scope,
        allocationId: row.id,
        limitTokens: row.limit_tokens,
        usedTokens,
        userId: row.user_id,
        agentSlug: row.agent_slug,
        agentName: row.agent_name,
      };
    }
  }
  return null;
}

/** The 422 refusal Foundry throws when `checkAllocation` blocks a run. */
export function allocationExceededError(block: AllocationBlock): AppError {
  const usage = `${block.usedTokens} of ${block.limitTokens} tokens`;
  let message: string;
  if (block.scope === 'yard') {
    message = `This yard's monthly token allocation is used up (${usage}). Ask a supervisor for more capacity.`;
  } else if (block.scope === 'member') {
    message = `Your monthly token allocation in this yard is used up (${usage}). Ask a supervisor for more capacity.`;
  } else {
    message = `The monthly token allocation for agent "${block.agentName ?? block.agentSlug}" is used up (${usage}). A supervisor can raise it.`;
  }
  const details: Record<string, unknown> = {
    scope: block.scope,
    limitTokens: block.limitTokens,
    usedTokens: block.usedTokens,
  };
  if (block.scope === 'member') details.userId = block.userId;
  if (block.scope === 'agent') details.agentSlug = block.agentSlug;
  return errors.unprocessable('allocation_exceeded', message, details);
}
