import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react';
import { api, toApiError, type UpdateDeliverableInput } from '../../lib/api.ts';
import { STATUS_HINT, STATUS_LABEL, asAiAudit, errorMeta, errorTitle, gateStateFor } from '../../lib/describe.ts';
import { formatDate, formatDateTime, relativeTime } from '../../lib/format.ts';
import {
  DELIVERABLE_STATUSES,
  NEXT_STATUS,
  type Agent,
  type Deliverable,
  type DeliverableStatus,
  type Evidence,
  type Stage,
} from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip, StatusBadge } from '../../components/ui/Badge.tsx';
import { Field, Input, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { InlineNotice } from '../../components/ui/States.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { cn } from '../../components/ui/cn.ts';
import { EvidenceCard } from './EvidenceCard.tsx';

interface DeliverableDetailProps {
  yardId: string;
  deliverable: Deliverable;
  evidence: Evidence[];
  canBuild: boolean;
  agents: Agent[];
  aiAvailable: boolean;
  onLocalChange(updated: Deliverable): void;
  onChanged(): void;
}

export function DeliverableDetail({
  yardId,
  deliverable: d,
  evidence,
  canBuild,
  agents,
  aiAvailable,
  onLocalChange,
  onChanged,
}: DeliverableDetailProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const primaryActionRef = useRef<HTMLButtonElement | null>(null);
  const auditActionRef = useRef<HTMLButtonElement | null>(null);
  const verifyActionRef = useRef<HTMLButtonElement | null>(null);
  const gateHeadingRef = useRef<HTMLParagraphElement | null>(null);
  const verifiedBannerRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<DeliverableStatus | null>(null);

  const next = NEXT_STATUS[d.status];
  const gate = gateStateFor(d, evidence);
  const auditAgent = agents.find((a) => a.enabled && a.defaultMode === 'audit-deliverable');
  const canAudit = canBuild && aiAvailable && Boolean(auditAgent);
  const linked = evidence
    .filter((e) => e.deliverableId === d.id)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const stagesDone = d.stages.filter((s) => s.completed).length;

  useEffect(() => {
    if (pendingFocusRef.current !== d.status || busy !== null) return;
    pendingFocusRef.current = null;
    const target =
      next === null
        ? verifiedBannerRef.current
        : next === 'verified'
          ? gate.satisfied && canBuild
            ? verifyActionRef.current
            : canAudit
              ? auditActionRef.current
              : gateHeadingRef.current
          : canBuild
            ? primaryActionRef.current
            : null;
    target?.focus();
  }, [d.status, busy, next, gate.satisfied, canBuild, canAudit]);

  async function advance(to: DeliverableStatus) {
    if (busy) return;
    setBusy('status');
    try {
      const { deliverable: updated } = await api.changeDeliverableStatus(d.id, to, d.version);
      pendingFocusRef.current = updated.status;
      onLocalChange(updated);
      if (to === 'verified') toast.success('Deliverable verified', 'Evidence is on record and the gate is closed.');
      else toast.success(`Moved to ${STATUS_LABEL[to]}`, STATUS_HINT[to]);
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'evidence_required') {
        toast.error('Evidence required', e.message, errorMeta(e));
      } else if (e.status === 409) {
        toast.error(errorTitle(e), e.message, errorMeta(e));
      } else if (e.code === 'invalid_transition') {
        toast.error('That move is not allowed', e.message, errorMeta(e));
      } else {
        toast.error(errorTitle(e), e.message, errorMeta(e));
      }
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function runAudit() {
    if (!canAudit || busy) return;
    setBusy('audit');
    try {
      const res = await api.startAgentRun(yardId, {
        mode: 'audit-deliverable',
        deliverableId: d.id,
        agentSlug: auditAgent?.slug,
      });
      if (res.run.status === 'failed') {
        toast.error('Audit run failed', res.run.error ?? 'The agent run did not complete.');
      } else if (res.evidence) {
        const audit = asAiAudit(res.evidence.summary);
        if (audit.verdict === 'pass') {
          toast.success('Audit passed', 'Passing evidence is linked — this deliverable can now be verified.');
        } else {
          toast.info('Audit found gaps', 'Review the gaps in the linked evidence, close them, then run another audit.');
        }
      } else {
        toast.success('Audit finished', 'No evidence was attached to the run.');
      }
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      setBusy(null);
    }
  }

  async function toggleStage(stage: Stage) {
    if (!canBuild || busy) return;
    setBusy(stage.id);
    setStageError(null);
    try {
      const { stage: updatedStage } = await api.setStageCompleted(stage.id, !stage.completed);
      const updated: Deliverable = {
        ...d,
        stages: d.stages.map((s) => (s.id === updatedStage.id ? updatedStage : s)),
      };
      onLocalChange(updated);
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      setStageError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <article id="deliverable-detail" className="scroll-mt-20 rounded-[10px] border border-line bg-surface surface-sheen">
      <header className="border-b border-line px-5 pb-5 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mono-label text-fg-subtle">Deliverable {String(d.position + 1).padStart(2, '0')}</p>
            <h2 className="mt-1.5 break-words text-[18px] font-semibold leading-snug tracking-[-0.02em] text-fg">{d.title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <StatusBadge status={d.status} label={STATUS_LABEL[d.status]} />
            <span
              className="hidden rounded-[4px] border border-line px-1.5 py-0.5 font-mono text-[10.5px] leading-4 text-fg-subtle sm:inline"
              title="Current version — edits must name it to avoid overwriting someone else."
            >
              v{d.version}
            </span>
          </div>
        </div>
        <p className="mt-1.5 text-[12.5px] text-fg-muted">{STATUS_HINT[d.status]}</p>

        <div className="mt-5">
          <LifecycleStepper status={d.status} />
        </div>

        {next === null ? (
          <div
            ref={verifiedBannerRef}
            tabIndex={-1}
            className="mt-5 flex items-start gap-2.5 rounded-[8px] border border-ok/25 bg-ok/[0.05] px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden="true" />
            <p className="text-[12.5px] leading-relaxed text-fg">
              <span className="font-medium">Verified.</span>{' '}
              <span className="text-fg-muted">
                {gate.evidence
                  ? `Evidence on record from ${formatDateTime(gate.evidence.observedAt)}. This deliverable is closed.`
                  : 'Evidence is on record. This deliverable is closed.'}
              </span>
            </p>
          </div>
        ) : next === 'verified' ? (
          <div
            className={cn(
              'mt-5 rounded-[8px] border px-4 py-3.5',
              gate.satisfied ? 'border-ok/25 bg-ok/[0.05]' : 'border-line-strong bg-ink/40'
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-[260px]">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className={cn('size-4 shrink-0', gate.satisfied ? 'text-ok' : 'text-fg-muted')} aria-hidden="true" />
                  <p
                    ref={gateHeadingRef}
                    tabIndex={-1}
                    className="rounded-[4px] text-[13px] font-medium text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    Verification gate
                  </p>
                  <Chip tone={gate.satisfied ? 'ok' : 'warn'}>{gate.satisfied ? 'Satisfied' : 'Waiting for evidence'}</Chip>
                </div>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-muted">
                  {gate.satisfied
                    ? `Backed by ${gate.evidence?.kind === 'ai_audit' ? 'a passing AI audit' : 'a manual sign-off'} on record. Verifying closes this deliverable with that evidence attached.`
                    : 'A deliverable can only move to Verified with evidence on record: a passing AI audit linked to this deliverable, or a manual sign-off.'}
                </p>
                {!gate.satisfied && gate.hasFailingAudit && (
                  <p className="mt-1.5 text-[12px] leading-relaxed text-fg-muted">
                    The last audit found gaps. Close them, then run another audit.
                  </p>
                )}
                {!gate.satisfied && !aiAvailable && (
                  <p className="mt-1.5 text-[12px] leading-relaxed text-warn">
                    AI auditing is unavailable because the server has no AI gateway configured (set GEMINI_API_KEY).
                  </p>
                )}
                {!canBuild && (
                  <p className="mt-1.5 text-[12px] text-fg-subtle">Running audits and verifying require the builder role.</p>
                )}
              </div>
              {canBuild && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {!gate.satisfied && (
                    <Button
                      ref={auditActionRef}
                      variant="secondary"
                      icon={<ScanSearch />}
                      loading={busy === 'audit'}
                      disabled={!canAudit || busy !== null}
                      title={!aiAvailable ? 'AI gateway not configured' : !auditAgent ? 'No audit agent available' : undefined}
                      onClick={runAudit}
                    >
                      Run audit
                    </Button>
                  )}
                  <Button
                    ref={verifyActionRef}
                    variant="ok"
                    icon={<ShieldCheck />}
                    loading={busy === 'status'}
                    disabled={!gate.satisfied || busy !== null}
                    title={!gate.satisfied ? 'Needs passing evidence first' : undefined}
                    onClick={() => advance('verified')}
                  >
                    Verify deliverable
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-line bg-ink/40 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-fg-muted">
              <ArrowRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <span className="truncate">
                Next: <span className="font-medium text-fg">{STATUS_LABEL[next]}</span>
                <span className="hidden text-fg-subtle lg:inline"> — {STATUS_HINT[next]}</span>
              </span>
            </div>
            {canBuild ? (
              <Button
                ref={primaryActionRef}
                variant="primary"
                icon={<ArrowRight />}
                loading={busy === 'status'}
                disabled={busy !== null}
                onClick={() => advance(next)}
              >
                {next === 'executing' ? 'Start executing' : 'Move to checks passing'}
              </Button>
            ) : (
              <span className="text-[12px] text-fg-subtle">Requires the builder role</span>
            )}
          </div>
        )}
      </header>

      <div className="space-y-6 px-5 py-5">
        {/* Contract ---------------------------------------------------------- */}
        <section aria-label="Contract">
          <SectionHeading
            className="mb-3"
            action={
              canBuild && !editing ? (
                <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setEditing(true)}>
                  Edit contract
                </Button>
              ) : undefined
            }
          >
            Contract
          </SectionHeading>

          {editing ? (
            <ContractEditor
              deliverable={d}
              onCancel={() => setEditing(false)}
              onSaved={(updated) => {
                setEditing(false);
                onLocalChange(updated);
                toast.success(`Saved as v${updated.version}`, 'The contract was updated and recorded in the logbook.');
                onChanged();
              }}
              onReload={() => {
                setEditing(false);
                onChanged();
              }}
            />
          ) : (
            <dl className="grid gap-3 sm:grid-cols-3">
              <ContractItem label="Domain constraint" value={d.contract.domainConstraint} />
              <ContractItem label="Architectural boundary" value={d.contract.architecturalBoundary} />
              <ContractItem label="Definition of done" value={d.contract.definitionOfDone} />
            </dl>
          )}
        </section>

        {/* Stages ------------------------------------------------------------- */}
        <section aria-label="Stages" className="border-t border-line pt-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="tabular font-mono text-[11px] text-fg-subtle">
                {stagesDone}/{d.stages.length}
              </span>
            }
          >
            Stages
          </SectionHeading>

          {stageError && (
            <InlineNotice tone="danger" className="mb-2.5">
              {stageError}
            </InlineNotice>
          )}

          {d.stages.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">No stages were defined for this deliverable.</p>
          ) : (
            <ul className="space-y-1.5">
              {d.stages.map((s) => {
                const toggling = busy === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={s.completed}
                      disabled={!canBuild || busy !== null}
                      onClick={() => toggleStage(s)}
                      title={canBuild ? (s.completed ? 'Reopen this stage' : 'Mark this stage complete') : 'Requires the builder role'}
                      className={cn(
                        'group flex w-full items-center gap-3 rounded-[6px] border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default',
                        s.completed ? 'border-ok/20 bg-ok/[0.04]' : 'border-line bg-ink/30',
                        canBuild && !busy && (s.completed ? 'hover:border-ok/35' : 'hover:border-line-strong hover:bg-ink/50')
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-colors',
                          s.completed
                            ? 'border-ok-strong bg-ok-strong text-[#03130c]'
                            : 'border-line-strong text-transparent',
                          canBuild && !s.completed && 'group-hover:border-fg-muted'
                        )}
                      >
                        {toggling ? (
                          <Loader2 className="size-3 animate-spin text-fg-muted" />
                        ) : (
                          <Check className="size-3" strokeWidth={3} />
                        )}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 text-[13px] leading-snug',
                          s.completed ? 'text-fg-muted line-through decoration-fg-subtle' : 'text-fg'
                        )}
                      >
                        {s.title}
                      </span>
                      {s.completed && s.completedAt && (
                        <span className="shrink-0 font-mono text-[10.5px] text-fg-subtle" title={formatDateTime(s.completedAt)}>
                          {relativeTime(s.completedAt)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Linked evidence ---------------------------------------------------- */}
        <section aria-label="Linked evidence" className="border-t border-line pt-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="text-[11.5px] text-fg-subtle">
                {linked.length} {linked.length === 1 ? 'record' : 'records'}
              </span>
            }
          >
            Linked evidence
          </SectionHeading>
          {linked.length === 0 ? (
            <p className="text-[12.5px] leading-relaxed text-fg-subtle">
              Nothing is linked to this deliverable yet. The verification gate reads passing audits and manual sign-offs recorded against it.
            </p>
          ) : (
            <ul className="space-y-2">
              {linked.map((e) => (
                <li key={e.id}>
                  <EvidenceCard evidence={e} deliverables={[d]} compact />
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="border-t border-line pt-4 font-mono text-[10.5px] text-fg-subtle">
          Created {formatDate(d.createdAt)} · updated {relativeTime(d.updatedAt)}
          {d.sourceRunId ? ` · drafted by agent run ${d.sourceRunId.slice(0, 8)}` : ''}
        </p>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------

function LifecycleStepper({ status }: { status: DeliverableStatus }) {
  const currentIndex = DELIVERABLE_STATUSES.indexOf(status);
  return (
    <ol className="grid grid-cols-4 gap-y-2" aria-label="Deliverable lifecycle">
      {DELIVERABLE_STATUSES.map((s, i) => {
        const done = i < currentIndex;
        const current = i === currentIndex;
        const isLast = i === DELIVERABLE_STATUSES.length - 1;
        const nodeCls = done
          ? 'border-ok-strong bg-ok-strong text-[#03130c]'
          : current
            ? s === 'executing'
              ? 'border-warn bg-warn/15 text-warn'
              : s === 'checks_passing'
                ? 'border-ok bg-ok/15 text-ok'
                : 'border-fg/50 bg-white/[0.06] text-fg'
            : 'border-line-strong bg-transparent text-fg-subtle';
        return (
          <li key={s} aria-current={current ? 'step' : undefined} className="min-w-0">
            <div className="flex items-center">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-[22px] shrink-0 items-center justify-center rounded-full border font-mono text-[10px] transition-colors',
                  nodeCls
                )}
              >
                {done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
              </span>
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={cn('ml-1.5 h-px flex-1 sm:ml-2', i < currentIndex ? 'bg-ok-strong/60' : 'bg-line-strong')}
                />
              )}
            </div>
            <p
              className={cn(
                'mt-1.5 pr-1 text-[11.5px] leading-tight',
                current ? 'font-medium text-fg' : done ? 'text-fg-muted' : 'text-fg-subtle'
              )}
            >
              {STATUS_LABEL[s]}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function ContractItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[7px] border border-line bg-ink/35 px-3.5 py-3">
      <dt className="mono-label text-fg-subtle">{label}</dt>
      <dd className={cn('mt-1.5 break-words text-[12.5px] leading-relaxed', value ? 'text-fg' : 'text-fg-subtle')}>
        {value || 'Not specified.'}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface ContractEditorProps {
  deliverable: Deliverable;
  onCancel(): void;
  onSaved(updated: Deliverable): void;
  onReload(): void;
}

function ContractEditor({ deliverable, onCancel, onSaved, onReload }: ContractEditorProps) {
  const ids = useFieldIds('contract');
  const [title, setTitle] = useState(deliverable.title);
  const [domainConstraint, setDomainConstraint] = useState(deliverable.contract.domainConstraint);
  const [architecturalBoundary, setArchitecturalBoundary] = useState(deliverable.contract.architecturalBoundary);
  const [definitionOfDone, setDefinitionOfDone] = useState(deliverable.contract.definitionOfDone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setError('Title must be at least 2 characters.');
      return;
    }
    const patch: UpdateDeliverableInput = {};
    if (cleanTitle !== deliverable.title) patch.title = cleanTitle;
    const nextContract = {
      domainConstraint: domainConstraint.trim(),
      architecturalBoundary: architecturalBoundary.trim(),
      definitionOfDone: definitionOfDone.trim(),
    };
    const c = deliverable.contract;
    if (
      nextContract.domainConstraint !== c.domainConstraint ||
      nextContract.architecturalBoundary !== c.architecturalBoundary ||
      nextContract.definitionOfDone !== c.definitionOfDone
    ) {
      patch.contract = nextContract;
    }
    if (patch.title === undefined && patch.contract === undefined) {
      onCancel();
      return;
    }

    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const { deliverable: updated } = await api.updateDeliverable(deliverable.id, deliverable.version, patch);
      onSaved(updated);
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.status === 409) {
        setConflict(true);
        setError(e2.message);
      } else if (e2.code === 'validation_failed') {
        setError(e2.message);
      } else {
        setError(errorTitle(e2) + ': ' + e2.message);
      }
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3.5">
      {conflict && (
        <InlineNotice
          tone="danger"
          icon={<RefreshCw />}
        >
          <p className="font-medium text-fg">Someone saved a newer version while you were editing.</p>
          <p className="mt-0.5">{error}</p>
          <button
            type="button"
            onClick={onReload}
            className="mt-1.5 inline-flex items-center gap-1.5 rounded-[4px] text-[12.5px] font-medium text-fg underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Load the latest version
            <RefreshCw className="size-3" aria-hidden="true" />
          </button>
        </InlineNotice>
      )}
      {error && !conflict && <InlineNotice tone="danger">{error}</InlineNotice>}

      <Field label="Title" htmlFor={ids.id}>
        <Input
          id={ids.id}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          disabled={saving}
        />
      </Field>
      <div className="grid gap-3.5 sm:grid-cols-3">
        <Field label="Domain constraint" htmlFor={`${ids.id}-domain`}>
          <Textarea
            id={`${ids.id}-domain`}
            rows={3}
            value={domainConstraint}
            onChange={(e) => setDomainConstraint(e.target.value)}
            maxLength={2000}
            disabled={saving}
          />
        </Field>
        <Field label="Architectural boundary" htmlFor={`${ids.id}-arch`}>
          <Textarea
            id={`${ids.id}-arch`}
            rows={3}
            value={architecturalBoundary}
            onChange={(e) => setArchitecturalBoundary(e.target.value)}
            maxLength={2000}
            disabled={saving}
          />
        </Field>
        <Field label="Definition of done" htmlFor={`${ids.id}-dod`}>
          <Textarea
            id={`${ids.id}-dod`}
            rows={3}
            value={definitionOfDone}
            onChange={(e) => setDefinitionOfDone(e.target.value)}
            maxLength={2000}
            disabled={saving}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" icon={<Check />} loading={saving}>
          {saving ? 'Saving…' : `Save as v${deliverable.version + 1}`}
        </Button>
      </div>
    </form>
  );
}
