export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string | null;
  url: string | null;
}

export type GitHubRepoStatusCode = 'live' | 'not_found' | 'rate_limited' | 'invalid_repo' | 'error';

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

export type GitHubFileStatusCode = 'ok' | 'not_found' | 'rate_limited' | 'error';

export interface GitHubFileResult {
  ok: boolean;
  status: GitHubFileStatusCode;
  path: string;
  ref: string;
  sha: string | null;
  bytes: number | null;
  /** UTF-8 text of the file; null unless status is `ok`. */
  content: string | null;
  message: string;
}

export interface GitHubClient {
  getRepoStatus(repoSlug: string): Promise<GitHubRepoStatusResult>;
  /** Reads one text file at a commit ref through the GitHub contents API (M4.1, OD-56). */
  getFileContents(repoSlug: string, path: string, ref: string): Promise<GitHubFileResult>;
}

/** Every path segment is URL-encoded; the caller has already validated the path. */
function encodeContentPath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

const VALID_REPO_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

/**
 * Extracts a clean `owner/repo` slug from a full URL or raw string. Rejects
 * path traversal and anything that is not a plain GitHub slug before any
 * outbound request is made.
 */
export function parseGitHubRepoSlug(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  if (/^https?:\/\//i.test(cleaned)) {
    const host = cleaned.replace(/^https?:\/\//i, '').split('/')[0]?.toLowerCase() ?? '';
    if (host !== 'github.com' && host !== 'www.github.com') return null;
  }

  cleaned = cleaned
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/^github\.com\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = cleaned.split('/');
  if (parts.length < 2) return null;
  if (parts.some((p) => p === '..' || p === '.')) return null;
  const owner = parts[0]?.trim() ?? '';
  const name = parts[1]?.trim() ?? '';
  if (!VALID_REPO_SEGMENT.test(owner) || !VALID_REPO_SEGMENT.test(name)) return null;
  if (owner.includes('..') || name.includes('..')) return null;
  return `${owner}/${name}`;
}

interface RepoJson {
  full_name?: string;
  html_url?: string;
  default_branch?: string;
  stargazers_count?: number;
  open_issues_count?: number;
  private?: boolean;
  pushed_at?: string;
}

interface CommitJson {
  sha?: string;
  html_url?: string;
  commit?: { message?: string; author?: { name?: string; date?: string } };
  author?: { login?: string } | null;
}

export function normalizeGitHubApiPayload(params: {
  repo: string;
  repoJson: RepoJson;
  latestCommitJson?: CommitJson | null;
  checkedAt?: string;
}): GitHubRepoStatusResult {
  const checkedAt = params.checkedAt ?? new Date().toISOString();
  const c = params.latestCommitJson;
  const fullSha = typeof c?.sha === 'string' ? c.sha : '';
  const firstLine =
    typeof c?.commit?.message === 'string' ? c.commit.message.split('\n')[0]?.trim() || 'Commit' : '';

  const latestCommit: GitHubCommitSummary | null = fullSha
    ? {
        sha: fullSha,
        shortSha: fullSha.slice(0, 7),
        message: firstLine,
        author: c?.author?.login || c?.commit?.author?.name || 'Contributor',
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
    stars: typeof params.repoJson.stargazers_count === 'number' ? params.repoJson.stargazers_count : null,
    openIssues: typeof params.repoJson.open_issues_count === 'number' ? params.repoJson.open_issues_count : null,
    isPrivate: typeof params.repoJson.private === 'boolean' ? params.repoJson.private : null,
    pushedAt: params.repoJson.pushed_at ?? null,
    latestCommit,
    message: latestCommit ? `Live on ${branch} · ${latestCommit.shortSha}` : `Live on ${branch}`,
    checkedAt,
  };
}

function failure(
  slug: string,
  status: GitHubRepoStatusCode,
  message: string,
  checkedAt: string
): GitHubRepoStatusResult {
  return {
    ok: false,
    status,
    repo: slug,
    htmlUrl: `https://github.com/${slug}`,
    defaultBranch: null,
    stars: null,
    openIssues: null,
    isPrivate: null,
    pushedAt: null,
    latestCommit: null,
    message,
    checkedAt,
  };
}

export function createGitHubClient(opts: {
  token: string | null;
  fetchImpl?: typeof fetch;
}): GitHubClient {
  const fetchImpl = opts.fetchImpl ?? fetch;

  return {
    async getRepoStatus(slug: string): Promise<GitHubRepoStatusResult> {
      const checkedAt = new Date().toISOString();
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ShipYards-Platform',
      };
      if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

      try {
        const repoRes = await fetchImpl(`https://api.github.com/repos/${slug}`, {
          headers,
          signal: AbortSignal.timeout(8000),
        });

        if (repoRes.status === 404) {
          return failure(slug, 'not_found', 'Repository is private or not found on GitHub.', checkedAt);
        }
        if (repoRes.status === 403 || repoRes.status === 429) {
          return failure(slug, 'rate_limited', 'GitHub API rate limit reached. Try again shortly.', checkedAt);
        }
        if (!repoRes.ok) {
          return failure(slug, 'error', `GitHub returned HTTP ${repoRes.status}.`, checkedAt);
        }

        const repoJson = (await repoRes.json()) as RepoJson;

        let latestCommitJson: CommitJson | null = null;
        try {
          const commitsRes = await fetchImpl(`https://api.github.com/repos/${slug}/commits?per_page=1`, {
            headers,
            signal: AbortSignal.timeout(6000),
          });
          if (commitsRes.ok) {
            const list = (await commitsRes.json()) as CommitJson[];
            if (Array.isArray(list) && list[0]) latestCommitJson = list[0];
          }
        } catch {
          // Keep the repository metadata even if the commit lookup times out.
        }

        return normalizeGitHubApiPayload({ repo: slug, repoJson, latestCommitJson, checkedAt });
      } catch {
        return failure(slug, 'error', 'Could not reach GitHub API from this environment.', checkedAt);
      }
    },

    async getFileContents(slug: string, path: string, ref: string): Promise<GitHubFileResult> {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ShipYards-Platform',
      };
      if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
      const failed = (status: GitHubFileStatusCode, message: string): GitHubFileResult => ({
        ok: false,
        status,
        path,
        ref,
        sha: null,
        bytes: null,
        content: null,
        message,
      });

      try {
        const res = await fetchImpl(
          `https://api.github.com/repos/${slug}/contents/${encodeContentPath(path)}?ref=${encodeURIComponent(ref)}`,
          { headers, signal: AbortSignal.timeout(8000) }
        );
        if (res.status === 404) return failed('not_found', 'File was not found at this ref.');
        if (res.status === 403 || res.status === 429) {
          return failed('rate_limited', 'GitHub API rate limit reached. Try again shortly.');
        }
        if (!res.ok) return failed('error', `GitHub returned HTTP ${res.status}.`);

        const json = (await res.json()) as {
          type?: string;
          sha?: string;
          size?: number;
          encoding?: string;
          content?: string;
        };
        if (json.type && json.type !== 'file') return failed('not_found', 'Path is not a file.');
        if (json.encoding !== 'base64' || typeof json.content !== 'string') {
          return failed('error', 'File is too large or is not a text file the contents API can return.');
        }
        const buffer = Buffer.from(json.content.replace(/\s+/g, ''), 'base64');
        if (buffer.includes(0)) return failed('error', 'File is not a text file.');
        return {
          ok: true,
          status: 'ok',
          path,
          ref,
          sha: typeof json.sha === 'string' ? json.sha : null,
          bytes: buffer.length,
          content: buffer.toString('utf8'),
          message: 'ok',
        };
      } catch {
        return failed('error', 'Could not reach GitHub API from this environment.');
      }
    },
  };
}
