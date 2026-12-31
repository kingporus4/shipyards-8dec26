import type { Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { assertOrgRole, roleAtLeast, type OrgRole } from '../helm/rbac.ts';
import { recordEvent } from '../logbook/service.ts';
import {
  allowedNextYardStatuses,
  isDeliverableStatus,
  isYardStatus,
  nextStatus,
  type DeliverableStatus,
  type YardStatus,
} from './lifecycle.ts';
import { computeMomentum, type WorkspaceMomentum } from './momentum.ts';

// ---------------------------------------------------------------------------
// Limits (OD-31): every list a Yard can grow is bounded.
// ---------------------------------------------------------------------------

/** Maximum active (non-archived) deliverables in one Yard. */
export const YARD_DELIVERABLE_CAP = 500;
/** Maximum stages on one Deliverable (creation and stage editing share this limit). */
export const MAX_STAGES = 30;
export const DEFAULT_DELIVERABLES_LIMIT = 50;
export const MAX_DELIVERABLES_LIMIT = 100;
export const ARCHIVED_DELIVERABLES_LIMIT = 50;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Yard {
  id: string;
  orgId: string;
  slug: string;
  name: string;
  productBrief: string;
  status: YardStatus;
  version: number;
  archivedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Stage {
  id: string;
  deliverableId: string;
  title: string;
  position: number;
  completed: boolean;
  completedAt: string | null;
}

export interface DeliverableContract {
  domainConstraint: string;
  architecturalBoundary: string;
  definitionOfDone: string;
}

export const CONTRACT_FIELDS: ReadonlyArray<keyof DeliverableContract> = [
  'domainConstraint',
  'architecturalBoundary',
  'definitionOfDone',
];

export function missingContractFields(
  contract: Partial<DeliverableContract> | undefined | null
): Array<keyof DeliverableContract> {
  const missing: Array<keyof DeliverableContract> = [];
  for (const field of CONTRACT_FIELDS) {
    if ((contract?.[field] ?? '').trim().length === 0) {
      missing.push(field);
    }
  }
  return missing;
}

function assertCompleteContract(
  contract: Partial<DeliverableContract> | undefined | null,
  message: string
): void {
  const missingFields = missingContractFields(contract);
  if (missingFields.length > 0) {
    throw errors.unprocessable('contract_incomplete', message, { missingFields });
  }
}

export interface DeliverableOwner {
  userId: string;
  name: string;
  email: string;
}

export interface DependencyRef {
  id: string;
  title: string;
  status: DeliverableStatus;
}

/**
 * Derived per read from the lifecycle and recorded evidence — never stored and
 * never editable (OD-8; docs/06 §8 forbids a second status field).
 */
export type ReviewState = 'not_in_review' | 'awaiting_evidence' | 'evidence_on_record' | 'closed';

export function deriveReviewState(status: DeliverableStatus, hasPassingEvidence: boolean): ReviewState {
  if (status === 'verified') return 'closed';
  if (status === 'checks_passing') return hasPassingEvidence ? 'evidence_on_record' : 'awaiting_evidence';
  return 'not_in_review';
}

export interface Deliverable {
  id: string;
  yardId: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  version: number;
  archivedAt: string | null;
  sourceRunId: string | null;
  contract: DeliverableContract;
  stages: Stage[];
  owner: DeliverableOwner | null;
  /** Deliverables this one depends on (must be verified before it reads as unblocked). */
  dependsOn: DependencyRef[];
  /** The subset of `dependsOn` that is not verified yet. Empty means unblocked (or closed). */
  blockedBy: DependencyRef[];
  blocked: boolean;
  /** Deliverables that depend on this one. */
  blocks: DependencyRef[];
  reviewState: ReviewState;
  createdAt: string;
  updatedAt: string;
}

export interface DeliverablesPage {
  limit: number;
  after: number | null;
  returned: number;
  total: number;
  nextAfter: number | null;
}

export interface YardDetail {
  yard: Yard;
  deliverables: Deliverable[];
  momentum: WorkspaceMomentum;
  deliverablesPage: DeliverablesPage;
  archivedDeliverables: Deliverable[];
  archivedDeliverablesTotal: number;
}

interface YardRow {
  id: string;
  org_id: string;
  slug: string;
  name: string;
  product_brief: string;
  status: YardStatus;
  version: number;
  archived_at: Date | null;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

interface DeliverableRow {
  id: string;
  yard_id: string;
  title: string;
  contract_domain_constraint: string;
  contract_architectural_boundary: string;
  contract_definition_of_done: string;
  status: DeliverableStatus;
  position: number;
  version: number;
  archived_at: Date | null;
  owner_user_id: string | null;
  source_run_id: string | null;
  created_at: Date;
  updated_at: Date;
}

interface DeliverableWriteRow extends DeliverableRow {
  org_id: string;
  yard_archived_at: Date | null;
}

interface StageRow {
  id: string;
  deliverable_id: string;
  title: string;
  position: number;
  completed: boolean;
  completed_at: Date | null;
}

interface DeliverableFacts {
  owner: DeliverableOwner | null;
  dependsOn: DependencyRef[];
  blockedBy: DependencyRef[];
  blocks: DependencyRef[];
  blocked: boolean;
  reviewState: ReviewState;
}

const mapYard = (r: YardRow): Yard => ({
  id: r.id,
  orgId: r.org_id,
  slug: r.slug,
  name: r.name,
  productBrief: r.product_brief,
  status: r.status,
  version: r.version,
  archivedAt: r.archived_at ? r.archived_at.toISOString() : null,
  createdBy: r.created_by,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

const mapStage = (r: StageRow): Stage => ({
  id: r.id,
  deliverableId: r.deliverable_id,
  title: r.title,
  position: r.position,
  completed: r.completed,
  completedAt: r.completed_at ? r.completed_at.toISOString() : null,
});

const mapDeliverable = (r: DeliverableRow, stages: Stage[], facts: DeliverableFacts): Deliverable => ({
  id: r.id,
  yardId: r.yard_id,
  title: r.title,
  status: r.status,
  position: r.position,
  version: r.version,
  archivedAt: r.archived_at ? r.archived_at.toISOString() : null,
  sourceRunId: r.source_run_id,
  contract: {
    domainConstraint: r.contract_domain_constraint,
    architecturalBoundary: r.contract_architectural_boundary,
    definitionOfDone: r.contract_definition_of_done,
  },
  stages,
  owner: facts.owner,
  dependsOn: facts.dependsOn,
  blockedBy: facts.blockedBy,
  blocked: facts.blocked,
  blocks: facts.blocks,
  reviewState: facts.reviewState,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

// ---------------------------------------------------------------------------
// Hydration: stages + owner + dependency edges + derived review state
// ---------------------------------------------------------------------------

async function loadDeliverableFacts(db: Queryable, rows: DeliverableRow[]): Promise<Map<string, DeliverableFacts>> {
  const ids = rows.map((r) => r.id);
  const facts = new Map<string, DeliverableFacts>();
  for (const r of rows) {
    facts.set(r.id, {
      owner: null,
      dependsOn: [],
      blockedBy: [],
      blocks: [],
      blocked: false,
      reviewState: deriveReviewState(r.status, false),
    });
  }
  if (ids.length === 0) return facts;

  const ownerIds = [...new Set(rows.map((r) => r.owner_user_id).filter((v): v is string => v !== null))];
  // Owner names, dependency edges and passing evidence in one round trip: the yard-detail read path is bench-gated.
  const bundle = await db.query<{
    users: Array<{ id: string; name: string; email: string }>;
    edges: Array<{
      from_id: string;
      to_id: string;
      from_title: string;
      from_status: DeliverableStatus;
      from_archived_at: string | null;
      to_title: string;
      to_status: DeliverableStatus;
      to_archived_at: string | null;
    }>;
    passing: string[];
  }>(
    `SELECT
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email))
         FROM users u WHERE u.id = ANY($2::uuid[])
       ), '[]'::jsonb) AS users,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'from_id', dd.deliverable_id, 'to_id', dd.depends_on_id,
           'from_title', s.title, 'from_status', s.status, 'from_archived_at', s.archived_at,
           'to_title', t.title, 'to_status', t.status, 'to_archived_at', t.archived_at
         ) ORDER BY dd.created_at, t.position)
         FROM deliverable_dependencies dd
         JOIN deliverables s ON s.id = dd.deliverable_id
         JOIN deliverables t ON t.id = dd.depends_on_id
         WHERE dd.deliverable_id = ANY($1::uuid[]) OR dd.depends_on_id = ANY($1::uuid[])
       ), '[]'::jsonb) AS edges,
       COALESCE((
         SELECT jsonb_agg(DISTINCT e.deliverable_id)
         FROM evidence e
         WHERE e.deliverable_id = ANY($1::uuid[])
           AND ((e.kind = 'ai_audit' AND e.summary->>'verdict' = 'pass') OR e.kind = 'manual_signoff')
       ), '[]'::jsonb) AS passing`,
    [ids, ownerIds]
  );
  const { users, edges, passing } = bundle.rows[0]!;

  const usersById = new Map(users.map((u) => [u.id, u]));
  for (const r of rows) {
    if (!r.owner_user_id) continue;
    const u = usersById.get(r.owner_user_id);
    if (u) facts.get(r.id)!.owner = { userId: u.id, name: u.name, email: u.email };
  }

  for (const e of edges) {
    const fromFacts = facts.get(e.from_id);
    if (fromFacts && !e.to_archived_at) {
      fromFacts.dependsOn.push({ id: e.to_id, title: e.to_title, status: e.to_status });
      if (e.to_status !== 'verified') {
        fromFacts.blockedBy.push({ id: e.to_id, title: e.to_title, status: e.to_status });
      }
    }
    const toFacts = facts.get(e.to_id);
    if (toFacts && !e.from_archived_at) {
      toFacts.blocks.push({ id: e.from_id, title: e.from_title, status: e.from_status });
    }
  }
  const passingIds = new Set(passing);
  for (const r of rows) {
    const f = facts.get(r.id)!;
    // A verified deliverable is closed: dependencies no longer describe it as blocked.
    f.blocked = r.status !== 'verified' && f.blockedBy.length > 0;
    f.reviewState = deriveReviewState(r.status, passingIds.has(r.id));
  }
  return facts;
}

async function hydrateRows(db: Queryable, rows: DeliverableRow[]): Promise<Deliverable[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const stageRes = await db.query<StageRow>(
    'SELECT * FROM stages WHERE deliverable_id = ANY($1::uuid[]) ORDER BY deliverable_id, position',
    [ids]
  );
  const stagesByDeliverable = new Map<string, Stage[]>();
  for (const row of stageRes.rows) {
    const list = stagesByDeliverable.get(row.deliverable_id) ?? [];
    list.push(mapStage(row));
    stagesByDeliverable.set(row.deliverable_id, list);
  }
  const facts = await loadDeliverableFacts(db, rows);
  return rows.map((row) => mapDeliverable(row, stagesByDeliverable.get(row.id) ?? [], facts.get(row.id)!));
}

async function hydrateOne(db: Queryable, row: DeliverableRow): Promise<Deliverable> {
  const [deliverable] = await hydrateRows(db, [row]);
  return deliverable!;
}

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

/** Resolves yard → org and asserts the user's role in that org. */
export async function assertYardAccess(
  db: Queryable,
  yardId: string,
  userId: string,
  min: OrgRole
): Promise<{ yardId: string; orgId: string; role: OrgRole; yard: Yard }> {
  const res = await db.query<YardRow & { role: OrgRole | null }>(
    `SELECT y.*, m.role
     FROM yards y
     JOIN organizations o ON o.id = y.org_id
     LEFT JOIN memberships m ON m.org_id = y.org_id AND m.user_id = $2
     WHERE y.id = $1`,
    [yardId, userId]
  );
  const row = res.rows[0];
  if (!row) throw errors.notFound('Yard');
  if (!row.role) throw errors.forbidden('You are not a member of this organization.');
  if (!roleAtLeast(row.role, min)) {
    throw errors.forbidden(`This action requires the ${min} role or higher.`);
  }
  return { yardId: row.id, orgId: row.org_id, role: row.role, yard: mapYard(row) };
}

/** Like assertYardAccess, but an archived Yard refuses every write (OD-30). */
export async function assertYardWritable(
  db: Queryable,
  yardId: string,
  userId: string,
  min: OrgRole
): Promise<{ yardId: string; orgId: string; role: OrgRole; yard: Yard }> {
  const access = await assertYardAccess(db, yardId, userId, min);
  if (access.yard.archivedAt) {
    throw errors.unprocessable(
      'yard_archived',
      'This yard is archived and read-only. Restore the yard first.',
      { yardId: access.yardId }
    );
  }
  return access;
}

// ---------------------------------------------------------------------------
// Shared error helpers
// ---------------------------------------------------------------------------

const yardArchivedError = (yardId: string) =>
  errors.unprocessable('yard_archived', 'This yard is archived and read-only. Restore the yard first.', { yardId });

const deliverableArchivedError = (deliverableId: string) =>
  errors.unprocessable('deliverable_archived', 'Archived deliverables are read-only. Restore the deliverable first.', {
    deliverableId,
  });

const deliverableVersionConflict = (currentVersion?: number) =>
  new AppError(
    409,
    'version_conflict',
    'The deliverable was modified by someone else. Reload and retry.',
    currentVersion !== undefined ? { currentVersion } : undefined
  );

const yardVersionConflict = (currentVersion?: number) =>
  new AppError(
    409,
    'version_conflict',
    'The yard was modified by someone else. Reload and retry.',
    currentVersion !== undefined ? { currentVersion } : undefined
  );

function assertDeliverableVersion(row: DeliverableRow, expectedVersion: number | undefined): void {
  if (expectedVersion !== undefined && row.version !== expectedVersion) {
    throw deliverableVersionConflict(row.version);
  }
}

function assertDeliverableWritable(row: DeliverableWriteRow): void {
  if (row.archived_at) throw deliverableArchivedError(row.id);
  if (row.yard_archived_at) throw yardArchivedError(row.yard_id);
}

function assertDeliverableNotFrozen(
  row: DeliverableRow,
  message = 'Verified deliverables are frozen and cannot be edited.'
): void {
  if (row.status === 'verified') {
    throw errors.unprocessable('deliverable_frozen', message, { deliverableId: row.id, status: row.status });
  }
}

// ---------------------------------------------------------------------------
// Yards
// ---------------------------------------------------------------------------

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug.length >= 2 ? slug : `yard-${slug || 'project'}`;
}

const YARD_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

export async function createYard(
  db: Queryable,
  input: { orgId: string; actorUserId: string; name: string; slug?: string; productBrief?: string }
): Promise<Yard> {
  await assertOrgRole(db, input.orgId, input.actorUserId, 'builder');
  const name = input.name.trim();
  const productBrief = (input.productBrief ?? '').trim();

  let slug: string;
  if (input.slug !== undefined) {
    slug = input.slug.trim().toLowerCase();
    if (!YARD_SLUG_RE.test(slug)) {
      throw errors.badRequest('Yard slug must be 2–48 lowercase letters, digits or hyphens.');
    }
    const taken = await db.query('SELECT 1 FROM yards WHERE org_id = $1 AND slug = $2', [input.orgId, slug]);
    if (taken.rowCount !== 0) throw new AppError(409, 'slug_taken', 'A yard with that slug already exists in this organization.');
  } else {
    const base = slugify(name);
    slug = base;
    for (let attempt = 2; attempt <= 50; attempt += 1) {
      const taken = await db.query('SELECT 1 FROM yards WHERE org_id = $1 AND slug = $2', [input.orgId, slug]);
      if (taken.rowCount === 0) break;
      slug = `${base}-${attempt}`;
    }
  }

  const result = await db.query<YardRow>(
    `INSERT INTO yards (org_id, slug, name, product_brief, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [input.orgId, slug, name, productBrief, input.actorUserId]
  );
  const yard = mapYard(result.rows[0]!);
  // Built-in agents are provisioned with the Yard (M3.4, OD-43); `yard.created` records the act.
  await db.query(
    `INSERT INTO agent_installs (yard_id, agent_slug, version, tools, installed_by)
     SELECT $1, slug, version, tools, $2 FROM agents
     WHERE source = 'builtin' AND review_status = 'approved' AND enabled`,
    [yard.id, input.actorUserId]
  );
  await recordEvent(db, {
    orgId: input.orgId,
    yardId: yard.id,
    actorUserId: input.actorUserId,
    verb: 'yard.created',
    subjectType: 'yard',
    subjectId: yard.id,
    payload: { name: yard.name, slug: yard.slug },
  });
  return yard;
}

async function lockYard(db: Queryable, yardId: string): Promise<YardRow> {
  const res = await db.query<YardRow>('SELECT * FROM yards WHERE id = $1 FOR UPDATE', [yardId]);
  const row = res.rows[0];
  if (!row) throw errors.notFound('Yard');
  return row;
}

/** OD-30: rename a Yard or rewrite its product brief. Slug is immutable. builder+, If-Match guarded. */
export async function updateYard(
  db: Queryable,
  input: {
    yardId: string;
    actorUserId: string;
    expectedVersion: number;
    patch: { name?: string; productBrief?: string };
  }
): Promise<Yard> {
  const row = await lockYard(db, input.yardId);
  await assertOrgRole(db, row.org_id, input.actorUserId, 'builder');
  if (row.version !== input.expectedVersion) throw yardVersionConflict(row.version);
  if (row.archived_at) throw yardArchivedError(row.id);

  const sets: string[] = [];
  const params: unknown[] = [];
  const changed: string[] = [];
  if (input.patch.name !== undefined) {
    params.push(input.patch.name.trim());
    sets.push(`name = $${params.length}`);
    changed.push('name');
  }
  if (input.patch.productBrief !== undefined) {
    params.push(input.patch.productBrief.trim());
    sets.push(`product_brief = $${params.length}`);
    changed.push('productBrief');
  }
  if (sets.length === 0) return mapYard(row);

  params.push(row.id, row.version);
  const res = await db.query<YardRow>(
    `UPDATE yards SET ${sets.join(', ')}, version = version + 1, updated_at = now()
     WHERE id = $${params.length - 1} AND version = $${params.length}
     RETURNING *`,
    params
  );
  if (res.rowCount === 0) throw yardVersionConflict();
  const updated = mapYard(res.rows[0]!);
  await recordEvent(db, {
    orgId: row.org_id,
    yardId: row.id,
    actorUserId: input.actorUserId,
    verb: 'yard.updated',
    subjectType: 'yard',
    subjectId: row.id,
    payload: { fields: changed, version: updated.version },
  });
  return updated;
}

/**
 * OD-29: hand-set Yard release status. in_dry_dock → launched → refitting → launched.
 * admin+; version guarded; archived yards refuse. Interim until layer 6 causes launches from deployments.
 */
export async function changeYardStatus(
  db: Queryable,
  input: { yardId: string; actorUserId: string; to: string; expectedVersion?: number }
): Promise<Yard> {
  const row = await lockYard(db, input.yardId);
  await assertOrgRole(db, row.org_id, input.actorUserId, 'admin');
  if (!isYardStatus(input.to)) {
    throw errors.unprocessable('invalid_status', `Unknown yard status "${input.to}".`);
  }
  if (input.expectedVersion !== undefined && row.version !== input.expectedVersion) {
    throw yardVersionConflict(row.version);
  }
  if (row.archived_at) throw yardArchivedError(row.id);
  const allowed = allowedNextYardStatuses(row.status);
  if (!allowed.includes(input.to)) {
    throw errors.unprocessable(
      'invalid_transition',
      `A yard cannot move from "${row.status}" to "${input.to}".`,
      { from: row.status, to: input.to, allowedNext: allowed }
    );
  }
  const res = await db.query<YardRow>(
    `UPDATE yards SET status = $2, version = version + 1, updated_at = now()
     WHERE id = $1 AND version = $3
     RETURNING *`,
    [row.id, input.to, row.version]
  );
  if (res.rowCount === 0) throw yardVersionConflict();
  const updated = mapYard(res.rows[0]!);
  await recordEvent(db, {
    orgId: row.org_id,
    yardId: row.id,
    actorUserId: input.actorUserId,
    verb: 'yard.status_changed',
    subjectType: 'yard',
    subjectId: row.id,
    payload: { from: row.status, to: updated.status, version: updated.version },
  });
  return updated;
}

/** OD-30: archive or restore a Yard (admin+). Archive is one-way reversible: restore brings it back. */
export async function setYardArchived(
  db: Queryable,
  input: { yardId: string; actorUserId: string; expectedVersion?: number; archived: boolean }
): Promise<Yard> {
  const row = await lockYard(db, input.yardId);
  await assertOrgRole(db, row.org_id, input.actorUserId, 'admin');
  if (input.expectedVersion !== undefined && row.version !== input.expectedVersion) {
    throw yardVersionConflict(row.version);
  }
  if ((row.archived_at !== null) === input.archived) return mapYard(row);
  const res = await db.query<YardRow>(
    `UPDATE yards
     SET archived_at = CASE WHEN $2 THEN now() ELSE NULL END, version = version + 1, updated_at = now()
     WHERE id = $1 AND version = $3
     RETURNING *`,
    [row.id, input.archived, row.version]
  );
  if (res.rowCount === 0) throw yardVersionConflict();
  const updated = mapYard(res.rows[0]!);
  await recordEvent(db, {
    orgId: row.org_id,
    yardId: row.id,
    actorUserId: input.actorUserId,
    verb: input.archived ? 'yard.archived' : 'yard.restored',
    subjectType: 'yard',
    subjectId: row.id,
    payload: { name: updated.name, slug: updated.slug },
  });
  return updated;
}

export interface YardWithMomentum extends Yard {
  momentum: WorkspaceMomentum;
}

export async function listYards(
  db: Queryable,
  orgId: string,
  opts?: { includeArchived?: boolean }
): Promise<YardWithMomentum[]> {
  const yardsRes = await db.query<YardRow>(
    `SELECT * FROM yards
     WHERE org_id = $1${opts?.includeArchived ? '' : ' AND archived_at IS NULL'}
     ORDER BY created_at DESC`,
    [orgId]
  );
  const yards = yardsRes.rows.map(mapYard);
  if (yards.length === 0) return [];

  const delivRes = await db.query<{ yard_id: string; status: DeliverableStatus; stages: Array<{ completed: boolean }> }>(
    `SELECT d.yard_id, d.status,
            COALESCE(
              jsonb_agg(jsonb_build_object('completed', s.completed) ORDER BY s.position)
              FILTER (WHERE s.id IS NOT NULL),
              '[]'::jsonb
            ) AS stages
     FROM deliverables d
     LEFT JOIN stages s ON s.deliverable_id = d.id
     WHERE d.yard_id = ANY($1::uuid[]) AND d.archived_at IS NULL
     GROUP BY d.id
     ORDER BY d.yard_id, d.position`,
    [yards.map((y) => y.id)]
  );

  const momentumByYard = new Map<string, WorkspaceMomentum>();
  const deliverablesByYard = new Map<string, Array<{ status: DeliverableStatus; stages: Array<{ completed: boolean }> }>>();
  for (const row of delivRes.rows) {
    const list = deliverablesByYard.get(row.yard_id) ?? [];
    list.push({ status: row.status, stages: row.stages });
    deliverablesByYard.set(row.yard_id, list);
  }
  for (const yard of yards) {
    momentumByYard.set(yard.id, computeMomentum({ deliverables: deliverablesByYard.get(yard.id) ?? [] }));
  }
  return yards.map((yard) => ({ ...yard, momentum: momentumByYard.get(yard.id)! }));
}

/**
 * Yard detail. Active deliverables are cursor-paged by position (OD-31: default 50, max 100);
 * Momentum always covers every active deliverable. Archived deliverables are listed separately
 * (newest archived first, capped at ARCHIVED_DELIVERABLES_LIMIT) and never count toward Momentum.
 */
export async function getYardDetail(
  db: Queryable,
  yardId: string,
  prefetchedYard?: Yard,
  opts?: { limit?: number; after?: number | null }
): Promise<YardDetail> {
  let yard = prefetchedYard;
  if (!yard) {
    const yardRes = await db.query<YardRow>('SELECT * FROM yards WHERE id = $1', [yardId]);
    const yardRow = yardRes.rows[0];
    if (!yardRow) throw errors.notFound('Yard');
    yard = mapYard(yardRow);
  }

  const limit = Math.min(Math.max(opts?.limit ?? DEFAULT_DELIVERABLES_LIMIT, 1), MAX_DELIVERABLES_LIMIT);
  const after = opts?.after ?? null;

  const activeRes = await db.query<{
    id: string;
    position: number;
    status: DeliverableStatus;
    stages: Array<{ completed: boolean }>;
  }>(
    `SELECT d.id, d.position, d.status,
            COALESCE(
              jsonb_agg(jsonb_build_object('completed', s.completed) ORDER BY s.position)
              FILTER (WHERE s.id IS NOT NULL),
              '[]'::jsonb
            ) AS stages
     FROM deliverables d
     LEFT JOIN stages s ON s.deliverable_id = d.id
     WHERE d.yard_id = $1 AND d.archived_at IS NULL
     GROUP BY d.id
     ORDER BY d.position, d.created_at`,
    [yardId]
  );
  const active = activeRes.rows;
  const momentum = computeMomentum({
    deliverables: active.map((r) => ({ status: r.status, stages: r.stages })),
  });

  const eligible = after === null ? active : active.filter((r) => r.position > after);
  const page = eligible.slice(0, limit);
  const pageIds = page.map((r) => r.id);
  let deliverables: Deliverable[] = [];
  if (pageIds.length > 0) {
    const rowsRes = await db.query<DeliverableRow>('SELECT * FROM deliverables WHERE id = ANY($1::uuid[])', [pageIds]);
    const byId = new Map(rowsRes.rows.map((r) => [r.id, r]));
    deliverables = await hydrateRows(
      db,
      pageIds.map((id) => byId.get(id)).filter((r): r is DeliverableRow => r !== undefined)
    );
  }
  const nextAfter = eligible.length > page.length ? page[page.length - 1]!.position : null;

  const archivedRes = await db.query<DeliverableRow & { total: number }>(
    `SELECT *, (COUNT(*) OVER ())::int AS total
     FROM deliverables
     WHERE yard_id = $1 AND archived_at IS NOT NULL
     ORDER BY archived_at DESC, id
     LIMIT $2`,
    [yardId, ARCHIVED_DELIVERABLES_LIMIT]
  );
  const archivedDeliverables = await hydrateRows(db, archivedRes.rows);

  return {
    yard,
    deliverables,
    momentum,
    deliverablesPage: {
      limit,
      after,
      returned: page.length,
      total: active.length,
      nextAfter,
    },
    archivedDeliverables,
    archivedDeliverablesTotal: archivedRes.rows[0]?.total ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Deliverables
// ---------------------------------------------------------------------------

async function loadDeliverableForWrite(
  db: Queryable,
  deliverableId: string,
  userId: string,
  min: OrgRole
): Promise<{ row: DeliverableWriteRow; orgId: string; role: OrgRole }> {
  const res = await db.query<DeliverableWriteRow>(
    `SELECT d.*, y.org_id, y.archived_at AS yard_archived_at
     FROM deliverables d
     JOIN yards y ON y.id = d.yard_id
     WHERE d.id = $1
     FOR UPDATE OF d`,
    [deliverableId]
  );
  const row = res.rows[0];
  if (!row) throw errors.notFound('Deliverable');
  const role = await assertOrgRole(db, row.org_id, userId, min);
  return { row, orgId: row.org_id, role };
}

async function bumpDeliverableRow(db: Queryable, row: DeliverableRow): Promise<DeliverableRow> {
  const res = await db.query<DeliverableRow>(
    'UPDATE deliverables SET version = version + 1, updated_at = now() WHERE id = $1 AND version = $2 RETURNING *',
    [row.id, row.version]
  );
  if (res.rowCount === 0) throw deliverableVersionConflict();
  return res.rows[0]!;
}

export async function createDeliverable(
  db: Queryable,
  input: {
    yardId: string;
    orgId: string;
    actorUserId: string;
    title: string;
    contract?: Partial<DeliverableContract>;
    stages?: Array<{ title: string }>;
    sourceRunId?: string | null;
  }
): Promise<Deliverable> {
  const title = input.title.trim();
  const contract = input.contract ?? {};
  assertCompleteContract(
    contract,
    'All three contract fields (domain constraint, architectural boundary, and definition of done) are required to create a deliverable.'
  );

  // Lock the yard row so concurrent creates get strictly increasing positions and one cap check.
  const yardLock = await db.query<{ id: string; archived_at: Date | null }>(
    'SELECT id, archived_at FROM yards WHERE id = $1 FOR UPDATE',
    [input.yardId]
  );
  const yardRow = yardLock.rows[0];
  if (!yardRow) throw errors.notFound('Yard');
  if (yardRow.archived_at) throw yardArchivedError(input.yardId);
  const countRes = await db.query<{ n: number }>(
    'SELECT COUNT(*)::int AS n FROM deliverables WHERE yard_id = $1 AND archived_at IS NULL',
    [input.yardId]
  );
  if (countRes.rows[0]!.n >= YARD_DELIVERABLE_CAP) {
    throw errors.unprocessable(
      'yard_deliverable_limit',
      `This yard already holds ${YARD_DELIVERABLE_CAP} active deliverables, the current limit.`,
      { limit: YARD_DELIVERABLE_CAP, yardId: input.yardId }
    );
  }
  const posRes = await db.query<{ next: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM deliverables WHERE yard_id = $1',
    [input.yardId]
  );
  const position = posRes.rows[0]!.next;

  const delivRes = await db.query<DeliverableRow>(
    `INSERT INTO deliverables
       (yard_id, title, contract_domain_constraint, contract_architectural_boundary,
        contract_definition_of_done, position, source_run_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      input.yardId,
      title,
      (contract.domainConstraint ?? '').trim(),
      (contract.architecturalBoundary ?? '').trim(),
      (contract.definitionOfDone ?? '').trim(),
      position,
      input.sourceRunId ?? null,
      input.actorUserId,
    ]
  );
  const row = delivRes.rows[0]!;

  const stages: Stage[] = [];
  const stageInputs = input.stages ?? [];
  for (let i = 0; i < stageInputs.length; i += 1) {
    const stageRes = await db.query<StageRow>(
      `INSERT INTO stages (deliverable_id, title, position) VALUES ($1, $2, $3) RETURNING *`,
      [row.id, stageInputs[i]!.title.trim(), i]
    );
    stages.push(mapStage(stageRes.rows[0]!));
  }

  await recordEvent(db, {
    orgId: input.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'deliverable.created',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: {
      title,
      status: row.status,
      stageCount: stages.length,
      ...(input.sourceRunId ? { sourceRunId: input.sourceRunId } : {}),
    },
  });

  return hydrateOne(db, row);
}

export async function updateDeliverable(
  db: Queryable,
  input: {
    deliverableId: string;
    actorUserId: string;
    expectedVersion: number;
    patch: { title?: string; contract?: Partial<DeliverableContract> };
  }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  if (row.version !== input.expectedVersion) throw deliverableVersionConflict(row.version);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row);

  const sets: string[] = [];
  const params: unknown[] = [input.deliverableId, input.expectedVersion];
  const changed: string[] = [];

  if (input.patch.title !== undefined) {
    params.push(input.patch.title.trim());
    sets.push(`title = $${params.length}`);
    changed.push('title');
  }
  const c = input.patch.contract;
  if (c !== undefined) {
    assertCompleteContract(
      {
        domainConstraint: c.domainConstraint !== undefined ? c.domainConstraint : row.contract_domain_constraint,
        architecturalBoundary:
          c.architecturalBoundary !== undefined ? c.architecturalBoundary : row.contract_architectural_boundary,
        definitionOfDone: c.definitionOfDone !== undefined ? c.definitionOfDone : row.contract_definition_of_done,
      },
      'All three contract fields (domain constraint, architectural boundary, and definition of done) must remain filled.'
    );
  }
  if (c?.domainConstraint !== undefined) {
    params.push(c.domainConstraint.trim());
    sets.push(`contract_domain_constraint = $${params.length}`);
    changed.push('contract.domainConstraint');
  }
  if (c?.architecturalBoundary !== undefined) {
    params.push(c.architecturalBoundary.trim());
    sets.push(`contract_architectural_boundary = $${params.length}`);
    changed.push('contract.architecturalBoundary');
  }
  if (c?.definitionOfDone !== undefined) {
    params.push(c.definitionOfDone.trim());
    sets.push(`contract_definition_of_done = $${params.length}`);
    changed.push('contract.definitionOfDone');
  }

  let updatedRow: DeliverableRow;
  if (sets.length === 0) {
    updatedRow = row;
  } else {
    const res = await db.query<DeliverableRow>(
      `UPDATE deliverables
       SET ${sets.join(', ')}, version = version + 1, updated_at = now()
       WHERE id = $1 AND version = $2
       RETURNING *`,
      params
    );
    if (res.rowCount === 0) throw deliverableVersionConflict();
    updatedRow = res.rows[0]!;
    await recordEvent(db, {
      orgId,
      yardId: row.yard_id,
      actorUserId: input.actorUserId,
      verb: 'deliverable.updated',
      subjectType: 'deliverable',
      subjectId: row.id,
      payload: { fields: changed, version: updatedRow.version },
    });
  }

  return hydrateOne(db, updatedRow);
}

export async function changeDeliverableStatus(
  db: Queryable,
  input: {
    deliverableId: string;
    actorUserId: string;
    to: string;
    expectedVersion?: number;
  }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  if (!isDeliverableStatus(input.to)) {
    throw errors.unprocessable('invalid_status', `Unknown deliverable status "${input.to}".`);
  }
  if (input.expectedVersion !== undefined && row.version !== input.expectedVersion) {
    throw deliverableVersionConflict(row.version);
  }
  assertDeliverableWritable(row);
  const allowed = nextStatus(row.status);
  if (input.to !== allowed) {
    throw errors.unprocessable(
      'invalid_transition',
      `A deliverable cannot move from "${row.status}" to "${input.to}".`,
      { from: row.status, to: input.to, allowedNext: allowed }
    );
  }

  if (row.status === 'scoped' && input.to !== 'scoped') {
    assertCompleteContract(
      {
        domainConstraint: row.contract_domain_constraint,
        architecturalBoundary: row.contract_architectural_boundary,
        definitionOfDone: row.contract_definition_of_done,
      },
      'Complete all three contract fields before moving this deliverable past Scoped.'
    );
  }

  if (input.to === 'verified') {
    // Verification Gate (OD-26): every defined stage must be completed first.
    const incompleteStages = await db.query<{ id: string; title: string }>(
      `SELECT id, title FROM stages
       WHERE deliverable_id = $1 AND completed = false
       ORDER BY position`,
      [row.id]
    );
    if (incompleteStages.rowCount !== 0) {
      throw errors.unprocessable(
        'stages_incomplete',
        'All stages must be completed before this deliverable can be verified.',
        {
          deliverableId: row.id,
          incompleteStages: incompleteStages.rows.map((s) => ({ id: s.id, title: s.title })),
        }
      );
    }

    // Verification Gate: evidence over credentials.
    const evidence = await db.query(
      `SELECT 1 FROM evidence
       WHERE deliverable_id = $1
         AND ((kind = 'ai_audit' AND summary->>'verdict' = 'pass') OR kind = 'manual_signoff')
       LIMIT 1`,
      [row.id]
    );
    if (evidence.rowCount === 0) {
      throw errors.unprocessable(
        'evidence_required',
        'A deliverable can only be verified with passing audit evidence or a manual sign-off.',
        { deliverableId: row.id }
      );
    }
  }

  const res = await db.query<DeliverableRow>(
    `UPDATE deliverables SET status = $2, version = version + 1, updated_at = now()
     WHERE id = $1 AND version = $3
     RETURNING *`,
    [row.id, input.to, row.version]
  );
  if (res.rowCount === 0) throw deliverableVersionConflict();
  const updated = res.rows[0]!;
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'deliverable.status_changed',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: { from: row.status, to: input.to, version: updated.version },
  });
  return hydrateOne(db, updated);
}

export async function setStageCompleted(
  db: Queryable,
  input: { stageId: string; actorUserId: string; completed: boolean }
): Promise<Stage> {
  const res = await db.query<
    StageRow & {
      org_id: string;
      yard_id: string;
      deliverable_status: DeliverableStatus;
      deliverable_archived_at: Date | null;
      yard_archived_at: Date | null;
    }
  >(
    `SELECT s.*, y.org_id, d.yard_id, d.status AS deliverable_status,
            d.archived_at AS deliverable_archived_at, y.archived_at AS yard_archived_at
     FROM stages s
     JOIN deliverables d ON d.id = s.deliverable_id
     JOIN yards y ON y.id = d.yard_id
     WHERE s.id = $1
     FOR UPDATE OF s`,
    [input.stageId]
  );
  const stage = res.rows[0];
  if (!stage) throw errors.notFound('Stage');
  await assertOrgRole(db, stage.org_id, input.actorUserId, 'builder');
  if (stage.deliverable_archived_at) throw deliverableArchivedError(stage.deliverable_id);
  if (stage.yard_archived_at) throw yardArchivedError(stage.yard_id);
  if (stage.deliverable_status === 'verified') {
    throw errors.unprocessable(
      'deliverable_frozen',
      'Stages on a verified deliverable are frozen and cannot be changed.',
      { deliverableId: stage.deliverable_id, stageId: stage.id, status: stage.deliverable_status }
    );
  }
  if (stage.completed === input.completed) return mapStage(stage);

  const updated = await db.query<StageRow>(
    `UPDATE stages
     SET completed = $2,
         completed_at = CASE WHEN $2 THEN COALESCE(completed_at, now()) ELSE NULL END
     WHERE id = $1
     RETURNING *`,
    [input.stageId, input.completed]
  );
  const mapped = mapStage(updated.rows[0]!);
  await recordEvent(db, {
    orgId: stage.org_id,
    yardId: stage.yard_id,
    actorUserId: input.actorUserId,
    verb: input.completed ? 'stage.completed' : 'stage.reopened',
    subjectType: 'stage',
    subjectId: stage.id,
    payload: { deliverableId: stage.deliverable_id, title: stage.title },
  });
  return mapped;
}

/** OD-30: archive or restore a Deliverable (builder+). Archiving removes its dependency edges. */
export async function setDeliverableArchived(
  db: Queryable,
  input: { deliverableId: string; actorUserId: string; expectedVersion?: number; archived: boolean }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  if (row.yard_archived_at) throw yardArchivedError(row.yard_id);
  if ((row.archived_at !== null) === input.archived) return hydrateOne(db, row);

  let removedEdges = 0;
  if (input.archived) {
    const del = await db.query(
      'DELETE FROM deliverable_dependencies WHERE deliverable_id = $1 OR depends_on_id = $1',
      [row.id]
    );
    removedEdges = del.rowCount ?? 0;
  }
  const res = await db.query<DeliverableRow>(
    `UPDATE deliverables
     SET archived_at = CASE WHEN $2 THEN now() ELSE NULL END, version = version + 1, updated_at = now()
     WHERE id = $1 AND version = $3
     RETURNING *`,
    [row.id, input.archived, row.version]
  );
  if (res.rowCount === 0) throw deliverableVersionConflict();
  const updated = res.rows[0]!;
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: input.archived ? 'deliverable.archived' : 'deliverable.restored',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: { title: row.title, ...(input.archived ? { dependenciesRemoved: removedEdges } : {}) },
  });
  return hydrateOne(db, updated);
}

// ---------------------------------------------------------------------------
// Stage editing (OD-30): add, rename, reorder, remove — all bump the Deliverable version.
// ---------------------------------------------------------------------------

async function loadStageForWrite(db: Queryable, deliverableId: string, stageId: string): Promise<StageRow> {
  const res = await db.query<StageRow>('SELECT * FROM stages WHERE id = $1 AND deliverable_id = $2', [
    stageId,
    deliverableId,
  ]);
  const stage = res.rows[0];
  if (!stage) throw errors.notFound('Stage');
  return stage;
}

/** Rewrites stage positions to 0..n-1 in the given order. Two-phase so UNIQUE(deliverable_id, position) holds. */
async function writeStageOrder(db: Queryable, deliverableId: string, orderedStageIds: string[]): Promise<void> {
  await db.query('UPDATE stages SET position = position + 10000 WHERE deliverable_id = $1', [deliverableId]);
  for (let i = 0; i < orderedStageIds.length; i += 1) {
    await db.query('UPDATE stages SET position = $2 WHERE id = $1', [orderedStageIds[i], i]);
  }
}

export async function addStage(
  db: Queryable,
  input: { deliverableId: string; actorUserId: string; expectedVersion: number; title: string }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row, 'Stages on a verified deliverable are frozen and cannot be changed.');

  const stats = await db.query<{ n: number; next: number }>(
    'SELECT COUNT(*)::int AS n, COALESCE(MAX(position), -1) + 1 AS next FROM stages WHERE deliverable_id = $1',
    [row.id]
  );
  const { n, next } = stats.rows[0]!;
  if (n >= MAX_STAGES) {
    throw errors.unprocessable('stage_limit_reached', `A deliverable can hold at most ${MAX_STAGES} stages.`, {
      limit: MAX_STAGES,
      deliverableId: row.id,
    });
  }
  const title = input.title.trim();
  const stageRes = await db.query<StageRow>(
    'INSERT INTO stages (deliverable_id, title, position) VALUES ($1, $2, $3) RETURNING *',
    [row.id, title, next]
  );
  const updated = await bumpDeliverableRow(db, row);
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'stage.added',
    subjectType: 'stage',
    subjectId: stageRes.rows[0]!.id,
    payload: { deliverableId: row.id, deliverableTitle: row.title, title, position: next },
  });
  return hydrateOne(db, updated);
}

export async function renameStage(
  db: Queryable,
  input: { deliverableId: string; stageId: string; actorUserId: string; expectedVersion: number; title: string }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row, 'Stages on a verified deliverable are frozen and cannot be changed.');
  const stage = await loadStageForWrite(db, row.id, input.stageId);
  const title = input.title.trim();
  if (stage.title === title) return hydrateOne(db, row);

  await db.query('UPDATE stages SET title = $2 WHERE id = $1', [stage.id, title]);
  const updated = await bumpDeliverableRow(db, row);
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'stage.renamed',
    subjectType: 'stage',
    subjectId: stage.id,
    payload: { deliverableId: row.id, deliverableTitle: row.title, stageId: stage.id, from: stage.title, to: title },
  });
  return hydrateOne(db, updated);
}

export async function removeStage(
  db: Queryable,
  input: { deliverableId: string; stageId: string; actorUserId: string; expectedVersion: number }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row, 'Stages on a verified deliverable are frozen and cannot be changed.');
  const stage = await loadStageForWrite(db, row.id, input.stageId);

  await db.query('DELETE FROM stages WHERE id = $1', [stage.id]);
  const remaining = await db.query<{ id: string }>(
    'SELECT id FROM stages WHERE deliverable_id = $1 ORDER BY position, id',
    [row.id]
  );
  await writeStageOrder(
    db,
    row.id,
    remaining.rows.map((s) => s.id)
  );
  const updated = await bumpDeliverableRow(db, row);
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'stage.removed',
    subjectType: 'stage',
    subjectId: stage.id,
    payload: {
      deliverableId: row.id,
      deliverableTitle: row.title,
      title: stage.title,
      wasCompleted: stage.completed,
    },
  });
  return hydrateOne(db, updated);
}

export async function reorderStages(
  db: Queryable,
  input: { deliverableId: string; stageIds: string[]; actorUserId: string; expectedVersion: number }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row, 'Stages on a verified deliverable are frozen and cannot be changed.');

  const currentRes = await db.query<StageRow>('SELECT * FROM stages WHERE deliverable_id = $1 ORDER BY position, id', [
    row.id,
  ]);
  const current = currentRes.rows;
  const byId = new Map(current.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const invalid =
    input.stageIds.length !== current.length ||
    input.stageIds.some((id) => {
      if (!byId.has(id) || seen.has(id)) return true;
      seen.add(id);
      return false;
    });
  if (invalid) {
    throw errors.unprocessable(
      'stage_order_invalid',
      'stageIds must list every stage of this deliverable exactly once.',
      { expected: current.map((s) => s.id), received: input.stageIds }
    );
  }
  if (current.every((s, i) => input.stageIds[i] === s.id)) return hydrateOne(db, row);

  await writeStageOrder(db, row.id, input.stageIds);
  const updated = await bumpDeliverableRow(db, row);
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'stage.reordered',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: {
      deliverableId: row.id,
      deliverableTitle: row.title,
      order: input.stageIds.map((id) => byId.get(id)!.title),
    },
  });
  return hydrateOne(db, updated);
}

// ---------------------------------------------------------------------------
// Ownership (OD-7): a responsibility label pointing at a member of the same organization.
// Allowed on verified deliverables (handover); refused on archived ones.
// ---------------------------------------------------------------------------

export async function setDeliverableOwner(
  db: Queryable,
  input: { deliverableId: string; actorUserId: string; expectedVersion: number; ownerUserId: string | null }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);

  let ownerName: string | null = null;
  if (input.ownerUserId !== null) {
    const membership = await db.query(
      'SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2',
      [orgId, input.ownerUserId]
    );
    if (membership.rowCount === 0) {
      throw errors.unprocessable('owner_not_member', 'The owner must be a member of this organization.', {
        ownerUserId: input.ownerUserId,
      });
    }
    const userRes = await db.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [input.ownerUserId]);
    ownerName = userRes.rows[0]?.name ?? null;
  }

  if ((row.owner_user_id ?? null) === input.ownerUserId) return hydrateOne(db, row);

  const res = await db.query<DeliverableRow>(
    `UPDATE deliverables SET owner_user_id = $2, version = version + 1, updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [row.id, input.ownerUserId]
  );
  const updated = res.rows[0]!;
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'deliverable.owner_changed',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: {
      deliverableId: row.id,
      deliverableTitle: row.title,
      ownerUserId: input.ownerUserId,
      ownerName,
    },
  });
  return hydrateOne(db, updated);
}

// ---------------------------------------------------------------------------
// Dependencies (OD-8): "A depends on B" inside one Yard. Informative — they never gate
// lifecycle moves; they explain what is blocked and why. Same-yard, no self-edge, no cycles.
// ---------------------------------------------------------------------------

export async function addDependency(
  db: Queryable,
  input: { deliverableId: string; dependsOnId: string; actorUserId: string; expectedVersion: number }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row, 'Dependencies on a verified deliverable are frozen.');

  if (input.dependsOnId === row.id) {
    throw errors.unprocessable('dependency_invalid', 'A deliverable cannot depend on itself.', { reason: 'self' });
  }
  const targetRes = await db.query<{ id: string; title: string; yard_id: string; archived_at: Date | null; org_id: string }>(
    `SELECT d.id, d.title, d.yard_id, d.archived_at, y.org_id
     FROM deliverables d JOIN yards y ON y.id = d.yard_id
     WHERE d.id = $1`,
    [input.dependsOnId]
  );
  const target = targetRes.rows[0];
  if (!target || target.org_id !== orgId) throw errors.notFound('Deliverable');
  if (target.yard_id !== row.yard_id) {
    throw errors.unprocessable('dependency_invalid', 'Dependencies must connect deliverables in the same yard.', {
      reason: 'cross_yard',
    });
  }
  if (target.archived_at) {
    throw errors.unprocessable('dependency_invalid', 'A deliverable cannot depend on an archived deliverable.', {
      reason: 'archived',
    });
  }

  const existing = await db.query(
    'SELECT 1 FROM deliverable_dependencies WHERE deliverable_id = $1 AND depends_on_id = $2',
    [row.id, target.id]
  );
  if (existing.rowCount !== 0) return hydrateOne(db, row);

  // Adding A → B creates a cycle exactly when B already (transitively) depends on A.
  const cycleRes = await db.query<{ path: string[] }>(
    `WITH RECURSIVE reach(id, path) AS (
       SELECT depends_on_id, ARRAY[depends_on_id]
       FROM deliverable_dependencies WHERE deliverable_id = $1
       UNION ALL
       SELECT dd.depends_on_id, r.path || dd.depends_on_id
       FROM deliverable_dependencies dd JOIN reach r ON dd.deliverable_id = r.id
       WHERE NOT dd.depends_on_id = ANY(r.path)
     )
     SELECT path FROM reach WHERE id = $2
     LIMIT 1`,
    [target.id, row.id]
  );
  if (cycleRes.rowCount !== 0) {
    const cycleIds = [row.id, target.id, ...cycleRes.rows[0]!.path];
    const titleRows = await db.query<{ id: string; title: string }>(
      'SELECT id, title FROM deliverables WHERE id = ANY($1::uuid[])',
      [cycleIds]
    );
    const titles = new Map(titleRows.rows.map((t) => [t.id, t.title]));
    const chain = cycleIds.map((id) => titles.get(id) ?? id).join(' → ');
    throw errors.unprocessable('dependency_cycle', `Adding this dependency would create a cycle: ${chain}.`, {
      deliverableId: row.id,
      dependsOnId: target.id,
      cycle: cycleIds,
    });
  }

  await db.query(
    'INSERT INTO deliverable_dependencies (deliverable_id, depends_on_id, created_by) VALUES ($1, $2, $3)',
    [row.id, target.id, input.actorUserId]
  );
  const updated = await bumpDeliverableRow(db, row);
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'deliverable.dependency_added',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: {
      deliverableId: row.id,
      deliverableTitle: row.title,
      dependsOnId: target.id,
      dependsOnTitle: target.title,
    },
  });
  return hydrateOne(db, updated);
}

export async function removeDependency(
  db: Queryable,
  input: { deliverableId: string; dependsOnId: string; actorUserId: string; expectedVersion: number }
): Promise<Deliverable> {
  const { row, orgId } = await loadDeliverableForWrite(db, input.deliverableId, input.actorUserId, 'builder');
  assertDeliverableVersion(row, input.expectedVersion);
  assertDeliverableWritable(row);
  assertDeliverableNotFrozen(row, 'Dependencies on a verified deliverable are frozen.');

  const edge = await db.query<{ title: string }>(
    `DELETE FROM deliverable_dependencies dd
     USING deliverables t
     WHERE dd.deliverable_id = $1 AND dd.depends_on_id = $2 AND t.id = dd.depends_on_id
     RETURNING t.title AS title`,
    [row.id, input.dependsOnId]
  );
  if (edge.rowCount === 0) throw errors.notFound('Dependency');

  const updated = await bumpDeliverableRow(db, row);
  await recordEvent(db, {
    orgId,
    yardId: row.yard_id,
    actorUserId: input.actorUserId,
    verb: 'deliverable.dependency_removed',
    subjectType: 'deliverable',
    subjectId: row.id,
    payload: {
      deliverableId: row.id,
      deliverableTitle: row.title,
      dependsOnId: input.dependsOnId,
      dependsOnTitle: edge.rows[0]!.title,
    },
  });
  return hydrateOne(db, updated);
}
