import type { Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { assertYardAccess, assertYardWritable } from '../keel/service.ts';
import { recordEvent } from '../logbook/service.ts';
import { notifyReviewRequested, notifyUser } from './notifications.ts';

export const DOCUMENT_KINDS = ['requirements', 'architecture', 'api', 'runbook', 'handover', 'note'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const THREAD_STATUSES = ['open', 'resolved'] as const;
export type ThreadStatus = (typeof THREAD_STATUSES)[number];

export const DECISION_STATUSES = ['active', 'superseded'] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const REVIEW_STATUSES = ['requested', 'approved', 'changes_requested'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_DECISIONS = ['approved', 'changes_requested'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export interface Thread {
  id: string;
  yardId: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  title: string;
  body: string;
  status: ThreadStatus;
  createdBy: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  commentCount: number;
}

export interface ThreadComment {
  id: string;
  threadId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
}

export interface Decision {
  id: string;
  yardId: string;
  title: string;
  rationale: string;
  status: DecisionStatus;
  deliverableId: string | null;
  deliverableTitle: string | null;
  sourceThreadId: string | null;
  sourceThreadTitle: string | null;
  supersedesId: string | null;
  supersedesTitle: string | null;
  supersededById: string | null;
  supersededByTitle: string | null;
  createdBy: string;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  yardId: string;
  title: string;
  kind: DocumentKind;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Document extends DocumentSummary {
  body: string;
}

export interface DocumentVersionMeta {
  version: number;
  title: string;
  kind: DocumentKind;
  createdBy: string;
  createdAt: string;
}

export interface DocumentVersion extends DocumentVersionMeta {
  documentId: string;
  body: string;
}

export interface DocumentDetail {
  document: Document;
  versions: DocumentVersionMeta[];
}

export interface Review {
  id: string;
  yardId: string;
  title: string;
  summary: string;
  status: ReviewStatus;
  deliverableId: string | null;
  deliverableTitle: string | null;
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  commentCount: number;
}

export interface ReviewComment {
  id: string;
  reviewId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
}

export interface ReviewDetail {
  review: Review;
  comments: ReviewComment[];
}

/** Detail views return the newest comments only; full history lives in the Logbook. */
export const COMMENT_PAGE_LIMIT = 200;
/** Document detail lists the newest versions; older ones are fetched one at a time. */
export const VERSION_HISTORY_LIMIT = 50;

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

// ----- Threads ---------------------------------------------------------------

interface ThreadRow {
  id: string;
  yard_id: string;
  deliverable_id: string | null;
  deliverable_title?: string | null;
  comment_count?: number;
  title: string;
  body: string;
  status: ThreadStatus;
  created_by: string;
  created_at: Date;
  resolved_at: Date | null;
  resolved_by: string | null;
}

interface ThreadCommentRow {
  id: string;
  thread_id: string;
  author_user_id: string;
  body: string;
  created_at: Date;
}

function mapThread(row: ThreadRow): Thread {
  return {
    id: row.id,
    yardId: row.yard_id,
    deliverableId: row.deliverable_id,
    deliverableTitle: row.deliverable_title ?? null,
    title: row.title,
    body: row.body,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
    resolvedAt: iso(row.resolved_at),
    resolvedBy: row.resolved_by,
    commentCount: row.comment_count ?? 0,
  };
}

function mapThreadComment(row: ThreadCommentRow): ThreadComment {
  return {
    id: row.id,
    threadId: row.thread_id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}

const THREAD_SELECT = `SELECT t.*, d.title AS deliverable_title,
    (SELECT count(*)::int FROM thread_comments c WHERE c.thread_id = t.id) AS comment_count
  FROM threads t
  LEFT JOIN deliverables d ON d.id = t.deliverable_id`;

async function fetchThread(db: Queryable, threadId: string): Promise<Thread> {
  const res = await db.query<ThreadRow>(`${THREAD_SELECT} WHERE t.id = $1`, [threadId]);
  return mapThread(res.rows[0]!);
}

function invalidReference(field: string, id: string, message: string): AppError {
  return errors.unprocessable('invalid_reference', message, { field, id });
}

async function resolveDeliverableRef(
  db: Queryable,
  yardId: string,
  deliverableId: string | null
): Promise<{ id: string; title: string } | null> {
  if (!deliverableId) return null;
  const res = await db.query<{ id: string; title: string }>(
    'SELECT id, title FROM deliverables WHERE id = $1 AND yard_id = $2',
    [deliverableId, yardId]
  );
  const row = res.rows[0];
  if (!row) {
    throw invalidReference('deliverableId', deliverableId, 'The referenced deliverable does not belong to this yard.');
  }
  return row;
}

export async function createThread(
  db: Queryable,
  input: {
    yardId: string;
    actorUserId: string;
    title: string;
    body: string;
    deliverableId?: string | null;
  }
): Promise<Thread> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'builder');
  const deliverable = await resolveDeliverableRef(db, input.yardId, input.deliverableId ?? null);
  const ins = await db.query<ThreadRow>(
    `INSERT INTO threads (yard_id, deliverable_id, title, body, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [input.yardId, deliverable?.id ?? null, input.title, input.body, input.actorUserId]
  );
  const thread = await fetchThread(db, ins.rows[0]!.id);
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'thread.created',
    subjectType: 'thread',
    subjectId: thread.id,
    payload: {
      title: thread.title,
      deliverableId: thread.deliverableId,
      deliverableTitle: thread.deliverableTitle,
    },
  });
  return thread;
}

export async function listThreads(
  db: Queryable,
  yardId: string,
  opts: { actorUserId: string; limit: number; status?: ThreadStatus; deliverableId?: string }
): Promise<Thread[]> {
  await assertYardAccess(db, yardId, opts.actorUserId, 'reviewer');
  const params: unknown[] = [yardId];
  const clauses = ['t.yard_id = $1'];
  if (opts.status) {
    params.push(opts.status);
    clauses.push(`t.status = $${params.length}`);
  }
  if (opts.deliverableId) {
    params.push(opts.deliverableId);
    clauses.push(`t.deliverable_id = $${params.length}`);
  }
  params.push(opts.limit);
  const res = await db.query<ThreadRow>(
    `${THREAD_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY t.seq DESC LIMIT $${params.length}`,
    params
  );
  return res.rows.map(mapThread);
}

export async function getThreadDetail(
  db: Queryable,
  threadId: string,
  actorUserId: string
): Promise<{ thread: Thread; comments: ThreadComment[]; decisions: Decision[] }> {
  const res = await db.query<ThreadRow>(`${THREAD_SELECT} WHERE t.id = $1`, [threadId]);
  const row = res.rows[0];
  if (!row) throw errors.notFound('Thread');
  await assertYardAccess(db, row.yard_id, actorUserId, 'reviewer');
  const commentRes = await db.query<ThreadCommentRow>(
    `SELECT * FROM (
       SELECT * FROM thread_comments WHERE thread_id = $1 ORDER BY seq DESC LIMIT $2
     ) recent ORDER BY seq ASC`,
    [threadId, COMMENT_PAGE_LIMIT]
  );
  const decisionRes = await db.query<DecisionRow>(
    `${DECISION_SELECT} WHERE dec.yard_id = $1 AND dec.thread_id = $2 ORDER BY dec.seq ASC`,
    [row.yard_id, threadId]
  );
  return {
    thread: mapThread(row),
    comments: commentRes.rows.map(mapThreadComment),
    decisions: decisionRes.rows.map(mapDecision),
  };
}

export async function addThreadComment(
  db: Queryable,
  input: { threadId: string; actorUserId: string; body: string }
): Promise<ThreadComment> {
  const lock = await db.query<ThreadRow>('SELECT * FROM threads WHERE id = $1 FOR UPDATE', [input.threadId]);
  const row = lock.rows[0];
  if (!row) throw errors.notFound('Thread');
  const access = await assertYardWritable(db, row.yard_id, input.actorUserId, 'builder');
  if (row.status === 'resolved') {
    throw errors.unprocessable('thread_resolved', 'This thread is resolved. Reopen it to add comments.', {
      threadId: row.id,
    });
  }
  const ins = await db.query<ThreadCommentRow>(
    'INSERT INTO thread_comments (thread_id, author_user_id, body) VALUES ($1, $2, $3) RETURNING *',
    [input.threadId, input.actorUserId, input.body]
  );
  const comment = mapThreadComment(ins.rows[0]!);
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'thread.comment_added',
    subjectType: 'thread',
    subjectId: row.id,
    payload: { title: row.title, commentId: comment.id },
  });
  await notifyUser(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    userId: row.created_by,
    type: 'thread.comment_added',
    subjectType: 'thread',
    subjectId: row.id,
    title: row.title,
    actorUserId: input.actorUserId,
  });
  return comment;
}

export async function setThreadResolved(
  db: Queryable,
  input: { threadId: string; actorUserId: string; resolved: boolean }
): Promise<Thread> {
  const lock = await db.query<ThreadRow>('SELECT * FROM threads WHERE id = $1 FOR UPDATE', [input.threadId]);
  const row = lock.rows[0];
  if (!row) throw errors.notFound('Thread');
  const access = await assertYardWritable(db, row.yard_id, input.actorUserId, 'builder');
  const isResolved = row.status === 'resolved';
  if (isResolved === input.resolved) return fetchThread(db, row.id);

  await db.query(
    `UPDATE threads
     SET status = $2,
         resolved_at = CASE WHEN $3 THEN now() ELSE NULL END,
         resolved_by = CASE WHEN $3 THEN $4::uuid ELSE NULL END
     WHERE id = $1`,
    [row.id, input.resolved ? 'resolved' : 'open', input.resolved, input.actorUserId]
  );
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: input.resolved ? 'thread.resolved' : 'thread.reopened',
    subjectType: 'thread',
    subjectId: row.id,
    payload: { title: row.title },
  });
  if (input.resolved) {
    await notifyUser(db, {
      orgId: access.orgId,
      yardId: row.yard_id,
      userId: row.created_by,
      type: 'thread.resolved',
      subjectType: 'thread',
      subjectId: row.id,
      title: row.title,
      actorUserId: input.actorUserId,
    });
  }
  return fetchThread(db, row.id);
}

// ----- Documents -------------------------------------------------------------

interface DocumentRow {
  id: string;
  yard_id: string;
  title: string;
  kind: DocumentKind;
  body?: string;
  version: number;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
}

interface DocumentVersionRow {
  id: string;
  document_id: string;
  version: number;
  title: string;
  kind: DocumentKind;
  body: string;
  created_by: string;
  created_at: Date;
}

function mapDocumentSummary(row: DocumentRow): DocumentSummary {
  return {
    id: row.id,
    yardId: row.yard_id,
    title: row.title,
    kind: row.kind,
    version: row.version,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function mapDocument(row: DocumentRow): Document {
  return { ...mapDocumentSummary(row), body: row.body ?? '' };
}

function mapVersionMeta(row: DocumentVersionRow): DocumentVersionMeta {
  return {
    version: row.version,
    title: row.title,
    kind: row.kind,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
  };
}

function mapVersion(row: DocumentVersionRow): DocumentVersion {
  return { documentId: row.document_id, ...mapVersionMeta(row), body: row.body };
}

const documentVersionConflict = (currentVersion: number) =>
  new AppError(409, 'version_conflict', 'The document was modified by someone else. Reload and retry.', {
    currentVersion,
  });

export async function createDocument(
  db: Queryable,
  input: { yardId: string; actorUserId: string; title: string; kind: DocumentKind; body: string }
): Promise<Document> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'builder');
  const ins = await db.query<DocumentRow>(
    `INSERT INTO documents (yard_id, title, kind, body, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $5)
     RETURNING *`,
    [input.yardId, input.title, input.kind, input.body, input.actorUserId]
  );
  const row = ins.rows[0]!;
  await db.query(
    `INSERT INTO document_versions (document_id, version, title, kind, body, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [row.id, row.version, row.title, row.kind, row.body ?? '', input.actorUserId]
  );
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'document.created',
    subjectType: 'document',
    subjectId: row.id,
    payload: { title: row.title, kind: row.kind, version: row.version },
  });
  return mapDocument(row);
}

export async function listDocuments(
  db: Queryable,
  yardId: string,
  opts: { actorUserId: string; limit: number; kind?: DocumentKind }
): Promise<DocumentSummary[]> {
  await assertYardAccess(db, yardId, opts.actorUserId, 'reviewer');
  const params: unknown[] = [yardId];
  const clauses = ['yard_id = $1'];
  if (opts.kind) {
    params.push(opts.kind);
    clauses.push(`kind = $${params.length}`);
  }
  params.push(opts.limit);
  const res = await db.query<DocumentRow>(
    `SELECT id, yard_id, title, kind, version, created_by, updated_by, created_at, updated_at
     FROM documents
     WHERE ${clauses.join(' AND ')}
     ORDER BY updated_at DESC, seq DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows.map(mapDocumentSummary);
}

export async function getDocumentDetail(
  db: Queryable,
  documentId: string,
  actorUserId: string
): Promise<DocumentDetail> {
  const res = await db.query<DocumentRow>('SELECT * FROM documents WHERE id = $1', [documentId]);
  const row = res.rows[0];
  if (!row) throw errors.notFound('Document');
  await assertYardAccess(db, row.yard_id, actorUserId, 'reviewer');
  const versions = await db.query<DocumentVersionRow>(
    `SELECT * FROM document_versions WHERE document_id = $1 ORDER BY version DESC LIMIT $2`,
    [documentId, VERSION_HISTORY_LIMIT]
  );
  return { document: mapDocument(row), versions: versions.rows.map(mapVersionMeta) };
}

export async function getDocumentVersion(
  db: Queryable,
  documentId: string,
  version: number,
  actorUserId: string
): Promise<DocumentVersion> {
  const docRes = await db.query<{ yard_id: string }>('SELECT yard_id FROM documents WHERE id = $1', [documentId]);
  const doc = docRes.rows[0];
  if (!doc) throw errors.notFound('Document');
  await assertYardAccess(db, doc.yard_id, actorUserId, 'reviewer');
  const res = await db.query<DocumentVersionRow>(
    'SELECT * FROM document_versions WHERE document_id = $1 AND version = $2',
    [documentId, version]
  );
  const row = res.rows[0];
  if (!row) throw errors.notFound('Document version');
  return mapVersion(row);
}

export async function updateDocument(
  db: Queryable,
  input: {
    documentId: string;
    actorUserId: string;
    expectedVersion: number;
    patch: { title?: string; kind?: DocumentKind; body?: string };
  }
): Promise<Document> {
  const res = await db.query<DocumentRow>('SELECT * FROM documents WHERE id = $1 FOR UPDATE', [input.documentId]);
  const row = res.rows[0];
  if (!row) throw errors.notFound('Document');
  const access = await assertYardWritable(db, row.yard_id, input.actorUserId, 'builder');
  if (row.version !== input.expectedVersion) throw documentVersionConflict(row.version);

  const title = input.patch.title ?? row.title;
  const kind = input.patch.kind ?? row.kind;
  const body = input.patch.body ?? row.body ?? '';
  const fields: string[] = [];
  if (title !== row.title) fields.push('title');
  if (kind !== row.kind) fields.push('kind');
  if (body !== row.body) fields.push('body');
  if (fields.length === 0) return mapDocument(row);

  const upd = await db.query<DocumentRow>(
    `UPDATE documents
     SET title = $2, kind = $3, body = $4, version = version + 1, updated_by = $5, updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [row.id, title, kind, body, input.actorUserId]
  );
  const updated = upd.rows[0]!;
  await db.query(
    `INSERT INTO document_versions (document_id, version, title, kind, body, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [updated.id, updated.version, updated.title, updated.kind, body, input.actorUserId]
  );
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'document.updated',
    subjectType: 'document',
    subjectId: updated.id,
    payload: { title: updated.title, version: updated.version, fields },
  });
  return mapDocument(updated);
}

// ----- Decisions -------------------------------------------------------------

interface DecisionRow {
  id: string;
  yard_id: string;
  title: string;
  rationale: string;
  status: DecisionStatus;
  deliverable_id: string | null;
  deliverable_title?: string | null;
  thread_id: string | null;
  source_thread_title?: string | null;
  supersedes_id: string | null;
  supersedes_title?: string | null;
  superseded_by_id: string | null;
  superseded_by_title?: string | null;
  created_by: string;
  created_at: Date;
}

function mapDecision(row: DecisionRow): Decision {
  return {
    id: row.id,
    yardId: row.yard_id,
    title: row.title,
    rationale: row.rationale,
    status: row.status,
    deliverableId: row.deliverable_id,
    deliverableTitle: row.deliverable_title ?? null,
    sourceThreadId: row.thread_id,
    sourceThreadTitle: row.source_thread_title ?? null,
    supersedesId: row.supersedes_id,
    supersedesTitle: row.supersedes_title ?? null,
    supersededById: row.superseded_by_id,
    supersededByTitle: row.superseded_by_title ?? null,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
  };
}

const DECISION_SELECT = `SELECT dec.*,
    d.title AS deliverable_title,
    t.title AS source_thread_title,
    sup.title AS supersedes_title,
    byd.title AS superseded_by_title
  FROM decisions dec
  LEFT JOIN deliverables d ON d.id = dec.deliverable_id
  LEFT JOIN threads t ON t.id = dec.thread_id
  LEFT JOIN decisions sup ON sup.id = dec.supersedes_id
  LEFT JOIN decisions byd ON byd.id = dec.superseded_by_id`;

async function fetchDecision(db: Queryable, decisionId: string): Promise<Decision> {
  const res = await db.query<DecisionRow>(`${DECISION_SELECT} WHERE dec.id = $1`, [decisionId]);
  return mapDecision(res.rows[0]!);
}

export async function recordDecision(
  db: Queryable,
  input: {
    yardId: string;
    actorUserId: string;
    title: string;
    rationale: string;
    deliverableId?: string | null;
    threadId?: string | null;
    supersedesId?: string | null;
  }
): Promise<Decision> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'builder');
  const deliverable = await resolveDeliverableRef(db, input.yardId, input.deliverableId ?? null);

  let sourceThread: { id: string; title: string } | null = null;
  if (input.threadId) {
    const res = await db.query<{ id: string; title: string }>(
      'SELECT id, title FROM threads WHERE id = $1 AND yard_id = $2',
      [input.threadId, input.yardId]
    );
    const row = res.rows[0];
    if (!row) {
      throw invalidReference('threadId', input.threadId, 'The referenced thread does not belong to this yard.');
    }
    sourceThread = row;
  }

  let target: { id: string; title: string } | null = null;
  if (input.supersedesId) {
    const res = await db.query<{ id: string; title: string; status: DecisionStatus }>(
      'SELECT id, title, status FROM decisions WHERE id = $1 AND yard_id = $2 FOR UPDATE',
      [input.supersedesId, input.yardId]
    );
    const row = res.rows[0];
    if (!row) {
      throw invalidReference(
        'supersedesId',
        input.supersedesId,
        'The decision being superseded does not belong to this yard.'
      );
    }
    if (row.status !== 'active') {
      throw errors.unprocessable(
        'decision_already_superseded',
        'That decision has already been superseded. Supersede the newer decision instead.',
        { decisionId: row.id }
      );
    }
    target = row;
  }

  const ins = await db.query<DecisionRow>(
    `INSERT INTO decisions (yard_id, deliverable_id, thread_id, title, rationale, supersedes_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      input.yardId,
      deliverable?.id ?? null,
      sourceThread?.id ?? null,
      input.title,
      input.rationale,
      target?.id ?? null,
      input.actorUserId,
    ]
  );
  const row = ins.rows[0]!;
  if (target) {
    await db.query(`UPDATE decisions SET status = 'superseded', superseded_by_id = $2 WHERE id = $1`, [
      target.id,
      row.id,
    ]);
  }
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'decision.recorded',
    subjectType: 'decision',
    subjectId: row.id,
    payload: {
      title: row.title,
      deliverableTitle: deliverable?.title ?? null,
      sourceThreadTitle: sourceThread?.title ?? null,
      supersedesTitle: target?.title ?? null,
    },
  });
  if (target) {
    await recordEvent(db, {
      orgId: access.orgId,
      yardId: input.yardId,
      actorUserId: input.actorUserId,
      verb: 'decision.superseded',
      subjectType: 'decision',
      subjectId: target.id,
      payload: { title: target.title, supersededBy: row.id, supersededByTitle: row.title },
    });
  }
  return fetchDecision(db, row.id);
}

export async function listDecisions(
  db: Queryable,
  yardId: string,
  opts: { actorUserId: string; limit: number; status?: DecisionStatus; deliverableId?: string }
): Promise<Decision[]> {
  await assertYardAccess(db, yardId, opts.actorUserId, 'reviewer');
  const params: unknown[] = [yardId];
  const clauses = ['dec.yard_id = $1'];
  if (opts.status) {
    params.push(opts.status);
    clauses.push(`dec.status = $${params.length}`);
  }
  if (opts.deliverableId) {
    params.push(opts.deliverableId);
    clauses.push(`dec.deliverable_id = $${params.length}`);
  }
  params.push(opts.limit);
  const res = await db.query<DecisionRow>(
    `${DECISION_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY dec.seq DESC LIMIT $${params.length}`,
    params
  );
  return res.rows.map(mapDecision);
}

// ----- Reviews ---------------------------------------------------------------

interface ReviewRow {
  id: string;
  yard_id: string;
  deliverable_id: string | null;
  deliverable_title?: string | null;
  comment_count?: number;
  title: string;
  summary: string;
  status: ReviewStatus;
  requested_by: string;
  decided_by: string | null;
  decision_note: string | null;
  decided_at: Date | null;
  created_at: Date;
}

interface ReviewCommentRow {
  id: string;
  review_id: string;
  author_user_id: string;
  body: string;
  created_at: Date;
}

function mapReview(row: ReviewRow): Review {
  return {
    id: row.id,
    yardId: row.yard_id,
    title: row.title,
    summary: row.summary,
    status: row.status,
    deliverableId: row.deliverable_id,
    deliverableTitle: row.deliverable_title ?? null,
    requestedBy: row.requested_by,
    decidedBy: row.decided_by,
    decidedAt: iso(row.decided_at),
    decisionNote: row.decision_note,
    createdAt: row.created_at.toISOString(),
    commentCount: row.comment_count ?? 0,
  };
}

function mapReviewComment(row: ReviewCommentRow): ReviewComment {
  return {
    id: row.id,
    reviewId: row.review_id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}

const REVIEW_SELECT = `SELECT r.*, d.title AS deliverable_title,
    (SELECT count(*)::int FROM review_comments c WHERE c.review_id = r.id) AS comment_count
  FROM reviews r
  LEFT JOIN deliverables d ON d.id = r.deliverable_id`;

async function fetchReview(db: Queryable, reviewId: string): Promise<Review> {
  const res = await db.query<ReviewRow>(`${REVIEW_SELECT} WHERE r.id = $1`, [reviewId]);
  return mapReview(res.rows[0]!);
}

export async function requestReview(
  db: Queryable,
  input: {
    yardId: string;
    actorUserId: string;
    title: string;
    summary?: string;
    deliverableId?: string | null;
  }
): Promise<Review> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'builder');
  const deliverable = await resolveDeliverableRef(db, input.yardId, input.deliverableId ?? null);
  const ins = await db.query<ReviewRow>(
    `INSERT INTO reviews (yard_id, deliverable_id, title, summary, requested_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [input.yardId, deliverable?.id ?? null, input.title, input.summary ?? '', input.actorUserId]
  );
  const review = await fetchReview(db, ins.rows[0]!.id);
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'review.requested',
    subjectType: 'review',
    subjectId: review.id,
    payload: { title: review.title, deliverableTitle: review.deliverableTitle },
  });
  await notifyReviewRequested(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    reviewId: review.id,
    title: review.title,
    actorUserId: input.actorUserId,
  });
  return review;
}

export async function listReviews(
  db: Queryable,
  yardId: string,
  opts: { actorUserId: string; limit: number; status?: ReviewStatus; deliverableId?: string }
): Promise<Review[]> {
  await assertYardAccess(db, yardId, opts.actorUserId, 'reviewer');
  const params: unknown[] = [yardId];
  const clauses = ['r.yard_id = $1'];
  if (opts.status) {
    params.push(opts.status);
    clauses.push(`r.status = $${params.length}`);
  }
  if (opts.deliverableId) {
    params.push(opts.deliverableId);
    clauses.push(`r.deliverable_id = $${params.length}`);
  }
  params.push(opts.limit);
  const res = await db.query<ReviewRow>(
    `${REVIEW_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY r.seq DESC LIMIT $${params.length}`,
    params
  );
  return res.rows.map(mapReview);
}

export async function getReviewDetail(
  db: Queryable,
  reviewId: string,
  actorUserId: string
): Promise<ReviewDetail> {
  const res = await db.query<ReviewRow>(`${REVIEW_SELECT} WHERE r.id = $1`, [reviewId]);
  const row = res.rows[0];
  if (!row) throw errors.notFound('Review');
  await assertYardAccess(db, row.yard_id, actorUserId, 'reviewer');
  const commentRes = await db.query<ReviewCommentRow>(
    `SELECT * FROM (
       SELECT * FROM review_comments WHERE review_id = $1 ORDER BY seq DESC LIMIT $2
     ) recent ORDER BY seq ASC`,
    [reviewId, COMMENT_PAGE_LIMIT]
  );
  return { review: mapReview(row), comments: commentRes.rows.map(mapReviewComment) };
}

export async function addReviewComment(
  db: Queryable,
  input: { reviewId: string; actorUserId: string; body: string }
): Promise<ReviewComment> {
  const lock = await db.query<ReviewRow>('SELECT * FROM reviews WHERE id = $1 FOR UPDATE', [input.reviewId]);
  const row = lock.rows[0];
  if (!row) throw errors.notFound('Review');
  const access = await assertYardWritable(db, row.yard_id, input.actorUserId, 'builder');
  if (row.status !== 'requested') {
    throw errors.unprocessable('review_decided', 'This review is already decided. Comments are closed.', {
      reviewId: row.id,
      status: row.status,
    });
  }
  const ins = await db.query<ReviewCommentRow>(
    'INSERT INTO review_comments (review_id, author_user_id, body) VALUES ($1, $2, $3) RETURNING *',
    [input.reviewId, input.actorUserId, input.body]
  );
  const comment = mapReviewComment(ins.rows[0]!);
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'review.comment_added',
    subjectType: 'review',
    subjectId: row.id,
    payload: { title: row.title, commentId: comment.id },
  });
  await notifyUser(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    userId: row.requested_by,
    type: 'review.comment_added',
    subjectType: 'review',
    subjectId: row.id,
    title: row.title,
    actorUserId: input.actorUserId,
  });
  return comment;
}

export async function decideReview(
  db: Queryable,
  input: { reviewId: string; actorUserId: string; decision: ReviewDecision; note?: string }
): Promise<Review> {
  const lock = await db.query<ReviewRow>('SELECT * FROM reviews WHERE id = $1 FOR UPDATE', [input.reviewId]);
  const row = lock.rows[0];
  if (!row) throw errors.notFound('Review');
  const access = await assertYardWritable(db, row.yard_id, input.actorUserId, 'supervisor');
  if (row.status !== 'requested') {
    throw new AppError(
      409,
      'already_decided',
      `This review is already ${row.status === 'approved' ? 'approved' : 'decided (changes requested)'}.`,
      { status: row.status }
    );
  }
  if (row.requested_by === input.actorUserId && access.role !== 'owner' && access.role !== 'admin') {
    throw errors.forbidden('You cannot decide your own review request.');
  }
  const note = input.note?.trim() || null;
  await db.query(
    `UPDATE reviews
     SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4
     WHERE id = $1`,
    [row.id, input.decision, input.actorUserId, note]
  );
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: input.decision === 'approved' ? 'review.approved' : 'review.changes_requested',
    subjectType: 'review',
    subjectId: row.id,
    payload: { title: row.title, note },
  });
  await notifyUser(db, {
    orgId: access.orgId,
    yardId: row.yard_id,
    userId: row.requested_by,
    type: input.decision === 'approved' ? 'review.approved' : 'review.changes_requested',
    subjectType: 'review',
    subjectId: row.id,
    title: row.title,
    actorUserId: input.actorUserId,
  });
  return fetchReview(db, row.id);
}
