import { useEffect, useState, type FormEvent } from 'react';
import { Gavel, Plus } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { DECISION_STATUS_LABEL, DECISION_STATUS_TONE, errorMeta, errorTitle, memberName } from '../../lib/describe.ts';
import { relativeTime } from '../../lib/format.ts';
import type { Decision, Deliverable, Member, Thread } from '../../lib/types.ts';
import { useResource } from '../../state/resource.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States.tsx';
import { useReloadOnRevision } from './useReloadOnRevision.ts';

export interface DecisionsTabProps {
  yardId: string;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  onChanged(): void;
}

export interface DecisionInput {
  title: string;
  rationale: string;
  deliverableId: string | null;
  threadId: string | null;
  supersedesId: string | null;
}

export interface DecisionsViewProps {
  decisions: Decision[];
  threads: Thread[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  onRecord(input: DecisionInput): Promise<boolean>;
}

function lockTitle(canBuild: boolean, yardArchived: boolean): string | undefined {
  if (yardArchived) return 'Restore the yard to make changes';
  if (!canBuild) return 'Requires the builder role or above';
  return undefined;
}

export function DecisionsTab({ yardId, canBuild, yardArchived, members, deliverables, onChanged }: DecisionsTabProps) {
  const toast = useToast();
  const list = useResource(`decisions:${yardId}`, () => api.listDecisions(yardId));
  const threadsRes = useResource(`threads:${yardId}`, () => api.listThreads(yardId));
  const { reload: reloadList, setData: setList } = list;
  useReloadOnRevision(reloadList);
  useReloadOnRevision(threadsRes.reload);

  async function recordDecision(input: DecisionInput): Promise<boolean> {
    try {
      const { decision } = await api.recordDecision(yardId, input);
      setList((prev) => {
        if (!prev) return prev;
        const kept = prev.decisions.map((d) =>
          d.id === decision.supersedesId
            ? { ...d, status: 'superseded' as const, supersededById: decision.id, supersededByTitle: decision.title }
            : d
        );
        return { decisions: [decision, ...kept.filter((d) => d.id !== decision.id)] };
      });
      toast.success(
        'Decision recorded',
        decision.supersedesTitle
          ? `“${decision.title}” supersedes “${decision.supersedesTitle}”.`
          : `“${decision.title}” is now active.`
      );
      onChanged();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  return (
    <DecisionsView
      decisions={list.data?.decisions ?? []}
      threads={threadsRes.data?.threads ?? []}
      loading={list.loading && !list.data}
      error={list.error}
      onRetry={list.reload}
      canBuild={canBuild}
      yardArchived={yardArchived}
      members={members}
      deliverables={deliverables}
      onRecord={recordDecision}
    />
  );
}

export function DecisionsView({
  decisions,
  threads,
  loading,
  error,
  onRetry,
  canBuild,
  yardArchived,
  members,
  deliverables,
  onRecord,
}: DecisionsViewProps) {
  const ids = {
    title: useFieldIds('decision-title'),
    rationale: useFieldIds('decision-rationale'),
    deliverable: useFieldIds('decision-deliverable'),
    thread: useFieldIds('decision-thread'),
    supersedes: useFieldIds('decision-supersedes'),
  };
  const canWrite = canBuild && !yardArchived;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [deliverableId, setDeliverableId] = useState('');
  const [threadId, setThreadId] = useState('');
  const [supersedesId, setSupersedesId] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [rationaleError, setRationaleError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setTitle('');
      setRationale('');
      setDeliverableId('');
      setThreadId('');
      setSupersedesId('');
      setTitleError(null);
      setRationaleError(null);
      setSubmitting(false);
    }
  }, [open]);

  const activeDecisions = decisions.filter((d) => d.status === 'active');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !canWrite) return;
    const cleanTitle = title.trim();
    const cleanRationale = rationale.trim();
    const badTitle = cleanTitle.length < 2;
    const badRationale = cleanRationale.length < 5;
    setTitleError(badTitle ? 'Give the decision a title of at least 2 characters.' : null);
    setRationaleError(badRationale ? 'Explain why, in at least 5 characters.' : null);
    if (badTitle || badRationale) return;
    setSubmitting(true);
    const ok = await onRecord({
      title: cleanTitle,
      rationale: cleanRationale,
      deliverableId: deliverableId || null,
      threadId: threadId || null,
      supersedesId: supersedesId || null,
    });
    if (ok) setOpen(false);
    else setSubmitting(false);
  }

  return (
    <div className="space-y-4">
      <SectionHeading
        className="mb-3"
        action={
          <>
            <span className="tabular mr-1.5 font-mono text-[11px] text-fg-subtle">
              {decisions.length} {decisions.length === 1 ? 'decision' : 'decisions'}
            </span>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus />}
              disabled={!canWrite}
              title={lockTitle(canBuild, yardArchived)}
              onClick={() => setOpen(true)}
            >
              Record decision
            </Button>
          </>
        }
      >
        Decisions
      </SectionHeading>

      {loading && decisions.length === 0 ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-[150px] w-full rounded-[10px]" />
          <Skeleton className="h-[150px] w-full rounded-[10px]" />
        </div>
      ) : error && decisions.length === 0 ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : decisions.length === 0 ? (
        <EmptyState
          icon={<Gavel />}
          title="No decisions yet"
          description="Decisions capture the calls this yard has made — what was chosen and why. Record one so the reasoning outlives the chat, and supersede it when a better call comes along."
        />
      ) : (
        <ul className="space-y-3">
          {decisions.map((d) => (
            <li key={d.id} className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={DECISION_STATUS_TONE[d.status]}>{DECISION_STATUS_LABEL[d.status]}</Chip>
                {d.deliverableTitle && <Chip tone="neutral">{d.deliverableTitle}</Chip>}
                <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(d.createdAt)}</span>
              </div>
              <h3 className="mt-2.5 break-words text-[14px] font-semibold tracking-[-0.01em] text-fg">{d.title}</h3>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-fg-muted">
                {d.rationale}
              </p>
              {(d.supersedesTitle || d.supersededByTitle || d.sourceThreadTitle) && (
                <dl className="mt-3 space-y-1 border-t border-line pt-2.5 text-[12px]">
                  {d.supersedesTitle && (
                    <div className="flex flex-wrap gap-x-1.5">
                      <dt className="text-fg-subtle">Supersedes</dt>
                      <dd className="break-words text-fg-muted">{d.supersedesTitle}</dd>
                    </div>
                  )}
                  {d.supersededByTitle && (
                    <div className="flex flex-wrap gap-x-1.5">
                      <dt className="text-fg-subtle">Superseded by</dt>
                      <dd className="break-words text-fg-muted">{d.supersededByTitle}</dd>
                    </div>
                  )}
                  {d.sourceThreadTitle && (
                    <div className="flex flex-wrap gap-x-1.5">
                      <dt className="text-fg-subtle">From thread</dt>
                      <dd className="break-words text-fg-muted">{d.sourceThreadTitle}</dd>
                    </div>
                  )}
                </dl>
              )}
              <p className="mt-2.5 text-[11.5px] text-fg-subtle">Recorded by {memberName(members, d.createdBy)}</p>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={open}
        onClose={() => !submitting && setOpen(false)}
        size="lg"
        title="Record decision"
        description="A decision is a call this yard made and the reason behind it. Superseding an older decision keeps the old one visible with its history."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="record-decision-form" loading={submitting}>
              {submitting ? 'Recording…' : 'Record decision'}
            </Button>
          </>
        }
      >
        <form id="record-decision-form" onSubmit={onSubmit} noValidate className="space-y-4">
          <Field label="Title" htmlFor={ids.title.id} error={titleError ?? undefined}>
            <Input
              id={ids.title.id}
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError(null);
              }}
              placeholder="Exports use signed URLs instead of a proxy"
              maxLength={200}
              aria-invalid={titleError ? true : undefined}
              disabled={submitting}
            />
          </Field>
          <Field label="Rationale" htmlFor={ids.rationale.id} error={rationaleError ?? undefined}>
            <Textarea
              id={ids.rationale.id}
              rows={4}
              value={rationale}
              onChange={(e) => {
                setRationale(e.target.value);
                if (rationaleError) setRationaleError(null);
              }}
              placeholder="Why this is the right call, and what it trades off."
              maxLength={10000}
              aria-invalid={rationaleError ? true : undefined}
              disabled={submitting}
            />
          </Field>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field label="Deliverable" htmlFor={ids.deliverable.id} optional>
              <Select
                id={ids.deliverable.id}
                value={deliverableId}
                onChange={(e) => setDeliverableId(e.target.value)}
                disabled={submitting}
              >
                <option value="">None</option>
                {deliverables.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Source thread" htmlFor={ids.thread.id} optional>
              <Select
                id={ids.thread.id}
                value={threadId}
                onChange={(e) => setThreadId(e.target.value)}
                disabled={submitting}
              >
                <option value="">None</option>
                {threads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                    {t.status === 'resolved' ? ' (resolved)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Supersedes" htmlFor={ids.supersedes.id} optional>
              <Select
                id={ids.supersedes.id}
                value={supersedesId}
                onChange={(e) => setSupersedesId(e.target.value)}
                disabled={submitting}
              >
                <option value="">None</option>
                {activeDecisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
