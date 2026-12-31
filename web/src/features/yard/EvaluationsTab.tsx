import { Gauge, ShieldCheck } from 'lucide-react';
import type { ApiError } from '../../lib/api.ts';
import {
  EVALUATION_OUTCOME_LABEL,
  MODE_LABEL,
  REVIEW_OUTCOME_LABEL,
  describeEvaluationVerdict,
  describeRunAgent,
  runErrorLabel,
  type Tone,
} from '../../lib/describe.ts';
import type {
  Agent,
  AgentEvaluation,
  AgentEvaluationSummary,
  EvaluationOutcome,
  ProvidersResponse,
} from '../../lib/types.ts';
import { Chip } from '../../components/ui/Badge.tsx';
import { ErrorState, Skeleton } from '../../components/ui/States.tsx';

interface EvaluationsTabProps {
  evaluations: AgentEvaluation[];
  summary: AgentEvaluationSummary[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  providers: ProvidersResponse | null;
  providersLoading: boolean;
  providersError: ApiError | null;
  onRetryProviders(): void;
  agents: Agent[];
}

function outcomeTone(outcome: EvaluationOutcome): Tone {
  return outcome === 'succeeded' ? 'ok' : outcome === 'failed' ? 'danger' : 'neutral';
}

function reviewTone(outcome: string): Tone {
  return outcome === 'applied' ? 'ok' : outcome === 'rejected' ? 'danger' : 'warn';
}

function tokensLine(e: AgentEvaluation): string | null {
  if (e.tokensIn === null && e.tokensOut === null) return null;
  return `${e.tokensIn ?? 0} in · ${e.tokensOut ?? 0} out`;
}

/**
 * "Evaluations" (M3.5, OD-46 / OD-45): every finished agent run with the
 * platform's evaluation of it — outcome, audit verdict and gaps, regressions
 * (pass → needs-work against the previous audit of the same deliverable),
 * review outcome of approval-linked runs — plus the approved-provider catalog
 * and the routing rule each task class follows.
 */
export function EvaluationsTab({
  evaluations,
  summary,
  loading,
  error,
  onRetry,
  providers,
  providersLoading,
  providersError,
  onRetryProviders,
  agents,
}: EvaluationsTabProps) {
  const agentName = (slug: string) => agents.find((a) => a.slug === slug)?.name ?? null;

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading evaluations">
        <Skeleton className="h-[86px] w-full rounded-[10px]" />
        <Skeleton className="h-[86px] w-full rounded-[10px]" />
        <Skeleton className="h-[140px] w-full rounded-[10px]" />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={onRetry} />;

  return (
    <div className="space-y-6" aria-label="Evaluations">
      <section aria-label="Run evaluations" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="flex items-center gap-2 text-[13px] font-semibold text-fg">
            <Gauge className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
            Evaluations
          </h2>
          <p className="text-[11.5px] text-fg-subtle">
            {evaluations.length} recorded · evaluator rules-v1 · one row per finished run, isolated per organization and
            Yard
          </p>
        </div>

        {summary.length > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2" aria-label="Evaluation summary by agent">
            {summary.map((s) => (
              <li
                key={`${s.agentSlug}:${s.agentVersion ?? ''}:${s.mode}`}
                className="rounded-[10px] border border-line bg-surface px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-fg">{agentName(s.agentSlug) ?? s.agentSlug}</span>
                  <span className="font-mono text-[11px] text-fg-subtle">{describeRunAgent(s)}</span>
                  <Chip tone="neutral">{MODE_LABEL[s.mode] ?? s.mode}</Chip>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Chip tone="neutral">{s.evaluations} evaluations</Chip>
                  <Chip tone="ok">{s.succeeded} succeeded</Chip>
                  {s.failed > 0 && <Chip tone="danger">{s.failed} failed</Chip>}
                  {s.pass > 0 && <Chip tone="ok">{s.pass} pass</Chip>}
                  {s.needsWork > 0 && <Chip tone="warn">{s.needsWork} needs-work</Chip>}
                  {s.regressions > 0 && <Chip tone="danger">{s.regressions} regression</Chip>}
                </div>
                <p className="mt-1.5 text-[11px] text-fg-subtle">Last {new Date(s.lastAt).toLocaleString()}</p>
              </li>
            ))}
          </ul>
        )}

        {evaluations.length === 0 ? (
          <p className="rounded-[10px] border border-line bg-surface px-4 py-5 text-[12.5px] text-fg-muted">
            No evaluations yet. Every finished agent run — succeeded, failed or cancelled — gets one evaluation row
            here.
          </p>
        ) : (
          <ul className="space-y-2">
            {evaluations.map((e) => {
              const verdictLine = describeEvaluationVerdict(e);
              const errorLabel = runErrorLabel(e.errorCode);
              const tokens = tokensLine(e);
              return (
                <li key={e.id} className="rounded-[10px] border border-line bg-surface px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium text-fg">{agentName(e.agentSlug) ?? e.agentSlug}</span>
                    <span className="font-mono text-[11px] text-fg-subtle">{describeRunAgent(e)}</span>
                    <Chip tone="neutral">{MODE_LABEL[e.mode] ?? e.mode}</Chip>
                    <Chip tone="neutral">
                      {e.provider}/{e.model}
                    </Chip>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Chip tone={outcomeTone(e.outcome)}>{EVALUATION_OUTCOME_LABEL[e.outcome] ?? e.outcome}</Chip>
                    {e.verdict && <Chip tone={e.verdict === 'pass' ? 'ok' : 'warn'}>{e.verdict}</Chip>}
                    {e.regression && (
                      <Chip tone="danger">
                        regression · {e.previousVerdict ?? 'pass'} → {e.verdict ?? 'needs-work'}
                      </Chip>
                    )}
                    {e.approvalId && e.reviewOutcome && (
                      <Chip tone={reviewTone(e.reviewOutcome)}>
                        {REVIEW_OUTCOME_LABEL[e.reviewOutcome] ?? e.reviewOutcome}
                      </Chip>
                    )}
                    {tokens && <Chip tone="neutral">tokens {tokens}</Chip>}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-fg-subtle">
                    {e.regression && e.regressionReason && <span className="text-danger">{e.regressionReason} · </span>}
                    {verdictLine && verdictLine !== e.verdict ? `${verdictLine} · ` : ''}
                    {errorLabel ? `${errorLabel}${e.errorCode && e.errorCode !== errorLabel ? ` (${e.errorCode})` : ''} · ` : ''}
                    evaluator {e.evaluator} · {new Date(e.createdAt).toLocaleString()}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Approved providers and routing" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="flex items-center gap-2 text-[13px] font-semibold text-fg">
            <ShieldCheck className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
            Approved providers &amp; routing
          </h2>
          <p className="text-[11.5px] text-fg-subtle">
            Each task class uses the first approved, configured provider in its order.
            {providers?.active ? ` Active provider: ${providers.active}.` : ' No provider is configured.'}
          </p>
        </div>

        {providersLoading ? (
          <div className="space-y-2" aria-label="Loading providers">
            <Skeleton className="h-[70px] w-full rounded-[10px]" />
            <Skeleton className="h-[70px] w-full rounded-[10px]" />
          </div>
        ) : providersError ? (
          <ErrorState error={providersError} onRetry={onRetryProviders} />
        ) : providers ? (
          <div className="space-y-3">
            <ul className="space-y-2" aria-label="Provider catalog">
              {providers.providers.map((p) => (
                <li key={p.slug} className="rounded-[10px] border border-line bg-surface px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium text-fg">{p.label}</span>
                    <span className="font-mono text-[11px] text-fg-subtle">{p.slug}</span>
                    <Chip tone={p.kind === 'stub' ? 'warn' : 'neutral'}>{p.kind}</Chip>
                    <Chip tone={p.approved ? 'ok' : 'danger'}>{p.approved ? 'approved' : 'not approved'}</Chip>
                    <Chip tone={p.configured ? 'ok' : 'neutral'}>{p.configured ? 'configured' : 'not configured'}</Chip>
                    <Chip tone={p.available ? 'ok' : 'neutral'}>{p.available ? 'available' : 'unavailable'}</Chip>
                    {p.model && <Chip tone="neutral">{p.model}</Chip>}
                  </div>
                  <p className="mt-1.5 text-[11px] text-fg-subtle">Requires {p.requires}</p>
                </li>
              ))}
            </ul>

            <ul className="space-y-2" aria-label="Routing rules">
              {providers.routing.map((r) => {
                const selected = r.providers.find((slug) => providers.providers.some((p) => p.slug === slug && p.available));
                return (
                  <li key={r.mode} className="rounded-[10px] border border-line bg-surface px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-fg">{r.label}</span>
                      <span className="font-mono text-[11px] text-fg-subtle">{r.mode}</span>
                      <Chip tone={selected ? 'ok' : 'warn'}>
                        {selected ? `routes to ${selected}` : 'no configured provider'}
                      </Chip>
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-fg-subtle">
                      Order:
                      {r.providers.map((slug, i) => (
                        <span key={slug} className="inline-flex items-center gap-1.5">
                          {i > 0 && <span aria-hidden="true">→</span>}
                          <Chip tone={slug === selected ? 'ok' : 'neutral'}>{slug}</Chip>
                        </span>
                      ))}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="rounded-[10px] border border-line bg-surface px-4 py-5 text-[12.5px] text-fg-muted">
            Provider routing is unavailable.
          </p>
        )}
      </section>
    </div>
  );
}
