import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, GitBranch, ShieldCheck } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { STATUS_LABEL, errorMeta, errorTitle } from '../../lib/describe.ts';
import { roleAtLeast, type Deliverable, type Evidence, type GitHubSummary, type OrgRole } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Field, Input, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { EvidenceCard } from './EvidenceCard.tsx';

interface EvidenceTabProps {
  yardId: string;
  evidence: Evidence[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  role: OrgRole;
  canBuild: boolean;
  deliverables: Deliverable[];
  onChanged(): void;
}

interface CheckResult {
  tone: 'ok' | 'warn' | 'danger';
  title: string;
  detail: string;
  meta?: string;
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

export function EvidenceTab({
  yardId,
  evidence,
  loading,
  error,
  onRetry,
  role,
  canBuild,
  deliverables,
  onChanged,
}: EvidenceTabProps) {
  const { session } = useAuth();
  const toast = useToast();
  const ids = useFieldIds('github-repo');
  const signoffDelivIds = useFieldIds('signoff-deliverable');
  const signoffNoteIds = useFieldIds('signoff-note');

  const canSignoff = roleAtLeast(role, 'admin');
  const openDeliverables = deliverables.filter((d) => d.status !== 'verified');

  const [repo, setRepo] = useState('');
  const [repoError, setRepoError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);

  const [signoffDeliverableId, setSignoffDeliverableId] = useState<string>(openDeliverables[0]?.id ?? '');
  const [signoffNote, setSignoffNote] = useState('');
  const [signoffError, setSignoffError] = useState<string | null>(null);
  const [signingOff, setSigningOff] = useState(false);
  const [signoffResult, setSignoffResult] = useState<CheckResult | null>(null);

  useEffect(() => {
    if (!openDeliverables.some((d) => d.id === signoffDeliverableId)) {
      setSignoffDeliverableId(openDeliverables[0]?.id ?? '');
    }
  }, [openDeliverables, signoffDeliverableId]);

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

  async function onSignoffSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || signingOff || !canSignoff) return;
    const cleanNote = signoffNote.trim();
    if (!signoffDeliverableId) {
      setSignoffError('Select a deliverable to sign off.');
      return;
    }
    if (cleanNote.length < 5) {
      setSignoffError('Write a brief rationale of at least 5 characters.');
      return;
    }
    setSignoffError(null);
    setSignoffResult(null);
    setSigningOff(true);
    try {
      await api.manualSignoff(yardId, { deliverableId: signoffDeliverableId, note: cleanNote });
      const target = deliverables.find((d) => d.id === signoffDeliverableId);
      const resSummary: CheckResult = {
        tone: 'ok',
        title: 'Manual sign-off recorded',
        detail: target
          ? `Linked to “${target.title}”. Complete all stages to verify.`
          : 'Linked to deliverable. Complete all stages to verify.',
      };
      setSignoffResult(resSummary);
      setSignoffNote('');
      toast.success(resSummary.title, resSummary.detail);
      onChanged();
    } catch (err) {
      const e2 = toApiError(err);
      const meta = errorMeta(e2);
      setSignoffResult({ tone: 'danger', title: errorTitle(e2), detail: e2.message, meta });
      toast.error(errorTitle(e2), e2.message, meta);
    } finally {
      setSigningOff(false);
    }
  }

  return (
    <div className="space-y-7">
      <section aria-label="Manual sign-off" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading className="mb-1.5">Manual sign-off</SectionHeading>
        <p className="mb-3.5 max-w-2xl text-[12.5px] leading-relaxed text-fg-muted">
          Records an owner or admin approval with a written rationale directly against a deliverable. Manual sign-off satisfies the evidence gate
          once every stage is complete.
        </p>
        {openDeliverables.length === 0 ? (
          <p className="text-[12.5px] text-fg-subtle">
            {deliverables.length === 0
              ? 'Create a deliverable before recording a manual sign-off.'
              : 'All deliverables in this yard are already verified and frozen.'}
          </p>
        ) : (
          <form onSubmit={onSignoffSubmit} noValidate className="space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
              <Field label="Deliverable" htmlFor={signoffDelivIds.id}>
                <Select
                  id={signoffDelivIds.id}
                  value={signoffDeliverableId}
                  onChange={(e) => setSignoffDeliverableId(e.target.value)}
                  disabled={!canSignoff || signingOff}
                >
                  {openDeliverables.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({STATUS_LABEL[d.status]})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Sign-off note" htmlFor={signoffNoteIds.id} error={signoffError ?? undefined}>
                <Textarea
                  id={signoffNoteIds.id}
                  rows={2}
                  value={signoffNote}
                  onChange={(e) => {
                    setSignoffNote(e.target.value);
                    if (signoffError) setSignoffError(null);
                  }}
                  placeholder="Why this deliverable is safe to verify (min. 5 characters)"
                  maxLength={2000}
                  aria-invalid={signoffError ? true : undefined}
                  disabled={!canSignoff || signingOff}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!canSignoff ? (
                <p className="text-[12px] text-fg-subtle">Manual sign-off requires the owner or admin role.</p>
              ) : (
                <span className="text-[12px] text-fg-subtle">Recorded with your name, role ({role}), and timestamp in the logbook.</span>
              )}
              <Button
                variant="ok"
                type="submit"
                icon={<ShieldCheck />}
                loading={signingOff}
                disabled={!canSignoff || signingOff}
              >
                {signingOff ? 'Recording…' : 'Record sign-off'}
              </Button>
            </div>
          </form>
        )}
        {signoffResult && (
          <InlineNotice
            tone={signoffResult.tone}
            icon={signoffResult.tone === 'ok' ? <CheckCircle2 /> : <AlertTriangle />}
            className="mt-3.5"
          >
            <p className="font-medium text-fg">{signoffResult.title}</p>
            <p className="mt-0.5 text-fg-muted">{signoffResult.detail}</p>
            {signoffResult.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{signoffResult.meta}</p>}
          </InlineNotice>
        )}
      </section>

      <section aria-label="Check a GitHub repository" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading className="mb-1.5">Check a GitHub repository</SectionHeading>
        <p className="mb-3.5 max-w-2xl text-[12.5px] leading-relaxed text-fg-muted">
          Records a snapshot of a public repository — or a private one when the server token has access — including default branch,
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
