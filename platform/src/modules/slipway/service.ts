import type { Queryable } from '../../db/pool.ts';
import { AppError, errors } from '../../http/errors.ts';
import { recordEvent } from '../logbook/service.ts';
import type { GitHubClient, GitHubCommitSummary, GitHubRepoStatusResult } from '../evidence/github.ts';

/**
 * Slipway — repository connection and read context (M4.1; OD-49, OD-50, OD-56, OD-58).
 *
 * A Yard connects one GitHub repository (at most one active connection). The
 * connection stores a snapshot of the declared read paths pinned to one commit
 * SHA; agent runs read that snapshot (never the network) and record the SHA in
 * their context manifest. The server's optional GITHUB_TOKEN is the only
 * credential used to read a repository and is never stored in a row or event.
 */

export const REPOSITORY_PROVIDER = 'github';
export const MAX_PATHS = 8;
export const MAX_PATH_LENGTH = 200;
export const MAX_FILE_BYTES = 16_384;
export const MAX_SNAPSHOT_BYTES = 32_768;
export const DEFAULT_PATHS: readonly string[] = ['README.md'];

const PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;

/** A repo-relative file path: safe segments only, no traversal, no absolute or backslash paths. */
export function isValidRepoPath(path: string): boolean {
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH) return false;
  if (path.startsWith('/') || path.endsWith('/') || path.includes('\\')) return false;
  if (/[?#%\s]/.test(path)) return false;
  const segments = path.split('/');
  return segments.every((s) => s !== '.' && s !== '..' && PATH_SEGMENT.test(s));
}

function truncateUtf8(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (Buffer.byteLength(text.slice(0, mid), 'utf8') <= maxBytes) lo = mid;
    else hi = mid - 1;
  }
  const code = text.charCodeAt(lo - 1);
  if (code >= 0xd800 && code <= 0xdbff) lo -= 1;
  return text.slice(0, lo);
}

export interface SnapshotFile {
  path: string;
  sha: string | null;
  bytes: number;
  truncated: boolean;
  content: string;
}

export interface SnapshotUnread {
  path: string;
  status: string;
  message: string;
}

export interface RepositorySnapshot {
  ref: string;
  refKind: 'commit';
  htmlUrl: string;
  commit: GitHubCommitSummary | null;
  files: SnapshotFile[];
  missing: string[];
  unread: SnapshotUnread[];
  omitted: string[];
  totalBytes: number;
  fetchedAt: string;
}

export type SnapshotOutcome =
  | { ok: true; status: GitHubRepoStatusResult; snapshot: RepositorySnapshot }
  | { ok: false; code: 'repo_not_found' | 'repo_unavailable'; message: string; details: Record<string, unknown> };

/**
 * Network only (never inside a transaction): checks the repository with the
 * server's GitHub client, pins the latest commit, and reads every declared path
 * at that commit within the per-file and total byte limits.
 */
export async function buildRepositorySnapshot(
  client: GitHubClient,
  repo: string,
  paths: string[]
): Promise<SnapshotOutcome> {
  const status = await client.getRepoStatus(repo);
  if (!status.ok) {
    if (status.status === 'not_found') {
      return {
        ok: false,
        code: 'repo_not_found',
        message:
          'Repository is private or not found on GitHub. If it is private, configure GITHUB_TOKEN with read access first.',
        details: { repo, status: status.status },
      };
    }
    return {
      ok: false,
      code: 'repo_unavailable',
      message: status.message,
      details: { repo, status: status.status },
    };
  }
  const ref = status.latestCommit?.sha ?? null;
  if (!ref) {
    return {
      ok: false,
      code: 'repo_unavailable',
      message: 'GitHub did not report the latest commit, so the snapshot cannot be pinned to a commit.',
      details: { repo, status: 'error' },
    };
  }

  const files: SnapshotFile[] = [];
  const missing: string[] = [];
  const unread: SnapshotUnread[] = [];
  const omitted: string[] = [];
  let used = 0;

  for (const path of paths) {
    const remaining = MAX_SNAPSHOT_BYTES - used;
    if (remaining <= 0) {
      omitted.push(path);
      continue;
    }
    const file = await client.getFileContents(repo, path, ref);
    if (!file.ok) {
      if (file.status === 'not_found') missing.push(path);
      else unread.push({ path, status: file.status, message: file.message });
      continue;
    }
    const content = truncateUtf8(file.content ?? '', Math.min(MAX_FILE_BYTES, remaining));
    const bytes = Buffer.byteLength(content, 'utf8');
    const originalBytes = file.bytes ?? bytes;
    files.push({ path, sha: file.sha, bytes, truncated: originalBytes > bytes, content });
    used += bytes;
  }

  const htmlUrl = `${status.htmlUrl ?? `https://github.com/${repo}`}/tree/${ref}`;
  return {
    ok: true,
    status,
    snapshot: {
      ref,
      refKind: 'commit',
      htmlUrl,
      commit: status.latestCommit,
      files,
      missing,
      unread,
      omitted,
      totalBytes: used,
      fetchedAt: new Date().toISOString(),
    },
  };
}

export interface RepositoryConnectionFile {
  path: string;
  sha: string | null;
  bytes: number;
  truncated: boolean;
}

export interface RepositoryConnection {
  id: string;
  orgId: string;
  yardId: string;
  provider: 'github';
  repo: string;
  htmlUrl: string;
  defaultBranch: string;
  isPrivate: boolean;
  status: 'connected' | 'disconnected';
  paths: string[];
  ref: string;
  refKind: 'commit';
  commit: GitHubCommitSummary | null;
  snapshotAt: string;
  files: RepositoryConnectionFile[];
  missing: string[];
  unread: SnapshotUnread[];
  omitted: string[];
  totalBytes: number;
  connectedBy: string | null;
  connectedByName: string | null;
  connectedAt: string;
  disconnectedBy: string | null;
  disconnectedByName: string | null;
  disconnectedAt: string | null;
}

interface ConnectionRow {
  id: string;
  org_id: string;
  yard_id: string;
  provider: 'github';
  repo: string;
  html_url: string;
  default_branch: string;
  is_private: boolean;
  paths: string[];
  snapshot_ref: string;
  snapshot: RepositorySnapshot;
  snapshot_at: Date;
  connected_by: string | null;
  connected_by_name?: string | null;
  connected_at: Date;
  disconnected_by: string | null;
  disconnected_by_name?: string | null;
  disconnected_at: Date | null;
}

const CONNECTION_SELECT = `
  SELECT rc.*, cu.name AS connected_by_name, du.name AS disconnected_by_name
  FROM repository_connections rc
  LEFT JOIN users cu ON cu.id = rc.connected_by
  LEFT JOIN users du ON du.id = rc.disconnected_by`;

export function mapRepositoryConnection(row: ConnectionRow): RepositoryConnection {
  const snap = row.snapshot;
  return {
    id: row.id,
    orgId: row.org_id,
    yardId: row.yard_id,
    provider: row.provider,
    repo: row.repo,
    htmlUrl: row.html_url,
    defaultBranch: row.default_branch,
    isPrivate: row.is_private,
    status: row.disconnected_at ? 'disconnected' : 'connected',
    paths: row.paths,
    ref: row.snapshot_ref,
    refKind: 'commit',
    commit: snap.commit ?? null,
    snapshotAt: row.snapshot_at.toISOString(),
    files: (snap.files ?? []).map((f) => ({ path: f.path, sha: f.sha, bytes: f.bytes, truncated: f.truncated })),
    missing: snap.missing ?? [],
    unread: snap.unread ?? [],
    omitted: snap.omitted ?? [],
    totalBytes: snap.totalBytes ?? 0,
    connectedBy: row.connected_by,
    connectedByName: row.connected_by_name ?? null,
    connectedAt: row.connected_at.toISOString(),
    disconnectedBy: row.disconnected_by,
    disconnectedByName: row.disconnected_by_name ?? null,
    disconnectedAt: row.disconnected_at ? row.disconnected_at.toISOString() : null,
  };
}

export async function getActiveRepositoryConnection(
  db: Queryable,
  yardId: string
): Promise<RepositoryConnection | null> {
  const res = await db.query<ConnectionRow>(
    `${CONNECTION_SELECT} WHERE rc.yard_id = $1 AND rc.disconnected_at IS NULL`,
    [yardId]
  );
  return res.rows[0] ? mapRepositoryConnection(res.rows[0]) : null;
}

export async function connectRepository(
  db: Queryable,
  input: {
    orgId: string;
    yardId: string;
    actorUserId: string;
    paths: string[];
    status: GitHubRepoStatusResult;
    snapshot: RepositorySnapshot;
  }
): Promise<RepositoryConnection> {
  const yardRes = await db.query<{ archived_at: Date | null }>('SELECT archived_at FROM yards WHERE id = $1 FOR UPDATE', [
    input.yardId,
  ]);
  if (!yardRes.rows[0]) throw errors.notFound('Yard');
  if (yardRes.rows[0].archived_at) {
    throw errors.unprocessable('yard_archived', 'This yard is archived and read-only. Restore the yard first.', {
      yardId: input.yardId,
    });
  }
  const active = await db.query<{ id: string; repo: string }>(
    'SELECT id, repo FROM repository_connections WHERE yard_id = $1 AND disconnected_at IS NULL',
    [input.yardId]
  );
  if (active.rows[0]) {
    throw new AppError(409, 'already_connected', `This Yard already has a repository connected (${active.rows[0].repo}).`, {
      yardId: input.yardId,
      repo: active.rows[0].repo,
      connectionId: active.rows[0].id,
    });
  }

  const repo = input.status.repo;
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO repository_connections
       (org_id, yard_id, provider, repo, html_url, default_branch, is_private, paths, snapshot_ref, snapshot, snapshot_at, connected_by)
     VALUES ($1, $2, 'github', $3, $4, $5, $6, $7, $8, $9::jsonb, now(), $10)
     RETURNING id`,
    [
      input.orgId,
      input.yardId,
      repo,
      input.status.htmlUrl ?? `https://github.com/${repo}`,
      input.status.defaultBranch ?? 'main',
      input.status.isPrivate === true,
      input.paths,
      input.snapshot.ref,
      JSON.stringify(input.snapshot),
      input.actorUserId,
    ]
  );
  const connectionId = inserted.rows[0]!.id;

  await recordEvent(db, {
    orgId: input.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'repository.connected',
    subjectType: 'repository_connection',
    subjectId: connectionId,
    payload: {
      provider: REPOSITORY_PROVIDER,
      repo,
      htmlUrl: input.status.htmlUrl ?? `https://github.com/${repo}`,
      defaultBranch: input.status.defaultBranch,
      isPrivate: input.status.isPrivate === true,
      ref: input.snapshot.ref,
      refKind: 'commit',
      paths: input.paths,
      files: input.snapshot.files.map((f) => f.path),
      missing: input.snapshot.missing,
      unread: input.snapshot.unread.map((u) => u.path),
      omitted: input.snapshot.omitted,
      totalBytes: input.snapshot.totalBytes,
    },
  });

  const row = await db.query<ConnectionRow>(`${CONNECTION_SELECT} WHERE rc.id = $1`, [connectionId]);
  return mapRepositoryConnection(row.rows[0]!);
}

export async function disconnectRepository(
  db: Queryable,
  input: { orgId: string; yardId: string; actorUserId: string }
): Promise<RepositoryConnection> {
  const activeRes = await db.query<ConnectionRow>(
    `${CONNECTION_SELECT} WHERE rc.yard_id = $1 AND rc.disconnected_at IS NULL FOR UPDATE OF rc`,
    [input.yardId]
  );
  const row = activeRes.rows[0];
  if (!row) {
    throw new AppError(404, 'repository_not_connected', 'No repository is connected to this Yard.', {
      yardId: input.yardId,
    });
  }
  await db.query(
    'UPDATE repository_connections SET disconnected_at = now(), disconnected_by = $2 WHERE id = $1',
    [row.id, input.actorUserId]
  );
  await recordEvent(db, {
    orgId: input.orgId,
    yardId: input.yardId,
    actorUserId: input.actorUserId,
    verb: 'repository.disconnected',
    subjectType: 'repository_connection',
    subjectId: row.id,
    payload: { provider: REPOSITORY_PROVIDER, repo: row.repo, ref: row.snapshot_ref },
  });
  const updated = await db.query<ConnectionRow>(`${CONNECTION_SELECT} WHERE rc.id = $1`, [row.id]);
  return mapRepositoryConnection(updated.rows[0]!);
}

export interface RepositoryReadContext {
  connectionId: string;
  provider: 'github';
  repo: string;
  htmlUrl: string;
  ref: string;
  refKind: 'commit';
  commit: GitHubCommitSummary | null;
  pinnedAt: string;
  isPrivate: boolean;
  files: SnapshotFile[];
  missing: string[];
  unread: SnapshotUnread[];
  omitted: string[];
  bytes: number;
}

/** The declared read context of the Yard's active connection; refuses when none is connected. */
export async function readRepositoryContext(db: Queryable, yardId: string): Promise<RepositoryReadContext> {
  const rowRes = await db.query<ConnectionRow>(
    'SELECT * FROM repository_connections WHERE yard_id = $1 AND disconnected_at IS NULL',
    [yardId]
  );
  const row = rowRes.rows[0];
  if (!row) {
    throw new AppError(404, 'repository_not_connected', 'No repository is connected to this Yard.', { yardId });
  }
  const snap = row.snapshot;
  return {
    connectionId: row.id,
    provider: row.provider,
    repo: row.repo,
    htmlUrl: row.html_url,
    ref: row.snapshot_ref,
    refKind: 'commit',
    commit: snap.commit ?? null,
    pinnedAt: row.snapshot_at.toISOString(),
    isPrivate: row.is_private,
    files: snap.files ?? [],
    missing: snap.missing ?? [],
    unread: snap.unread ?? [],
    omitted: snap.omitted ?? [],
    bytes: snap.totalBytes ?? 0,
  };
}
