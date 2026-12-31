import type { Queryable } from '../../db/pool.ts';
import { errors } from '../../http/errors.ts';
import type { OrgRole } from '../helm/rbac.ts';
import { recordEvent } from '../logbook/service.ts';
import type { GitHubRepoStatusResult } from './github.ts';

export type EvidenceKind = 'github_repo' | 'ai_audit' | 'manual_signoff' | 'ai_test_plan' | 'ai_risk_review';

export interface Evidence {
  id: string;
  yardId: string;
  deliverableId: string | null;
  kind: EvidenceKind;
  source: string;
  externalRef: string;
  url: string | null;
  summary: Record<string, unknown>;
  observedAt: string;
  createdBy: string;
}

interface EvidenceRow {
  id: string;
  yard_id: string;
  deliverable_id: string | null;
  kind: EvidenceKind;
  source: string;
  external_ref: string;
  url: string | null;
  summary: Record<string, unknown>;
  observed_at: Date;
  created_by: string;
}

export function mapEvidence(row: EvidenceRow): Evidence {
  return {
    id: row.id,
    yardId: row.yard_id,
    deliverableId: row.deliverable_id,
    kind: row.kind,
    source: row.source,
    externalRef: row.external_ref,
    url: row.url,
    summary: row.summary,
    observedAt: row.observed_at.toISOString(),
    createdBy: row.created_by,
  };
}

/**
 * Records a GitHub check (already fetched from the network) as Evidence,
 * with its Logbook event, inside the caller's transaction.
 */
export async function recordGithubEvidence(
  db: Queryable,
  status: GitHubRepoStatusResult,
  input: { yardId: string; orgId: string; actorUserId: string; slug: string }
): Promise<Evidence> {
  const row = await db.query<EvidenceRow>(
    `INSERT INTO evidence (yard_id, kind, source, external_ref, url, summary, created_by)
     VALUES ($1, 'github_repo', 'github', $2, $3, $4::jsonb, $5)
     RETURNING *`,
    [input.yardId, input.slug, status.htmlUrl, JSON.stringify(status), input.actorUserId]
  );
  const evidence = mapEvidence(row.rows[0]!);
  await recordEvent(db, {
    orgId: input.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'evidence.github_checked',
    subjectType: 'evidence',
    subjectId: evidence.id,
    payload: { repo: input.slug, ok: status.ok, status: status.status },
  });
  return evidence;
}

/**
 * Records a manual sign-off (owner/admin only, enforced by the route) against
 * a deliverable, refusing already-verified deliverables. Writes the Evidence
 * row and its Logbook event inside the caller's transaction.
 */
export async function recordManualSignoff(
  db: Queryable,
  input: {
    yardId: string;
    orgId: string;
    deliverableId: string;
    actorUserId: string;
    actorRole: OrgRole;
    note: string;
  }
): Promise<Evidence> {
  const delivRes = await db.query<{ id: string; title: string; status: string; archived_at: Date | null }>(
    `SELECT id, title, status, archived_at FROM deliverables
     WHERE id = $1 AND yard_id = $2
     FOR UPDATE`,
    [input.deliverableId, input.yardId]
  );
  const deliverable = delivRes.rows[0];
  if (!deliverable) throw errors.notFound('Deliverable');
  if (deliverable.archived_at) {
    throw errors.unprocessable(
      'deliverable_archived',
      'Archived deliverables are read-only. Restore the deliverable first.',
      { deliverableId: deliverable.id }
    );
  }
  if (deliverable.status === 'verified') {
    throw errors.unprocessable(
      'deliverable_frozen',
      'Cannot record a manual sign-off on a deliverable that is already verified.',
      { deliverableId: deliverable.id, status: deliverable.status }
    );
  }

  const userRes = await db.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [input.actorUserId]);
  const signerName = userRes.rows[0]?.name ?? 'Unknown member';
  const note = input.note.trim();

  const row = await db.query<EvidenceRow>(
    `INSERT INTO evidence (yard_id, deliverable_id, kind, source, external_ref, summary, created_by)
     VALUES ($1, $2, 'manual_signoff', 'manual', $3, $4::jsonb, $5)
     RETURNING *`,
    [
      input.yardId,
      deliverable.id,
      deliverable.id,
      JSON.stringify({
        note,
        summary: note,
        signedOffByUserId: input.actorUserId,
        signedOffByName: signerName,
        signedOffByRole: input.actorRole,
      }),
      input.actorUserId,
    ]
  );
  const evidence = mapEvidence(row.rows[0]!);
  await recordEvent(db, {
    orgId: input.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'evidence.manual_signoff',
    subjectType: 'evidence',
    subjectId: evidence.id,
    payload: {
      deliverableId: deliverable.id,
      deliverableTitle: deliverable.title,
      note,
      signedOffByUserId: input.actorUserId,
      signedOffByName: signerName,
      signedOffByRole: input.actorRole,
    },
  });
  return evidence;
}

export async function listEvidence(db: Queryable, yardId: string, limit: number): Promise<Evidence[]> {
  const res = await db.query<EvidenceRow>(
    'SELECT * FROM evidence WHERE yard_id = $1 ORDER BY observed_at DESC, id DESC LIMIT $2',
    [yardId, limit]
  );
  return res.rows.map(mapEvidence);
}
