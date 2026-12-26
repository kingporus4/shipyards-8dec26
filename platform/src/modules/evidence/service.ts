import type { Queryable } from '../../db/pool.ts';
import { recordEvent } from '../logbook/service.ts';
import type { GitHubRepoStatusResult } from './github.ts';

export type EvidenceKind = 'github_repo' | 'ai_audit' | 'manual_signoff';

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

export async function listEvidence(db: Queryable, yardId: string, limit: number): Promise<Evidence[]> {
  const res = await db.query<EvidenceRow>(
    'SELECT * FROM evidence WHERE yard_id = $1 ORDER BY observed_at DESC, id DESC LIMIT $2',
    [yardId, limit]
  );
  return res.rows.map(mapEvidence);
}
