import type { Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { assertOrgRole, roleAtLeast, type OrgRole } from '../helm/rbac.ts';
import { recordEvent } from '../logbook/service.ts';
import { isDeliverableStatus, nextStatus, type DeliverableStatus } from './lifecycle.ts';
import { computeMomentum, type WorkspaceMomentum } from './momentum.ts';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Yard {
  id: string;
  orgId: string;
  slug: string;
  name: string;
  productBrief: string;
  status: 'in_dry_dock' | 'launched' | 'refitting';
  version: number;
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

export interface Deliverable {
  id: string;
  yardId: string;
  title: string;
  status: DeliverableStatus;
  position: number;
  version: number;
  sourceRunId: string | null;
  contract: DeliverableContract;
  stages: Stage[];
  createdAt: string;
  updatedAt: string;
}

interface YardRow {
  id: string;
  org_id: string;
  slug: string;
  name: string;
  product_brief: string;
  status: Yard['status'];
  version: number;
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
  source_run_id: string | null;
  created_at: Date;
  updated_at: Date;
}

interface StageRow {
  id: string;
  deliverable_id: string;
  title: string;
  position: number;
  completed: boolean;
  completed_at: Date | null;
}

const mapYard = (r: YardRow): Yard => ({
  id: r.id,
  orgId: r.org_id,
  slug: r.slug,
  name: r.name,
  productBrief: r.product_brief,
  status: r.status,
  version: r.version,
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

const mapDeliverable = (r: DeliverableRow, stages: Stage[]): Deliverable => ({
  id: r.id,
  yardId: r.yard_id,
  title: r.title,
  status: r.status,
  position: r.position,
  version: r.version,
  sourceRunId: r.source_run_id,
  contract: {
    domainConstraint: r.contract_domain_constraint,
    architecturalBoundary: r.contract_architectural_boundary,
    definitionOfDone: r.contract_definition_of_done,
  },
  stages,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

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

export interface YardWithMomentum extends Yard {
  momentum: WorkspaceMomentum;
}

export async function listYards(db: Queryable, orgId: string): Promise<YardWithMomentum[]> {
  const yardsRes = await db.query<YardRow>(
    'SELECT * FROM yards WHERE org_id = $1 ORDER BY created_at DESC',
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
     WHERE d.yard_id = ANY($1::uuid[])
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

export async function getYardDetail(
  db: Queryable,
  yardId: string,
  prefetchedYard?: Yard
): Promise<{ yard: Yard; deliverables: Deliverable[]; momentum: WorkspaceMomentum }> {
  let yard = prefetchedYard;
  if (!yard) {
    const yardRes = await db.query<YardRow>('SELECT * FROM yards WHERE id = $1', [yardId]);
    const yardRow = yardRes.rows[0];
    if (!yardRow) throw errors.notFound('Yard');
    yard = mapYard(yardRow);
  }

  const delivRes = await db.query<DeliverableRow>(
    'SELECT * FROM deliverables WHERE yard_id = $1 ORDER BY position, created_at',
    [yardId]
  );
  const stageRes = await db.query<StageRow>(
    `SELECT s.* FROM stages s
     JOIN deliverables d ON d.id = s.deliverable_id
     WHERE d.yard_id = $1
     ORDER BY s.deliverable_id, s.position`,
    [yardId]
  );
  const stagesByDeliverable = new Map<string, Stage[]>();
  for (const row of stageRes.rows) {
    const list = stagesByDeliverable.get(row.deliverable_id) ?? [];
    list.push(mapStage(row));
    stagesByDeliverable.set(row.deliverable_id, list);
  }
  const deliverables = delivRes.rows.map((row) => mapDeliverable(row, stagesByDeliverable.get(row.id) ?? []));
  const momentum = computeMomentum({ deliverables });
  return { yard, deliverables, momentum };
}

// ---------------------------------------------------------------------------
// Deliverables
// ---------------------------------------------------------------------------

async function loadDeliverableForWrite(
  db: Queryable,
  deliverableId: string,
  userId: string,
  min: OrgRole
): Promise<{ row: DeliverableRow; orgId: string; role: OrgRole }> {
  const res = await db.query<DeliverableRow & { org_id: string }>(
    `SELECT d.*, y.org_id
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
  // Lock the yard row so concurrent creates get strictly increasing positions.
  await db.query('SELECT id FROM yards WHERE id = $1 FOR UPDATE', [input.yardId]);
  const posRes = await db.query<{ next: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM deliverables WHERE yard_id = $1',
    [input.yardId]
  );
  const position = posRes.rows[0]!.next;
  const title = input.title.trim();
  const contract = input.contract ?? {};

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

  return mapDeliverable(row, stages);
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
  if (row.version !== input.expectedVersion) {
    throw new AppError(409, 'version_conflict', 'The deliverable was modified by someone else. Reload and retry.', {
      currentVersion: row.version,
    });
  }

  const sets: string[] = [];
  const params: unknown[] = [input.deliverableId, input.expectedVersion];
  const changed: string[] = [];

  if (input.patch.title !== undefined) {
    params.push(input.patch.title.trim());
    sets.push(`title = $${params.length}`);
    changed.push('title');
  }
  const c = input.patch.contract;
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
    if (res.rowCount === 0) {
      throw new AppError(409, 'version_conflict', 'The deliverable was modified by someone else. Reload and retry.');
    }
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

  const stagesRes = await db.query<StageRow>(
    'SELECT * FROM stages WHERE deliverable_id = $1 ORDER BY position',
    [updatedRow.id]
  );
  return mapDeliverable(updatedRow, stagesRes.rows.map(mapStage));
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
    throw new AppError(409, 'version_conflict', 'The deliverable was modified by someone else. Reload and retry.', {
      currentVersion: row.version,
    });
  }
  const allowed = nextStatus(row.status);
  if (input.to !== allowed) {
    throw errors.unprocessable(
      'invalid_transition',
      `A deliverable cannot move from "${row.status}" to "${input.to}".`,
      { from: row.status, to: input.to, allowedNext: allowed }
    );
  }

  if (input.to === 'verified') {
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
  if (res.rowCount === 0) {
    throw new AppError(409, 'version_conflict', 'The deliverable was modified by someone else. Reload and retry.');
  }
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
  const stagesRes = await db.query<StageRow>(
    'SELECT * FROM stages WHERE deliverable_id = $1 ORDER BY position',
    [updated.id]
  );
  return mapDeliverable(updated, stagesRes.rows.map(mapStage));
}

export async function setStageCompleted(
  db: Queryable,
  input: { stageId: string; actorUserId: string; completed: boolean }
): Promise<Stage> {
  const res = await db.query<StageRow & { org_id: string; yard_id: string }>(
    `SELECT s.*, y.org_id, d.yard_id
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
