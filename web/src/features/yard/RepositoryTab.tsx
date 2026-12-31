import { useState, type FormEvent } from 'react';
import { GitBranch, GitCommitHorizontal, Trash2 } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { errorMeta, errorTitle } from '../../lib/describe.ts';
import type { RepositoryConnection, RepositoryReadContext } from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { ErrorState, Skeleton } from '../../components/ui/States.tsx';

interface RepositoryTabProps {
  yardId: string;
  connection: RepositoryConnection | null;
  context: RepositoryReadContext | null;
  contextLoading: boolean;
  contextError: ApiError | null;
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canAdmin: boolean;
  yardArchived: boolean;
  onChanged(): void;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : '';
}

/**
 * "Repository" (M4.1; OD-49, OD-50, OD-56, OD-58): the one GitHub repository
 * connected to this Yard, its pinned snapshot commit and the declared read
 * paths agent runs read from. Connect and disconnect require the admin role.
 */
export function RepositoryTab({
  yardId,
  connection,
  context,
  contextLoading,
  contextError,
  loading,
  error,
  onRetry,
  canAdmin,
  yardArchived,
  onChanged,
}: RepositoryTabProps) {
  const toast = useToast();
  const [repoText, setRepoText] = useState('');
  const [pathsText, setPathsText] = useState('README.md');
  const [busy, setBusy] = useState<'connect' | 'disconnect' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = canAdmin && !yardArchived;

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const repo = repoText.trim();
    if (!repo) {
      setFormError('Enter a GitHub repository as owner/repo.');
      return;
    }
    setFormError(null);
    const paths = pathsText
      .split(/[\n,]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    setBusy('connect');
    try {
      const res = await api.connectRepository(yardId, { repo, paths });
      const c = res.connection;
      toast.success(
        'Repository connected',
        c ? `${c.repo} pinned at ${c.ref.slice(0, 7)} · ${c.files.length} file${c.files.length === 1 ? '' : 's'} read` : 'Connected.'
      );
      setRepoText('');
      onChanged();
    } catch (err) {
      const e2 = toApiError(err);
      setFormError(e2.message);
      toast.error(errorTitle(e2), e2.message, errorMeta(e2));
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    if (busy || !connection) return;
    setBusy('disconnect');
    try {
      await api.disconnectRepository(yardId);
      toast.success('Repository disconnected', `${connection.repo} — agent runs no longer read it.`);
      onChanged();
    } catch (err) {
      const e2 = toApiError(err);
      toast.error(errorTitle(e2), e2.message, errorMeta(e2));
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading repository">
        <Skeleton className="h-[120px] w-full rounded-[10px]" />
        <Skeleton className="h-[86px] w-full rounded-[10px]" />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={onRetry} />;

  const contextFile = (path: string) => context?.files.find((f) => f.path === path) ?? null;

  return (
    <div className="space-y-6" aria-label="Repository">
      {yardArchived && (
        <p className="text-[11.5px] text-fg-subtle">
          This Yard is archived — the repository connection is read-only until it is restored.
        </p>
      )}

      {!connection ? (
        <section aria-label="Connect a repository" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-[13px] font-semibold text-fg">No repository is connected to this Yard</h2>
            <p className="text-[11.5px] text-fg-subtle">One GitHub repository per Yard</p>
          </div>
          <p className="mt-1.5 max-w-2xl text-[12.5px] text-fg-muted">
            Connect a repository so agents can read its declared files from a snapshot pinned to one commit. A private
            repository is connectable only when the server's GitHub token can read it; the token is never shown.
          </p>
          {canManage ? (
            <form className="mt-4 space-y-3" onSubmit={connect} aria-label="Connect repository form">
              <div>
                <label htmlFor="repository-repo" className="block text-[11.5px] font-medium text-fg-muted">
                  GitHub repository
                </label>
                <input
                  id="repository-repo"
                  name="repo"
                  type="text"
                  value={repoText}
                  onChange={(e) => setRepoText(e.target.value)}
                  placeholder="owner/repo or https://github.com/owner/repo"
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-1 h-9 w-full rounded-[5px] border border-line bg-overlay px-3 font-mono text-[12.5px] text-fg placeholder:text-fg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
              </div>
              <div>
                <label htmlFor="repository-paths" className="block text-[11.5px] font-medium text-fg-muted">
                  Declared read paths
                </label>
                <input
                  id="repository-paths"
                  name="paths"
                  type="text"
                  value={pathsText}
                  onChange={(e) => setPathsText(e.target.value)}
                  placeholder="README.md, docs/guide.md"
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-1 h-9 w-full rounded-[5px] border border-line bg-overlay px-3 font-mono text-[12.5px] text-fg placeholder:text-fg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Comma or newline separated relative file paths · up to 8 files · 16 KB per file, 32 KB per snapshot ·
                  leave empty to connect without reading files
                </p>
              </div>
              {formError && (
                <p role="alert" className="rounded-[6px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                  {formError}
                </p>
              )}
              <Button type="submit" variant="primary" loading={busy === 'connect'} disabled={busy !== null}>
                Connect repository
              </Button>
            </form>
          ) : !canAdmin ? (
            <p className="mt-3 text-[11.5px] text-fg-subtle">Connecting and disconnecting a repository requires the admin role.</p>
          ) : null}
        </section>
      ) : (
        <>
          <section aria-label="Connected repository" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <GitBranch className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                  <a
                    href={connection.htmlUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="truncate text-[14px] font-semibold text-fg underline decoration-line underline-offset-4 hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    {connection.repo}
                  </a>
                  <Chip tone={connection.isPrivate ? 'warn' : 'neutral'}>{connection.isPrivate ? 'Private' : 'Public'}</Chip>
                  <Chip tone="ok">Connected</Chip>
                </div>
                <p className="mt-1.5 text-[11.5px] text-fg-subtle">
                  Connected {connection.connectedByName ? `by ${connection.connectedByName} ` : ''}
                  {formatDate(connection.connectedAt)} · default branch {connection.defaultBranch}
                </p>
              </div>
              {canManage && (
                <Button
                  variant="danger"
                  icon={<Trash2 />}
                  loading={busy === 'disconnect'}
                  disabled={busy !== null}
                  onClick={disconnect}
                >
                  Disconnect repository
                </Button>
              )}
            </div>

            <div className="mt-4 rounded-[8px] border border-line bg-overlay px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <GitCommitHorizontal className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                <span className="mono-label text-fg-subtle">Pinned snapshot</span>
                <span className="font-mono text-[12px] font-medium text-fg">{connection.ref.slice(0, 7)}</span>
                {connection.commit && (
                  <>
                    <span className="min-w-0 truncate text-[12.5px] text-fg-muted">{connection.commit.message}</span>
                    <span className="text-[11.5px] text-fg-subtle">
                      {connection.commit.author}
                      {connection.commit.date ? ` · ${formatDate(connection.commit.date)}` : ''}
                    </span>
                  </>
                )}
                {connection.commit?.url && (
                  <a
                    href={connection.commit.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-[11.5px] text-fg-muted underline decoration-line underline-offset-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    View commit
                  </a>
                )}
              </div>
              <p className="mt-1.5 break-all font-mono text-[11px] text-fg-subtle">{connection.ref}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] text-fg-subtle">Declared paths:</span>
                {connection.paths.length === 0 ? (
                  <span className="text-[11.5px] text-fg-muted">none — metadata only</span>
                ) : (
                  connection.paths.map((p) => (
                    <Chip key={p} tone="neutral">
                      {p}
                    </Chip>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className="text-[13px] font-semibold text-fg">Snapshot files</h2>
                <p className="text-[11.5px] text-fg-subtle">
                  {connection.files.length} of {connection.paths.length} declared read · {formatBytes(connection.totalBytes)} of{' '}
                  {formatBytes(32 * 1024)} limit
                </p>
              </div>
              {connection.files.length === 0 ? (
                <p className="mt-2 rounded-[8px] border border-line bg-overlay px-3.5 py-3 text-[12.5px] text-fg-muted">
                  No files were read for this snapshot. Agent runs still see the pinned commit and the declared paths.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5" aria-label="Snapshot files">
                  {connection.files.map((f) => {
                    const full = contextFile(f.path);
                    return (
                      <li key={f.path} className="rounded-[8px] border border-line bg-overlay px-3 py-2">
                        <details>
                          <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-[12.5px] text-fg">
                            <span className="font-mono">{f.path}</span>
                            <Chip tone="neutral">{formatBytes(f.bytes)}</Chip>
                            {f.truncated && <Chip tone="warn">truncated</Chip>}
                          </summary>
                          {contextLoading ? (
                            <p className="mt-2 text-[11.5px] text-fg-subtle">Loading content…</p>
                          ) : full ? (
                            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-[6px] border border-line bg-surface p-3 font-mono text-[11.5px] leading-relaxed text-fg-muted">
                              {full.content}
                            </pre>
                          ) : (
                            <p className="mt-2 text-[11.5px] text-fg-subtle">
                              Content unavailable{contextError ? `: ${contextError.message}` : '.'}
                            </p>
                          )}
                        </details>
                      </li>
                    );
                  })}
                </ul>
              )}

              {connection.missing.length > 0 && (
                <p className="mt-2.5 text-[11.5px] text-warn">
                  Not found at this commit: <span className="font-mono">{connection.missing.join(', ')}</span>
                </p>
              )}
              {connection.unread.length > 0 && (
                <p className="mt-1.5 text-[11.5px] text-warn">
                  Could not be read at this commit:{' '}
                  <span className="font-mono">{connection.unread.map((u) => `${u.path} (${u.status})`).join(', ')}</span>
                </p>
              )}
              {connection.omitted.length > 0 && (
                <p className="mt-1.5 text-[11.5px] text-warn">
                  Omitted past the snapshot byte limit: <span className="font-mono">{connection.omitted.join(', ')}</span>
                </p>
              )}
              {contextError && !context && (
                <p className="mt-2.5 text-[11.5px] text-fg-subtle">File contents could not be loaded: {contextError.message}</p>
              )}
              <p className="mt-3 text-[11.5px] text-fg-subtle">
                Agent runs whose task class declares the repository source read this snapshot at commit{' '}
                <span className="font-mono">{connection.ref.slice(0, 7)}</span> and record the ref in their context manifest.
                Secrets in file text are redacted before a run stores or sends its context; the snapshot itself is unchanged.
              </p>
            </div>
          </section>

          {!canAdmin && (
            <p className="text-[11.5px] text-fg-subtle">Connecting and disconnecting a repository requires the admin role.</p>
          )}
        </>
      )}
    </div>
  );
}
