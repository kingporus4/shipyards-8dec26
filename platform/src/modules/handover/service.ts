import type { Queryable } from '../../db/pool.ts';
import { errors } from '../../http/errors.ts';
import type { EvidenceKind } from '../evidence/service.ts';
import type { DeliverableStatus, YardStatus } from '../keel/lifecycle.ts';
import { computeMomentum, type WorkspaceMomentum } from '../keel/momentum.ts';
import {
  assertYardAccess,
  assertYardWritable,
  deriveReviewState,
  type DeliverableOwner,
  type DependencyRef,
  type ReviewState,
  type Yard,
} from '../keel/service.ts';
import { recordEvent } from '../logbook/service.ts';
import type { DocumentKind } from '../wardroom/service.ts';

/**
 * Handovers (M2.5, `OD-39`; INV-YARD-4). A handover is an immutable snapshot of
 * a Yard's record at the moment it is generated — structured sections built
 * deterministically from persisted rows — plus an optional note from the person
 * handing over. It is never edited; a later handover is a new snapshot.
 */

export const HANDOVER_NOTE_MAX = 4000;
export const HANDOVER_DELIVERABLE_LIMIT = 200;
export const HANDOVER_EVIDENCE_LIMIT = 200;
export const HANDOVER_DOCUMENT_LIMIT = 100;
export const HANDOVER_DECISION_LIMIT = 50;
export const HANDOVER_THREAD_LIMIT = 50;
export const HANDOVER_REVIEW_LIMIT = 50;
export const HANDOVER_LIST_DEFAULT = 20;
export const HANDOVER_LIST_MAX = 50;

export interface HandoverPerson {
  userId: string;
  name: string;
}

export interface HandoverEvidenceLink {
  evidenceId: string;
  deliverableId: string | null;
  kind: EvidenceKind;
  source: string;
  externalRef: string;
  url: string | null;
  observedAt: string;
}

export interface HandoverStage {
  id: string;
  title: string;
  completed: boolean;
  completedAt: string | null;
}

export interface HandoverDeliverable {
  id: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  owner: DeliverableOwner | null;
  contract: { domainConstraint: string; architecturalBoundary: string; definitionOfDone: string };
  stages: HandoverStage[];
  progress: { completed: number; total: number };
  reviewState: ReviewState;
  blocked: boolean;
  dependsOn: DependencyRef[];
  blockedBy: DependencyRef[];
  evidence: HandoverEvidenceLink[];
  updatedAt: string;
}

export interface HandoverDecision {
  id: string;
  title: string;
  rationale: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  sourceThreadId: string | null;
  sourceThreadTitle: string | null;
  createdBy: HandoverPerson | null;
  createdAt: string;
}

export interface HandoverThread {
  id: string;
  title: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  createdBy: HandoverPerson | null;
  commentCount: number;
  createdAt: string;
}

export interface HandoverReview {
  id: string;
  title: string;
  summary: string;
  deliverableId: string | null;
  deliverableTitle: string | null;
  requestedBy: HandoverPerson | null;
  createdAt: string;
}

export interface HandoverDocument {
  id: string;
  title: string;
  kind: DocumentKind;
  version: number;
  updatedBy: HandoverPerson | null;
  updatedAt: string;
}

export interface HandoverCounts {
  /** Active (non-archived) deliverables in the Yard when the handover was generated. */
  deliverables: number;
  deliverablesByStatus: Record<DeliverableStatus, number>;
  archivedDeliverables: number;
  evidence: number;
  activeDecisions: number;
  openThreads: number;
  requestedReviews: number;
  documents: number;
  logbookEvents: number;
}

export interface HandoverLogbookCursor {
  eventCount: number;
  latestEventId: number | null;
  latestEventAt: string | null;
}

export interface HandoverTruncated {
  deliverables: boolean;
  evidence: boolean;
  decisions: boolean;
  threads: boolean;
  reviews: boolean;
  documents: boolean;
}

export interface HandoverSnapshot {
  yard: {
    id: string;
    name: string;
    slug: string;
    productBrief: string;
    status: YardStatus;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  momentum: WorkspaceMomentum;
  counts: HandoverCounts;
  deliverables: HandoverDeliverable[];
  evidence: HandoverEvidenceLink[];
  decisions: HandoverDecision[];
  threads: HandoverThread[];
  reviews: HandoverReview[];
  documents: HandoverDocument[];
  logbook: HandoverLogbookCursor;
  truncated: HandoverTruncated;
}

export interface HandoverSummary {
  id: string;
  yardId: string;
  note: string;
  generatedBy: string;
  generatedByName: string;
  createdAt: string;
  counts: HandoverCounts;
  logbook: HandoverLogbookCursor;
}

export interface Handover extends HandoverSummary {
  snapshot: HandoverSnapshot;
}

interface HandoverRow {
  id: string;
  yard_id: string;
  note: string;
  snapshot: HandoverSnapshot;
  generated_by: string;
  generated_by_name: string;
  created_at: Date;
}

interface HandoverListRow {
  id: string;
  yard_id: string;
  note: string;
  generated_by: string;
  generated_by_name: string;
  created_at: Date;
  counts: HandoverCounts;
  logbook: HandoverLogbookCursor;
}

interface ActiveDeliverableRow {
  id: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  contract_domain_constraint: string;
  contract_architectural_boundary: string;
  contract_definition_of_done: string;
  owner_user_id: string | null;
  owner_name: string | null;
  owner_email: string | null;
  updated_at: Date;
  stages: StageJson[];
  deps: DependencyJson[];
}

/** Rows nested in `json_agg` arrive as JSON: timestamps are strings until re-normalised to `toISOString()`. */
interface StageJson {
  id: string;
  deliverable_id: string;
  title: string;
  completed: boolean;
  completed_at: string | null;
}

interface DependencyJson {
  from_id: string;
  to_id: string;
  to_title: string;
  to_status: DeliverableStatus;
  to_archived_at: string | null;
}

interface EvidenceLinkJson {
  id: string;
  deliverable_id: string | null;
  kind: EvidenceKind;
  source: string;
  external_ref: string;
  url: string | null;
  observed_at: string;
}

interface DecisionJson {
  id: string;
  title: string;
  rationale: string;
  deliverable_id: string | null;
  deliverable_title: string | null;
  source_thread_id: string | null;
  source_thread_title: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}

interface ThreadJson {
  id: string;
  title: string;
  deliverable_id: string | null;
  deliverable_title: string | null;
  created_by: string;
  created_by_name: string | null;
  comment_count: number;
  created_at: string;
}

interface ReviewJson {
  id: string;
  title: string;
  summary: string;
  deliverable_id: string | null;
  deliverable_title: string | null;
  requested_by: string;
  requested_by_name: string | null;
  created_at: string;
}

interface DocumentJson {
  id: string;
  title: string;
  kind: DocumentKind;
  version: number;
  updated_by: string;
  updated_by_name: string | null;
  updated_at: string;
}

interface CountsJson {
  archived_deliverables: number;
  evidence: number;
  active_decisions: number;
  open_threads: number;
  requested_reviews: number;
  documents: number;
  logbook_events: number;
  latest_event_id: string | null;
  latest_event_at: string | null;
}

interface SnapshotBundleRow {
  evidence: EvidenceLinkJson[];
  decisions: DecisionJson[];
  threads: ThreadJson[];
  reviews: ReviewJson[];
  documents: DocumentJson[];
  counts: CountsJson;
  passing_ids: string[];
}

const isoJson = (s: string | null): string | null => (s === null ? null : new Date(s).toISOString());

function pushTo<T>(map: Map<string, T[]>, key: string, item: T): void {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

function person(userId: string, name: string | null): HandoverPerson {
  return { userId, name: name ?? 'Unknown member' };
}

function mapEvidenceLink(row: EvidenceLinkJson): HandoverEvidenceLink {
  return {
    evidenceId: row.id,
    deliverableId: row.deliverable_id,
    kind: row.kind,
    source: row.source,
    externalRef: row.external_ref,
    url: row.url,
    observedAt: new Date(row.observed_at).toISOString(),
  };
}

function mapSummary(row: HandoverListRow): HandoverSummary {
  return {
    id: row.id,
    yardId: row.yard_id,
    note: row.note,
    generatedBy: row.generated_by,
    generatedByName: row.generated_by_name,
    createdAt: row.created_at.toISOString(),
    counts: row.counts,
    logbook: row.logbook,
  };
}

function mapHandover(row: HandoverRow): Handover {
  return {
    id: row.id,
    yardId: row.yard_id,
    note: row.note,
    generatedBy: row.generated_by,
    generatedByName: row.generated_by_name,
    createdAt: row.created_at.toISOString(),
    counts: row.snapshot.counts,
    logbook: row.snapshot.logbook,
    snapshot: row.snapshot,
  };
}

// ---------------------------------------------------------------------------
// Snapshot — built from persisted rows only (INV-YARD-2: no parallel state)
// ---------------------------------------------------------------------------

async function buildSnapshot(db: Queryable, yard: Yard): Promise<HandoverSnapshot> {
  const yardId = yard.id;

  // Two reads. The handover is generated inside the request transaction on one
  // pooled client, so round trips dominate latency: deliverables carry their
  // stages and dependency edges as JSON, and every other section comes back in
  // one aggregate row.
  const [deliverablesRes, bundleRes] = await Promise.all([
    db.query<ActiveDeliverableRow>(
      `SELECT d.id, d.title, d.status, d.position,
              d.contract_domain_constraint, d.contract_architectural_boundary, d.contract_definition_of_done,
              d.owner_user_id, u.name AS owner_name, u.email AS owner_email, d.updated_at,
              coalesce(st.stages, '[]'::json) AS stages,
              coalesce(dp.deps, '[]'::json) AS deps
       FROM deliverables d
       LEFT JOIN users u ON u.id = d.owner_user_id
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
                  'id', s.id, 'deliverable_id', s.deliverable_id, 'title', s.title,
                  'completed', s.completed, 'completed_at', s.completed_at
                ) ORDER BY s.position) AS stages
         FROM stages s WHERE s.deliverable_id = d.id
       ) st ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
                  'from_id', dd.deliverable_id, 'to_id', dd.depends_on_id,
                  'to_title', t.title, 'to_status', t.status, 'to_archived_at', t.archived_at
                ) ORDER BY dd.created_at, t.position) AS deps
         FROM deliverable_dependencies dd
         JOIN deliverables t ON t.id = dd.depends_on_id
         WHERE dd.deliverable_id = d.id
       ) dp ON true
       WHERE d.yard_id = $1 AND d.archived_at IS NULL
       ORDER BY d.position, d.created_at`,
      [yardId]
    ),
    db.query<SnapshotBundleRow>(
      `SELECT
         (SELECT coalesce(json_agg(json_build_object(
                    'id', e.id, 'deliverable_id', e.deliverable_id, 'kind', e.kind, 'source', e.source,
                    'external_ref', e.external_ref, 'url', e.url, 'observed_at', e.observed_at
                  ) ORDER BY e.observed_at DESC, e.id DESC), '[]'::json)
          FROM (SELECT id, deliverable_id, kind, source, external_ref, url, observed_at
                FROM evidence WHERE yard_id = $1 ORDER BY observed_at DESC, id DESC LIMIT $2) e) AS evidence,
         (SELECT coalesce(json_agg(json_build_object(
                    'id', dc.id, 'title', dc.title, 'rationale', dc.rationale,
                    'deliverable_id', dc.deliverable_id, 'deliverable_title', d.title,
                    'source_thread_id', dc.thread_id, 'source_thread_title', t.title,
                    'created_by', dc.created_by, 'created_by_name', u.name, 'created_at', dc.created_at
                  ) ORDER BY dc.seq DESC), '[]'::json)
          FROM (SELECT * FROM decisions WHERE yard_id = $1 AND status = 'active' ORDER BY seq DESC LIMIT $3) dc
          LEFT JOIN deliverables d ON d.id = dc.deliverable_id
          LEFT JOIN threads t ON t.id = dc.thread_id
          LEFT JOIN users u ON u.id = dc.created_by) AS decisions,
         (SELECT coalesce(json_agg(json_build_object(
                    'id', t.id, 'title', t.title, 'deliverable_id', t.deliverable_id, 'deliverable_title', d.title,
                    'created_by', t.created_by, 'created_by_name', u.name,
                    'comment_count', (SELECT count(*)::int FROM thread_comments c WHERE c.thread_id = t.id),
                    'created_at', t.created_at
                  ) ORDER BY t.seq DESC), '[]'::json)
          FROM (SELECT * FROM threads WHERE yard_id = $1 AND status = 'open' ORDER BY seq DESC LIMIT $4) t
          LEFT JOIN deliverables d ON d.id = t.deliverable_id
          LEFT JOIN users u ON u.id = t.created_by) AS threads,
         (SELECT coalesce(json_agg(json_build_object(
                    'id', r.id, 'title', r.title, 'summary', r.summary,
                    'deliverable_id', r.deliverable_id, 'deliverable_title', d.title,
                    'requested_by', r.requested_by, 'requested_by_name', u.name, 'created_at', r.created_at
                  ) ORDER BY r.seq DESC), '[]'::json)
          FROM (SELECT * FROM reviews WHERE yard_id = $1 AND status = 'requested' ORDER BY seq DESC LIMIT $5) r
          LEFT JOIN deliverables d ON d.id = r.deliverable_id
          LEFT JOIN users u ON u.id = r.requested_by) AS reviews,
         (SELECT coalesce(json_agg(json_build_object(
                    'id', doc.id, 'title', doc.title, 'kind', doc.kind, 'version', doc.version,
                    'updated_by', doc.updated_by, 'updated_by_name', u.name, 'updated_at', doc.updated_at
                  ) ORDER BY doc.updated_at DESC, doc.seq DESC), '[]'::json)
          FROM (SELECT * FROM documents WHERE yard_id = $1 ORDER BY updated_at DESC, seq DESC LIMIT $6) doc
          LEFT JOIN users u ON u.id = doc.updated_by) AS documents,
         (SELECT json_build_object(
                    'archived_deliverables', (SELECT count(*)::int FROM deliverables WHERE yard_id = $1 AND archived_at IS NOT NULL),
                    'evidence', (SELECT count(*)::int FROM evidence WHERE yard_id = $1),
                    'active_decisions', (SELECT count(*)::int FROM decisions WHERE yard_id = $1 AND status = 'active'),
                    'open_threads', (SELECT count(*)::int FROM threads WHERE yard_id = $1 AND status = 'open'),
                    'requested_reviews', (SELECT count(*)::int FROM reviews WHERE yard_id = $1 AND status = 'requested'),
                    'documents', (SELECT count(*)::int FROM documents WHERE yard_id = $1),
                    'logbook_events', (SELECT count(*)::int FROM events WHERE yard_id = $1),
                    'latest_event_id', (SELECT max(id)::text FROM events WHERE yard_id = $1),
                    'latest_event_at', (SELECT max(created_at) FROM events WHERE yard_id = $1)
                  )) AS counts,
         (SELECT coalesce(json_agg(DISTINCT deliverable_id), '[]'::json)
          FROM evidence
          WHERE yard_id = $1 AND deliverable_id IS NOT NULL
            AND ((kind = 'ai_audit' AND summary->>'verdict' = 'pass') OR kind = 'manual_signoff')) AS passing_ids`,
      [
        yardId,
        HANDOVER_EVIDENCE_LIMIT + 1,
        HANDOVER_DECISION_LIMIT + 1,
        HANDOVER_THREAD_LIMIT + 1,
        HANDOVER_REVIEW_LIMIT + 1,
        HANDOVER_DOCUMENT_LIMIT + 1,
      ]
    ),
  ]);

  const activeRows = deliverablesRes.rows;

  // Momentum covers every active deliverable, exactly as the Yard screen derives it.
  const momentum = computeMomentum({
    deliverables: activeRows.map((r) => ({
      status: r.status,
      stages: r.stages.map((s) => ({ completed: s.completed })),
    })),
  });

  const listed = activeRows.slice(0, HANDOVER_DELIVERABLE_LIMIT);

  const dependsOnBy = new Map<string, DependencyRef[]>();
  const blockedByBy = new Map<string, DependencyRef[]>();
  for (const r of listed) {
    for (const e of r.deps) {
      if (e.to_archived_at !== null) continue;
      const ref: DependencyRef = { id: e.to_id, title: e.to_title, status: e.to_status };
      pushTo(dependsOnBy, r.id, ref);
      if (e.to_status !== 'verified') pushTo(blockedByBy, r.id, ref);
    }
  }

  const bundle = bundleRes.rows[0]!;
  const evidenceTruncated = bundle.evidence.length > HANDOVER_EVIDENCE_LIMIT;
  const evidence = bundle.evidence.slice(0, HANDOVER_EVIDENCE_LIMIT).map(mapEvidenceLink);
  const linksByDeliverable = new Map<string, HandoverEvidenceLink[]>();
  for (const link of evidence) {
    if (link.deliverableId) pushTo(linksByDeliverable, link.deliverableId, link);
  }
  const passingIds = new Set(bundle.passing_ids);

  const deliverablesByStatus: Record<DeliverableStatus, number> = {
    scoped: 0,
    executing: 0,
    checks_passing: 0,
    verified: 0,
  };
  for (const r of activeRows) deliverablesByStatus[r.status] += 1;

  const deliverables: HandoverDeliverable[] = listed.map((r) => {
    const stages: HandoverStage[] = r.stages.map((s) => ({
      id: s.id,
      title: s.title,
      completed: s.completed,
      completedAt: isoJson(s.completed_at),
    }));
    const blockedBy = blockedByBy.get(r.id) ?? [];
    const owner: DeliverableOwner | null =
      r.owner_user_id && r.owner_name !== null && r.owner_email !== null
        ? { userId: r.owner_user_id, name: r.owner_name, email: r.owner_email }
        : null;
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      position: r.position,
      owner,
      contract: {
        domainConstraint: r.contract_domain_constraint,
        architecturalBoundary: r.contract_architectural_boundary,
        definitionOfDone: r.contract_definition_of_done,
      },
      stages,
      progress: { completed: stages.filter((s) => s.completed).length, total: stages.length },
      reviewState: deriveReviewState(r.status, passingIds.has(r.id)),
      blocked: r.status !== 'verified' && blockedBy.length > 0,
      dependsOn: dependsOnBy.get(r.id) ?? [],
      blockedBy,
      evidence: linksByDeliverable.get(r.id) ?? [],
      updatedAt: r.updated_at.toISOString(),
    };
  });

  const decisions: HandoverDecision[] = bundle.decisions.slice(0, HANDOVER_DECISION_LIMIT).map((r) => ({
    id: r.id,
    title: r.title,
    rationale: r.rationale,
    deliverableId: r.deliverable_id,
    deliverableTitle: r.deliverable_title,
    sourceThreadId: r.source_thread_id,
    sourceThreadTitle: r.source_thread_title,
    createdBy: person(r.created_by, r.created_by_name),
    createdAt: new Date(r.created_at).toISOString(),
  }));

  const threads: HandoverThread[] = bundle.threads.slice(0, HANDOVER_THREAD_LIMIT).map((r) => ({
    id: r.id,
    title: r.title,
    deliverableId: r.deliverable_id,
    deliverableTitle: r.deliverable_title,
    createdBy: person(r.created_by, r.created_by_name),
    commentCount: r.comment_count,
    createdAt: new Date(r.created_at).toISOString(),
  }));

  const reviews: HandoverReview[] = bundle.reviews.slice(0, HANDOVER_REVIEW_LIMIT).map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary,
    deliverableId: r.deliverable_id,
    deliverableTitle: r.deliverable_title,
    requestedBy: person(r.requested_by, r.requested_by_name),
    createdAt: new Date(r.created_at).toISOString(),
  }));

  const documents: HandoverDocument[] = bundle.documents.slice(0, HANDOVER_DOCUMENT_LIMIT).map((r) => ({
    id: r.id,
    title: r.title,
    kind: r.kind,
    version: r.version,
    updatedBy: person(r.updated_by, r.updated_by_name),
    updatedAt: new Date(r.updated_at).toISOString(),
  }));

  // Totals and the Logbook cursor, taken before the generation event is written.
  const c = bundle.counts;

  return {
    yard: {
      id: yard.id,
      name: yard.name,
      slug: yard.slug,
      productBrief: yard.productBrief,
      status: yard.status,
      archivedAt: yard.archivedAt,
      createdAt: yard.createdAt,
      updatedAt: yard.updatedAt,
    },
    momentum,
    counts: {
      deliverables: activeRows.length,
      deliverablesByStatus,
      archivedDeliverables: c.archived_deliverables,
      evidence: c.evidence,
      activeDecisions: c.active_decisions,
      openThreads: c.open_threads,
      requestedReviews: c.requested_reviews,
      documents: c.documents,
      logbookEvents: c.logbook_events,
    },
    deliverables,
    evidence,
    decisions,
    threads,
    reviews,
    documents,
    logbook: {
      eventCount: c.logbook_events,
      latestEventId: c.latest_event_id === null ? null : Number(c.latest_event_id),
      latestEventAt: isoJson(c.latest_event_at),
    },
    truncated: {
      deliverables: activeRows.length > listed.length,
      evidence: evidenceTruncated,
      decisions: bundle.decisions.length > HANDOVER_DECISION_LIMIT,
      threads: bundle.threads.length > HANDOVER_THREAD_LIMIT,
      reviews: bundle.reviews.length > HANDOVER_REVIEW_LIMIT,
      documents: bundle.documents.length > HANDOVER_DOCUMENT_LIMIT,
    },
  };
}

// ---------------------------------------------------------------------------
// Generate / list / read
// ---------------------------------------------------------------------------

export async function generateHandover(
  db: Queryable,
  input: { yardId: string; actorUserId: string; note?: string }
): Promise<Handover> {
  const access = await assertYardWritable(db, input.yardId, input.actorUserId, 'builder');
  const note = (input.note ?? '').trim();
  const snapshot = await buildSnapshot(db, access.yard);
  const ins = await db.query<HandoverRow>(
    `WITH ins AS (
       INSERT INTO handovers (yard_id, note, snapshot, generated_by)
       VALUES ($1, $2, $3::jsonb, $4)
       RETURNING *
     )
     SELECT ins.*, u.name AS generated_by_name FROM ins JOIN users u ON u.id = ins.generated_by`,
    [input.yardId, note, JSON.stringify(snapshot), input.actorUserId]
  );
  const row = ins.rows[0]!;
  await recordEvent(db, {
    orgId: access.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'handover.generated',
    subjectType: 'handover',
    subjectId: row.id,
    payload: {
      hasNote: note.length > 0,
      deliverables: snapshot.counts.deliverables,
      evidenceLinks: snapshot.counts.evidence,
      logbookEventId: snapshot.logbook.latestEventId,
    },
  });
  return mapHandover(row);
}

export async function listHandovers(
  db: Queryable,
  yardId: string,
  opts: { actorUserId: string; limit: number }
): Promise<HandoverSummary[]> {
  await assertYardAccess(db, yardId, opts.actorUserId, 'reviewer');
  const res = await db.query<HandoverListRow>(
    `SELECT h.id, h.yard_id, h.note, h.generated_by, u.name AS generated_by_name, h.created_at,
            h.snapshot->'counts' AS counts, h.snapshot->'logbook' AS logbook
     FROM handovers h
     JOIN users u ON u.id = h.generated_by
     WHERE h.yard_id = $1
     ORDER BY h.seq DESC
     LIMIT $2`,
    [yardId, opts.limit]
  );
  return res.rows.map(mapSummary);
}

export async function getHandover(
  db: Queryable,
  handoverId: string,
  actorUserId: string
): Promise<Handover> {
  const res = await db.query<HandoverRow>(
    `SELECT h.*, u.name AS generated_by_name
     FROM handovers h
     JOIN users u ON u.id = h.generated_by
     WHERE h.id = $1`,
    [handoverId]
  );
  const row = res.rows[0];
  if (!row) throw errors.notFound('Handover');
  await assertYardAccess(db, row.yard_id, actorUserId, 'reviewer');
  return mapHandover(row);
}
