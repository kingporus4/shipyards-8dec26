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

export const LOGBOOK_SCOPES = ['all', 'organization'] as const;
export type LogbookScope = (typeof LOGBOOK_SCOPES)[number];

export interface LogbookYardRef {
  id: string;
  name: string;
  slug: string;
  status: string;
  archivedAt: string | null;
}

export interface OrgLogbookPageResult {
  events: LogbookEvent[];
  nextBefore: number | null;
  yards: LogbookYardRef[];
}

/**
 * The organization Logbook (`OD-37`): every event recorded in the organization,
 * newest first — Yard events across all Yards plus organization-level events
 * (`yard_id IS NULL`). `scope: 'organization'` keeps only the latter.
 */
export async function listOrgEvents(
  db: Queryable,
  orgId: string,
  opts: { limit: number; before?: number; scope: LogbookScope }
): Promise<OrgLogbookPageResult> {
  const params: unknown[] = [orgId, opts.limit + 1];
  const clauses = ['org_id = $1'];
  if (opts.scope === 'organization') clauses.push('yard_id IS NULL');
  if (opts.before !== undefined) {
    params.push(opts.before);
    clauses.push(`id < $${params.length}`);
  }
  const result = await db.query<EventRow>(
    `SELECT id, org_id, yard_id, actor_user_id, actor_agent_slug, verb, subject_type, subject_id, payload, created_at
     FROM events
     WHERE ${clauses.join(' AND ')}
     ORDER BY id DESC
     LIMIT $2`,
    params
  );
  const hasMore = result.rows.length > opts.limit;
  const rows = hasMore ? result.rows.slice(0, opts.limit) : result.rows;
  const events = rows.map(mapEvent);

  const yardIds = [...new Set(events.map((e) => e.yardId).filter((v): v is string => v !== null))];
  let yards: LogbookYardRef[] = [];
  if (yardIds.length > 0) {
    const yardRes = await db.query<{ id: string; name: string; slug: string; status: string; archived_at: Date | null }>(
      `SELECT id, name, slug, status, archived_at
       FROM yards
       WHERE org_id = $1 AND id = ANY($2::uuid[])
       ORDER BY name, id`,
      [orgId, yardIds]
    );
    yards = yardRes.rows.map((y) => ({
      id: y.id,
      name: y.name,
      slug: y.slug,
      status: y.status,
      archivedAt: y.archived_at ? y.archived_at.toISOString() : null,
    }));
  }

  return {
    events,
    nextBefore: hasMore ? Number(rows[rows.length - 1]!.id) : null,
    yards,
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

/** The newest event id in a Yard — the live stream starts here when no cursor is given. */
export async function currentYardEventId(db: Queryable, yardId: string): Promise<number> {
  const res = await db.query<{ id: string }>(
    'SELECT COALESCE(MAX(id), 0)::text AS id FROM events WHERE yard_id = $1',
    [yardId]
  );
  return Number(res.rows[0]?.id ?? 0);
}

/** Events recorded after `afterId`, oldest first — used by the live stream and its catch-up. */
export async function listYardEventsAfter(
  db: Queryable,
  yardId: string,
  afterId: number,
  limit: number
): Promise<LogbookEvent[]> {
  const res = await db.query<EventRow>(
    `SELECT id, org_id, yard_id, actor_user_id, actor_agent_slug, verb, subject_type, subject_id, payload, created_at
     FROM events
     WHERE yard_id = $1 AND id > $2
     ORDER BY id ASC
     LIMIT $3`,
    [yardId, afterId, limit]
  );
  return res.rows.map(mapEvent);
}
