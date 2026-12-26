import type { Queryable } from '../../db/pool.ts';

export interface LogbookEventInput {
  orgId: string;
  yardId?: string | null;
  actorUserId?: string | null;
  actorAgentSlug?: string | null;
  verb: string;
  subjectType: string;
  subjectId?: string | null;
  payload?: Record<string, unknown>;
}

export interface LogbookEvent {
  id: number;
  orgId: string;
  yardId: string | null;
  actorUserId: string | null;
  actorAgentSlug: string | null;
  verb: string;
  subjectType: string;
  subjectId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

/**
 * Append an event to the Logbook. Always called with the caller's transaction
 * client so the event and the state change it describes commit atomically.
 */
export async function recordEvent(db: Queryable, e: LogbookEventInput): Promise<void> {
  await db.query(
    `INSERT INTO events (org_id, yard_id, actor_user_id, actor_agent_slug, verb, subject_type, subject_id, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      e.orgId,
      e.yardId ?? null,
      e.actorUserId ?? null,
      e.actorAgentSlug ?? null,
      e.verb,
      e.subjectType,
      e.subjectId ?? null,
      JSON.stringify(e.payload ?? {}),
    ]
  );
}

interface EventRow {
  id: string;
  org_id: string;
  yard_id: string | null;
  actor_user_id: string | null;
  actor_agent_slug: string | null;
  verb: string;
  subject_type: string;
  subject_id: string | null;
  payload: Record<string, unknown>;
  created_at: Date;
}

export function mapEvent(row: EventRow): LogbookEvent {
  return {
    id: Number(row.id),
    orgId: row.org_id,
    yardId: row.yard_id,
    actorUserId: row.actor_user_id,
    actorAgentSlug: row.actor_agent_slug,
    verb: row.verb,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    payload: row.payload,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listYardEvents(
  db: Queryable,
  yardId: string,
  opts: { limit: number; before?: number }
): Promise<{ events: LogbookEvent[]; nextBefore: number | null }> {
  const params: unknown[] = [yardId, opts.limit + 1];
  let beforeClause = '';
  if (opts.before !== undefined) {
    params.push(opts.before);
    beforeClause = `AND id < $${params.length}`;
  }
  const result = await db.query<EventRow>(
    `SELECT id, org_id, yard_id, actor_user_id, actor_agent_slug, verb, subject_type, subject_id, payload, created_at
     FROM events
     WHERE yard_id = $1 ${beforeClause}
     ORDER BY id DESC
     LIMIT $2`,
    params
  );
  const hasMore = result.rows.length > opts.limit;
  const rows = hasMore ? result.rows.slice(0, opts.limit) : result.rows;
  return {
    events: rows.map(mapEvent),
    nextBefore: hasMore ? Number(rows[rows.length - 1]!.id) : null,
  };
}
