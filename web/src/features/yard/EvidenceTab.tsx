import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, GitBranch } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { errorMeta, errorTitle } from '../../lib/describe.ts';
import type { Deliverable, Evidence, GitHubSummary } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Field, Input, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { EvidenceCard } from './EvidenceCard.tsx';

interface EvidenceTabProps {
  yardId: string;
  evidence: Evidence[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  deliverables: Deliverable[];
  onChanged(): void;
}

interface CheckResult {
  tone: 'ok' | 'warn' | 'danger';
  title: string;
  detail: string;
}

function summarizeResult(status: GitHubSummary): CheckResult {
  if (status.ok) {
    const bits = [
      status.defaultBranch ? `default branch ${status.defaultBranch}` : '',
      status.stars !== null ? `${status.stars} ${status.stars === 1 ? 'star' : 'stars'}` : '',
      status.isPrivate === null ? '' : status.isPrivate ? 'private' : 'public',
      status.latestCommit ? `latest commit ${status.latestCommit.shortSha}` : '',
    ].filter(Boolean);
    return { tone: 'ok', title: `Recorded ${status.repo}`, detail: bits.join(' · ') || status.message };
  }
  const tone = status.status === 'rate_limited' ? 'warn' : 'danger';
  return { tone, title: `GitHub check: ${status.status.replace('_', ' ')}`, detail: status.message };
}

export function EvidenceTab({ yardId, evidence, loading, error, onRetry, canBuild, deliverables, onChanged }: EvidenceTabProps) {
  const { session } = useAuth();
  const toast = useToast();
  const ids = useFieldIds('github-repo');
  const [repo, setRepo] = useState('');
  const [repoError, setRepoError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || checking || !canBuild) return;
    const clean = repo.trim();
    if (clean.length < 3) {
      setRepoError('Enter a repository as owner/repo or a github.com URL.');
      return;
    }
    setRepoError(null);
    setResult(null);
    setChecking(true);
    try {
      const res = await api.githubCheck(yardId, clean);
      const summary = summarizeResult(res.status);
      setResult(summary);
      toast.push(summary.tone === 'ok' ? 'success' : summary.tone === 'warn' ? 'info' : 'error', summary.title, summary.detail);
      if (res.status.ok) setRepo('');
      onChanged();
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.code === 'invalid_repo') {
        setRepoError('That does not look like a GitHub repository. Use owner/repo or a github.com URL.');
      } else {
        toast.error(errorTitle(e2), e2.message, errorMeta(e2));
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-7">
      <section aria-label="Check a GitHub repository" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading className="mb-1.5">Check a GitHub repository</SectionHeading>
        <p className="mb-3.5 max-w-2xl text-[12.5px] leading-relaxed text-fg-muted">
          Records a live snapshot of a public repository — or a private one when the server token has access — including default branch,
          stars, open issues and latest commit, as evidence in this yard.
        </p>
        <form onSubmit={onSubmit} noValidate>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field label="Repository" htmlFor={ids.id} className="flex-1" error={repoError ?? undefined}>
              <Input
                id={ids.id}
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="owner/repo or https://github.com/owner/repo"
                className="font-mono text-[12.5px]"
                maxLength={200}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={repoError ? true : undefined}
                disabled={!canBuild || checking}
              />
            </Field>
            <Button
              variant="secondary"
              type="submit"
              icon={<GitBranch />}
              loading={checking}
              disabled={!canBuild || checking}
              className="sm:shrink-0"
            >
              {checking ? 'Checking…' : 'Check repository'}
            </Button>
          </div>
        </form>
        {!canBuild && (
          <p className="mt-2.5 text-[12px] text-fg-subtle">Checking repositories requires the builder role.</p>
        )}
        {result && (
          <InlineNotice
            tone={result.tone}
            icon={result.tone === 'ok' ? <CheckCircle2 /> : <AlertTriangle />}
            className="mt-3.5"
          >
            <p className="font-medium text-fg">{result.title}</p>
            <p className="mt-0.5 text-fg-muted">{result.detail}</p>
          </InlineNotice>
        )}
      </section>

      <section aria-label="Recorded evidence">
        <SectionHeading
          className="mb-3"
          action={
            <span className="tabular font-mono text-[11px] text-fg-subtle">
              {evidence.length} {evidence.length === 1 ? 'record' : 'records'}
            </span>
          }
        >
          Recorded evidence
        </SectionHeading>

        {loading && evidence.length === 0 ? (
          <div className="space-y-3" aria-hidden="true">
            <Skeleton className="h-[120px] w-full rounded-[8px]" />
            <Skeleton className="h-[120px] w-full rounded-[8px]" />
          </div>
        ) : error && evidence.length === 0 ? (
          <ErrorState error={error} onRetry={onRetry} />
        ) : evidence.length === 0 ? (
          <EmptyState
            icon={<FileCheck2 />}
            title="No evidence yet"
            description="Evidence is what the verification gate reads: passing AI audits, GitHub repository snapshots and manual sign-offs. Everything recorded lands here, newest first."
          />
        ) : (
          <ul className="space-y-3">
            {evidence.map((e) => (
              <li key={e.id}>
                <EvidenceCard evidence={e} deliverables={deliverables} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
