export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string | null;
  url: string | null;
}

export type GitHubRepoStatusCode =
  | 'live'
  | 'not_found'
  | 'rate_limited'
  | 'invalid_repo'
  | 'error';

export interface GitHubRepoStatusResult {
  ok: boolean;
  status: GitHubRepoStatusCode;
  repo: string;
  htmlUrl: string | null;
  defaultBranch: string | null;
  stars: number | null;
  openIssues: number | null;
  isPrivate: boolean | null;
  pushedAt: string | null;
  latestCommit: GitHubCommitSummary | null;
  message: string;
  checkedAt: string;
}

const VALID_REPO_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

/**
 * Extracts a clean `owner/repo` slug from full URLs (`github.com/owner/repo`,
 * `https://github.com/owner/repo.git`) or raw `owner/repo` strings, rejecting
 * traversal segments or invalid characters before any network request.
 */
export function parseGitHubRepoSlug(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  cleaned = cleaned
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/^github\.com\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = cleaned.split('/');
  if (parts.length < 2) return null;
  const owner = parts[0]?.trim() ?? '';
  const name = parts[1]?.trim() ?? '';

  if (
    !VALID_REPO_SEGMENT.test(owner) ||
    !VALID_REPO_SEGMENT.test(name) ||
    owner.includes('..') ||
    name.includes('..')
  ) {
    return null;
  }

  return `${owner}/${name}`;
}

export function formatRelativeGitHubTimestamp(
  isoDate: string | null,
  nowMs = Date.now()
): string {
  if (!isoDate) return 'Unknown time';
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return 'Unknown time';

  const diffSec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(parsed).toISOString().slice(0, 10);
}

export function normalizeGitHubApiPayload(params: {
  repo: string;
  repoJson: {
    full_name?: string;
    html_url?: string;
    default_branch?: string;
    stargazers_count?: number;
    open_issues_count?: number;
    private?: boolean;
    pushed_at?: string;
  };
  latestCommitJson?: {
    sha?: string;
    html_url?: string;
    commit?: {
      message?: string;
      author?: { name?: string; date?: string };
    };
    author?: { login?: string } | null;
  } | null;
  checkedAt?: string;
}): GitHubRepoStatusResult {
  const checkedAt = params.checkedAt ?? new Date().toISOString();
  const c = params.latestCommitJson;
  const fullSha = typeof c?.sha === 'string' ? c.sha : '';
  const firstLineMsg =
    typeof c?.commit?.message === 'string'
      ? c.commit.message.split('\n')[0]?.trim() || 'Commit'
      : '';

  const latestCommit: GitHubCommitSummary | null = fullSha
    ? {
        sha: fullSha,
        shortSha: fullSha.slice(0, 7),
        message: firstLineMsg,
        author:
          c?.author?.login ||
          c?.commit?.author?.name ||
          'Contributor',
        date: c?.commit?.author?.date ?? null,
        url: typeof c?.html_url === 'string' ? c.html_url : null,
      }
    : null;

  const branch = params.repoJson.default_branch ?? 'main';
  return {
    ok: true,
    status: 'live',
    repo: params.repoJson.full_name ?? params.repo,
    htmlUrl: params.repoJson.html_url ?? `https://github.com/${params.repo}`,
    defaultBranch: branch,
    stars:
      typeof params.repoJson.stargazers_count === 'number'
        ? params.repoJson.stargazers_count
        : null,
    openIssues:
      typeof params.repoJson.open_issues_count === 'number'
        ? params.repoJson.open_issues_count
        : null,
    isPrivate:
      typeof params.repoJson.private === 'boolean'
        ? params.repoJson.private
        : null,
    pushedAt: params.repoJson.pushed_at ?? null,
    latestCommit,
    message: latestCommit
      ? `Live on ${branch} · ${latestCommit.shortSha}`
      : `Live on ${branch}`,
    checkedAt,
  };
}
