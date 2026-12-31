import { ArrowUpRight, GitCommitHorizontal } from 'lucide-react';
import {
  asAiAudit,
  asAiRiskReview,
  asAiTestPlan,
  asGitHubSummary,
  asManualSignoff,
  evidenceKindLabel,
  formatGitHubMessage,
  githubStatusLabel,
  type Tone,
} from '../../lib/describe.ts';
import { compactNumber, formatDateTime, formatTime, relativeTime, shortId, truncate } from '../../lib/format.ts';
import type { Deliverable, Evidence } from '../../lib/types.ts';
import { Chip } from '../../components/ui/Badge.tsx';

interface EvidenceCardProps {
  evidence: Evidence;
  deliverables?: Deliverable[];
  /** Compact rows are used inside the deliverable detail; full cards in the Evidence tab. */
  compact?: boolean;
}

export function EvidenceCard({ evidence: e, deliverables = [], compact = false }: EvidenceCardProps) {
  const linked = e.deliverableId ? deliverables.find((d) => d.id === e.deliverableId) : undefined;

  if (e.kind === 'ai_audit') {
    const audit = asAiAudit(e.summary);
    const pass = audit.verdict === 'pass';
    return (
      <article className={cardClass(compact)}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={pass ? 'ok' : 'warn'}>{pass ? 'Audit · pass' : 'Audit · needs work'}</Chip>
          {linked && <span className="truncate text-[12px] text-fg-muted">{linked.title}</span>}
          <time className="ml-auto shrink-0 text-[11.5px] text-fg-subtle" dateTime={e.observedAt} title={formatDateTime(e.observedAt)}>
            {relativeTime(e.observedAt)}
          </time>
        </div>
        {audit.summary && <p className="mt-2.5 text-[12.5px] leading-relaxed text-fg-muted">{audit.summary}</p>}
        {audit.gaps.length > 0 && (
          <div className="mt-2.5">
            <p className="mono-label text-fg-subtle">Gaps</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-relaxed text-fg-muted marker:text-fg-subtle">
              {audit.gaps.map((gap, i) => (
                <li key={i}>{gap}</li>
              ))}
            </ul>
          </div>
        )}
        {!compact ? (
          <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2.5 font-mono text-[10.5px] text-fg-subtle">
            <div className="flex gap-1">
              <dt>agent</dt>
              <dd className="text-fg-muted">deliverable-auditor</dd>
            </div>
            {audit.requestedByName && (
              <div className="flex gap-1">
                <dt>requested by</dt>
                <dd className="text-fg-muted">{audit.requestedByName}</dd>
              </div>
            )}
            {audit.model && (
              <div className="flex gap-1">
                <dt>model</dt>
                <dd className="text-fg-muted">
                  {audit.provider ? `${audit.provider} · ` : ''}
                  {audit.model}
                </dd>
              </div>
            )}
            <div className="flex gap-1">
              <dt>run</dt>
              <dd className="text-fg-muted">{shortId(e.externalRef)}</dd>
            </div>
          </dl>
        ) : (
          audit.requestedByName && (
            <p className="mt-2 font-mono text-[10.5px] text-fg-subtle">
              requested by <span className="text-fg-muted">{audit.requestedByName}</span>
            </p>
          )
        )}
      </article>
    );
  }

  if (e.kind === 'github_repo') {
    const gh = asGitHubSummary(e.summary);
    return (
      <article className={cardClass(compact)}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={gh.ok ? 'ok' : gh.status === 'rate_limited' ? 'warn' : 'danger'}>GitHub · {githubStatusLabel(gh.status)}</Chip>
          <span className="truncate font-mono text-[12px] text-fg">{gh.repo}</span>
          <time className="ml-auto shrink-0 text-[11.5px] text-fg-subtle" dateTime={e.observedAt} title={formatDateTime(e.observedAt)}>
            {relativeTime(e.observedAt)}
          </time>
        </div>

        <p className="mt-2.5 text-[12.5px] leading-relaxed text-fg-muted">{formatGitHubMessage(gh.message)}</p>

        {gh.ok && (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-[6px] border border-line bg-ink/40 p-3">
              <GhStat label="Stars" value={gh.stars !== null ? compactNumber(gh.stars) : '—'} />
              <GhStat label="Open issues" value={gh.openIssues !== null ? compactNumber(gh.openIssues) : '—'} />
              <GhStat label="Default branch" value={gh.defaultBranch ?? '—'} mono />
            </div>
            {gh.latestCommit && (
              <div className="mt-2.5 flex items-start gap-2.5 rounded-[6px] border border-line bg-ink/40 p-3">
                <GitCommitHorizontal className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-fg" title={gh.latestCommit.message}>
                    {gh.latestCommit.message}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-fg-subtle">
                    {gh.latestCommit.shortSha} · {gh.latestCommit.author} · {relativeTime(gh.latestCommit.date)}
                  </p>
                </div>
              </div>
            )}
          </>
        )}

        {!compact && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 font-mono text-[10.5px] text-fg-subtle">
            <span>
              checked {formatTime(gh.checkedAt)} · {gh.isPrivate === null ? 'visibility unknown' : gh.isPrivate ? 'private repo' : 'public repo'}
            </span>
            {gh.htmlUrl && (
              <a
                href={gh.htmlUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 rounded-[3px] text-[11px] font-medium text-fg-muted underline decoration-line-strong underline-offset-4 transition-colors hover:text-fg hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Open on GitHub
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </article>
    );
  }

  if (e.kind === 'manual_signoff') {
    const signoff = asManualSignoff(e.summary);
    return (
      <article className={cardClass(compact)}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="ok">{evidenceKindLabel(e.kind)}</Chip>
          {linked && <span className="truncate text-[12px] text-fg-muted">{linked.title}</span>}
          <time className="ml-auto shrink-0 text-[11.5px] text-fg-subtle" dateTime={e.observedAt} title={formatDateTime(e.observedAt)}>
            {relativeTime(e.observedAt)}
          </time>
        </div>
        <p className="mt-2.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg">{signoff.note || 'Manual sign-off recorded.'}</p>
        {(signoff.signedOffByName || signoff.signedOffByRole) && (
          <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2.5 font-mono text-[10.5px] text-fg-subtle">
            {signoff.signedOffByName && (
              <div className="flex gap-1">
                <dt>signed off by</dt>
                <dd className="text-fg-muted">{signoff.signedOffByName}</dd>
              </div>
            )}
            {signoff.signedOffByRole && (
              <div className="flex gap-1">
                <dt>role</dt>
                <dd className="text-fg-muted">{signoff.signedOffByRole}</dd>
              </div>
            )}
          </dl>
        )}
      </article>
    );
  }

  if (e.kind === 'ai_test_plan') {
    const plan = asAiTestPlan(e.summary);
    const shown = compact ? plan.cases.slice(0, 3) : plan.cases;
    return (
      <article className={cardClass(compact)}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="neutral">{evidenceKindLabel(e.kind)}</Chip>
          <Chip tone="neutral">advisory</Chip>
          {linked && <span className="truncate text-[12px] text-fg-muted">{linked.title}</span>}
          <time className="ml-auto shrink-0 text-[11.5px] text-fg-subtle" dateTime={e.observedAt} title={formatDateTime(e.observedAt)}>
            {relativeTime(e.observedAt)}
          </time>
        </div>
        {plan.summary && <p className="mt-2.5 text-[12.5px] leading-relaxed text-fg-muted">{plan.summary}</p>}
        {plan.cases.length > 0 && (
          <div className="mt-2.5">
            <p className="mono-label text-fg-subtle">
              {plan.cases.length} {plan.cases.length === 1 ? 'case' : 'cases'}
              {compact && plan.cases.length > shown.length ? ` · showing ${shown.length}` : ''}
            </p>
            <ol className="mt-1.5 space-y-2">
              {shown.map((c, i) => (
                <li key={i} className="rounded-[6px] border border-line bg-ink/40 px-3 py-2">
                  <p className="text-[12.5px] font-medium text-fg">
                    <span className="mr-1.5 font-mono text-[10.5px] text-fg-subtle">{i + 1}.</span>
                    {c.title}
                  </p>
                  {c.steps.length > 0 && (
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[12px] leading-relaxed text-fg-muted marker:text-fg-subtle">
                      {c.steps.map((step, j) => (
                        <li key={j}>{step}</li>
                      ))}
                    </ol>
                  )}
                  {c.expected && (
                    <p className="mt-1 text-[12px] leading-relaxed text-fg-muted">
                      <span className="text-fg-subtle">Expected:</span> {c.expected}
                    </p>
                  )}
                </li>
              ))}
            </ol>
            {compact && plan.cases.length > shown.length && (
              <p className="mt-1.5 text-[11.5px] text-fg-subtle">+{plan.cases.length - shown.length} more in the Evidence tab.</p>
            )}
          </div>
        )}
        {!compact ? (
          <EvidenceFooter agent="qa-engineer" model={plan.model} provider={plan.provider} requestedByName={plan.requestedByName} runId={e.externalRef} />
        ) : (
          plan.requestedByName && (
            <p className="mt-2 font-mono text-[10.5px] text-fg-subtle">
              requested by <span className="text-fg-muted">{plan.requestedByName}</span>
            </p>
          )
        )}
      </article>
    );
  }

  if (e.kind === 'ai_risk_review') {
    const review = asAiRiskReview(e.summary);
    const severityTone: Record<string, Tone> = { low: 'ok', medium: 'warn', high: 'danger', critical: 'danger' };
    const shown = compact ? review.findings.slice(0, 2) : review.findings;
    return (
      <article className={cardClass(compact)}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={severityTone[review.risk] ?? 'neutral'}>Risk · {review.risk}</Chip>
          <Chip tone="neutral">advisory</Chip>
          {linked && <span className="truncate text-[12px] text-fg-muted">{linked.title}</span>}
          <time className="ml-auto shrink-0 text-[11.5px] text-fg-subtle" dateTime={e.observedAt} title={formatDateTime(e.observedAt)}>
            {relativeTime(e.observedAt)}
          </time>
        </div>
        {review.summary && <p className="mt-2.5 text-[12.5px] leading-relaxed text-fg-muted">{review.summary}</p>}
        {review.findings.length > 0 ? (
          <div className="mt-2.5">
            <p className="mono-label text-fg-subtle">
              {review.findings.length} {review.findings.length === 1 ? 'finding' : 'findings'}
              {compact && review.findings.length > shown.length ? ` · showing ${shown.length}` : ''}
            </p>
            <ul className="mt-1.5 space-y-2">
              {shown.map((f, i) => (
                <li key={i} className="rounded-[6px] border border-line bg-ink/40 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[12.5px] font-medium text-fg">{f.title}</p>
                    <Chip tone={severityTone[f.severity] ?? 'neutral'}>{f.severity}</Chip>
                  </div>
                  {f.detail && <p className="mt-1 text-[12px] leading-relaxed text-fg-muted">{f.detail}</p>}
                  {f.recommendation && (
                    <p className="mt-1 text-[12px] leading-relaxed text-fg-muted">
                      <span className="text-fg-subtle">Recommendation:</span> {f.recommendation}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {compact && review.findings.length > shown.length && (
              <p className="mt-1.5 text-[11.5px] text-fg-subtle">+{review.findings.length - shown.length} more in the Evidence tab.</p>
            )}
          </div>
        ) : (
          <p className="mt-2.5 text-[12px] text-fg-subtle">No findings were raised.</p>
        )}
        {!compact ? (
          <EvidenceFooter agent="security-reviewer" model={review.model} provider={review.provider} requestedByName={review.requestedByName} runId={e.externalRef} />
        ) : (
          review.requestedByName && (
            <p className="mt-2 font-mono text-[10.5px] text-fg-subtle">
              requested by <span className="text-fg-muted">{review.requestedByName}</span>
            </p>
          )
        )}
      </article>
    );
  }

  // Any future kind: show what the summary says without assuming a shape.
  const text = typeof e.summary.summary === 'string' ? e.summary.summary : '';
  return (
    <article className={cardClass(compact)}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip>{evidenceKindLabel(e.kind)}</Chip>
        {linked && <span className="truncate text-[12px] text-fg-muted">{linked.title}</span>}
        <time className="ml-auto shrink-0 text-[11.5px] text-fg-subtle" dateTime={e.observedAt} title={formatDateTime(e.observedAt)}>
          {relativeTime(e.observedAt)}
        </time>
      </div>
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-fg-muted">{text || truncate(JSON.stringify(e.summary), 200)}</p>
    </article>
  );
}

function cardClass(compact: boolean): string {
  return compact
    ? 'rounded-[7px] border border-line bg-ink/30 px-3.5 py-3'
    : 'rounded-[8px] border border-line bg-surface px-4 py-3.5 transition-colors hover:border-line-strong';
}

function EvidenceFooter({
  agent,
  model,
  provider,
  requestedByName,
  runId,
}: {
  agent: string;
  model?: string;
  provider?: string;
  requestedByName?: string;
  runId: string;
}) {
  return (
    <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2.5 font-mono text-[10.5px] text-fg-subtle">
      <div className="flex gap-1">
        <dt>agent</dt>
        <dd className="text-fg-muted">{agent}</dd>
      </div>
      {requestedByName && (
        <div className="flex gap-1">
          <dt>requested by</dt>
          <dd className="text-fg-muted">{requestedByName}</dd>
        </div>
      )}
      {model && (
        <div className="flex gap-1">
          <dt>model</dt>
          <dd className="text-fg-muted">
            {provider ? `${provider} · ` : ''}
            {model}
          </dd>
        </div>
      )}
      <div className="flex gap-1">
        <dt>run</dt>
        <dd className="text-fg-muted">{shortId(runId)}</dd>
      </div>
    </dl>
  );
}

function GhStat({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-fg-subtle">{label}</p>
      <p className={`tabular mt-0.5 truncate text-[13px] font-medium text-fg ${mono ? 'font-mono text-[12px]' : ''}`} title={value}>
        {value}
      </p>
    </div>
  );
}
