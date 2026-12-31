import type { Queryable } from '../../db/pool.ts';
import { errors } from '../../http/errors.ts';

export const NOTIFICATION_TYPES = [
  'review.requested',
  'review.approved',
  'review.changes_requested',
  'review.comment_added',
  'thread.comment_added',
  'thread.resolved',
  'allocation.requested',
  'allocation.approved',
  'allocation.rejected',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type NotificationSubjectType = 'review' | 'thread' | 'allocation_request';

/**
 * In-app notifications (`OD-38`, `INV-YARD-6`). Only actions that ask something
 * of a role, or report an outcome back to the person who asked, notify — every
 * other action stays silent and lives in the Logbook. Rows are created in the
 * action's own transaction, only for recipients who may already read the
 * content; read state never enters the shared Logbook.
 */
export interface Notification {
  id: string;
  seq: number;
  orgId: string;
  yardId: string | null;
  yardName: string | null;
  type: NotificationType;
  subjectType: NotificationSubjectType;
  subjectId: string;
  title: string;
  actorUserId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
}

interface NotificationRow {
  id: string;
  seq: string;
  org_id: string;
  yard_id: string | null;
  yard_name: string | null;
  type: NotificationType;
  subject_type: NotificationSubjectType;
  subject_id: string;
  title: string;
  actor_user_id: string | null;
  actor_name: string | null;
  read_at: Date | null;
  created_at: Date;
}

/** Every read joins the recipient's current membership: removed members see nothing (`INV-YARD-6`). */
const SELECT = `
  SELECT n.id, n.seq, n.org_id, n.yard_id, y.name AS yard_name, n.type, n.subject_type,
         n.subject_id, n.title, n.actor_user_id, u.name AS actor_name, n.read_at, n.created_at
  FROM notifications n
  JOIN memberships m ON m.org_id = n.org_id AND m.user_id = n.user_id
  LEFT JOIN yards y ON y.id = n.yard_id
  LEFT JOIN users u ON u.id = n.actor_user_id`;

function mapNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    seq: Number(row.seq),
    orgId: row.org_id,
    yardId: row.yard_id,
    yardName: row.yard_name,
    type: row.type,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    title: row.title,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    readAt: row.read_at ? row.read_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export interface NotifyInput {
  orgId: string;
  yardId: string;
  userId: string;
  type: NotificationType;
  subjectType: NotificationSubjectType;
  subjectId: string;
  title: string;
  actorUserId: string;
}

/** Notify one named user — skipped when they are the actor or no longer a member. */
export async function notifyUser(db: Queryable, input: NotifyInput): Promise<number> {
  if (input.userId === input.actorUserId) return 0;
  const res = await db.query(
    `INSERT INTO notifications (org_id, yard_id, user_id, type, subject_type, subject_id, title, actor_user_id)
     SELECT $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::uuid, $7::text, $8::uuid
     WHERE EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = $1::uuid AND m.user_id = $3::uuid)`,
    [
      input.orgId,
      input.yardId,
      input.userId,
      input.type,
      input.subjectType,
      input.subjectId,
      input.title,
      input.actorUserId,
    ]
  );
  return res.rowCount ?? 0;
}

/**
 * A requested review needs a decider: notify every owner, admin and supervisor
 * of the organization except the requester — the roles that may act on it.
 */
export async function notifyReviewRequested(
  db: Queryable,
  input: { orgId: string; yardId: string; reviewId: string; title: string; actorUserId: string }
): Promise<number> {
  const res = await db.query(
    `INSERT INTO notifications (org_id, yard_id, user_id, type, subject_type, subject_id, title, actor_user_id)
     SELECT $1::uuid, $2::uuid, m.user_id, 'review.requested', 'review', $3::uuid, $4::text, $5::uuid
     FROM memberships m
     WHERE m.org_id = $1::uuid AND m.role = ANY($6::text[]) AND m.user_id <> $5::uuid`,
    [input.orgId, input.yardId, input.reviewId, input.title, input.actorUserId, ['owner', 'admin', 'supervisor']]
  );
  return res.rowCount ?? 0;
}

/**
 * A capacity request needs a decider: notify every owner, admin and supervisor
 * of the organization except the requester — the roles that may act on it.
 */
export async function notifyAllocationRequested(
  db: Queryable,
  input: { orgId: string; yardId: string; requestId: string; title: string; actorUserId: string }
): Promise<number> {
  const res = await db.query(
    `INSERT INTO notifications (org_id, yard_id, user_id, type, subject_type, subject_id, title, actor_user_id)
     SELECT $1::uuid, $2::uuid, m.user_id, 'allocation.requested', 'allocation_request', $3::uuid, $4::text, $5::uuid
     FROM memberships m
     WHERE m.org_id = $1::uuid AND m.role = ANY($6::text[]) AND m.user_id <> $5::uuid`,
    [input.orgId, input.yardId, input.requestId, input.title, input.actorUserId, ['owner', 'admin', 'supervisor']]
  );
  return res.rowCount ?? 0;
}

export interface NotificationListOptions {
  userId: string;
  orgId?: string;
  unreadOnly?: boolean;
  limit: number;
  before?: number;
}

export interface NotificationListResult {
  notifications: Notification[];
  unreadCount: number;
  nextBefore: number | null;
}

export async function countUnread(db: Queryable, userId: string, orgId?: string): Promise<number> {
  const params: unknown[] = [userId];
  let orgClause = '';
  if (orgId) {
    params.push(orgId);
    orgClause = ` AND n.org_id = $${params.length}`;
  }
  const res = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n
     FROM notifications n
     JOIN memberships m ON m.org_id = n.org_id AND m.user_id = n.user_id
     WHERE n.user_id = $1 AND n.read_at IS NULL${orgClause}`,
    params
  );
  return res.rows[0]?.n ?? 0;
}

export async function listNotifications(
  db: Queryable,
  opts: NotificationListOptions
): Promise<NotificationListResult> {
  const params: unknown[] = [opts.userId];
  const clauses = ['n.user_id = $1'];
  if (opts.orgId) {
    params.push(opts.orgId);
    clauses.push(`n.org_id = $${params.length}`);
  }
  if (opts.unreadOnly) clauses.push('n.read_at IS NULL');
  if (opts.before !== undefined) {
    params.push(opts.before);
    clauses.push(`n.seq < $${params.length}`);
  }
  params.push(opts.limit + 1);
  const res = await db.query<NotificationRow>(
    `${SELECT} WHERE ${clauses.join(' AND ')} ORDER BY n.seq DESC LIMIT $${params.length}`,
    params
  );
  const hasMore = res.rows.length > opts.limit;
  const rows = hasMore ? res.rows.slice(0, opts.limit) : res.rows;
  return {
    notifications: rows.map(mapNotification),
    unreadCount: await countUnread(db, opts.userId, opts.orgId),
    nextBefore: hasMore ? Number(rows[rows.length - 1]!.seq) : null,
  };
}

/** Marks one notification read. Idempotent; not a member or not the recipient → 404. */
export async function markNotificationRead(
  db: Queryable,
  input: { notificationId: string; userId: string }
): Promise<Notification> {
  await db.query(
    `UPDATE notifications n SET read_at = now()
     WHERE n.id = $1 AND n.user_id = $2 AND n.read_at IS NULL
       AND EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = n.org_id AND m.user_id = $2)`,
    [input.notificationId, input.userId]
  );
  const res = await db.query<NotificationRow>(`${SELECT} WHERE n.id = $1 AND n.user_id = $2`, [
    input.notificationId,
    input.userId,
  ]);
  const row = res.rows[0];
  if (!row) throw errors.notFound('Notification');
  return mapNotification(row);
}

export async function markAllNotificationsRead(
  db: Queryable,
  opts: { userId: string; orgId?: string }
): Promise<{ updated: number; unreadCount: number }> {
  const params: unknown[] = [opts.userId];
  let orgClause = '';
  if (opts.orgId) {
    params.push(opts.orgId);
    orgClause = ` AND n.org_id = $${params.length}`;
  }
  const res = await db.query(
    `UPDATE notifications n SET read_at = now()
     WHERE n.user_id = $1 AND n.read_at IS NULL${orgClause}
       AND EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = n.org_id AND m.user_id = $1)`,
    params
  );
  return { updated: res.rowCount ?? 0, unreadCount: await countUnread(db, opts.userId, opts.orgId) };
}

// ----- Stream cursors --------------------------------------------------------

export async function currentNotificationSeq(db: Queryable, userId: string): Promise<number> {
  const res = await db.query<{ seq: string }>(
    'SELECT COALESCE(MAX(seq), 0)::text AS seq FROM notifications WHERE user_id = $1',
    [userId]
  );
  return Number(res.rows[0]?.seq ?? 0);
}

export async function listNotificationsAfter(
  db: Queryable,
  userId: string,
  afterSeq: number,
  limit: number
): Promise<Notification[]> {
  const res = await db.query<NotificationRow>(
    `${SELECT} WHERE n.user_id = $1 AND n.seq > $2 ORDER BY n.seq ASC LIMIT $3`,
    [userId, afterSeq, limit]
  );
  return res.rows.map(mapNotification);
}
