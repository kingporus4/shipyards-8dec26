import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  ArrowRight,
  Check,
  Circle,
  ClipboardList,
  FileOutput,
  Lock,
  Plus,
} from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import {
  DECISION_STATUS_LABEL,
  DOCUMENT_KIND_LABEL,
  REVIEW_STATE_LABEL,
  REVIEW_STATE_TONE,
  STATUS_LABEL,
  YARD_STATUS_LABEL,
  errorMeta,
  errorTitle,
  evidenceKindLabel,
  momentumTone,
} from '../../lib/describe.ts';
import { formatDate, formatDateTime, relativeTime, shortId, truncate } from '../../lib/format.ts';
import type {
  Handover,
  HandoverDeliverable,
  HandoverEvidenceLink,
  HandoverSnapshot,
  HandoverSummary,
  Momentum,
} from '../../lib/types.ts';
import { useResource } from '../../state/resource.ts';
import { useRouter } from '../../state/router.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip, ReadinessChip, StatusBadge } from '../../components/ui/Badge.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { ProgressBar } from '../../components/ui/ProgressBar.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { useReloadOnRevision } from './useReloadOnRevision.ts';

/** Mirrors the platform's `HANDOVER_NOTE_MAX` (`OD-39`). */
const NOTE_MAX = 4000;

export interface HandoverTabProps {
  yardId: string;
  canBuild: boolean;
  yardArchived: boolean;
  onChanged(): void;
}

export interface HandoverViewProps {
  yardId: string;
  canBuild: boolean;
  yardArchived: boolean;
  handovers: HandoverSummary[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  selectedId: string | null;
  detail: Handover | null;
  detailLoading: boolean;
  detailError: ApiError | null;
  onRetryDetail(): void;
  onSelect(id: string): void;
  onBack(): void;
  onGenerate(note: string): Promise<boolean>;
  onOpenTab(tab: 'evidence' | 'logbook'): void;
}

function lockTitle(canBuild: boolean, yardArchived: boolean): string | undefined {
  if (yardArchived) return 'Restore the yard to make changes';
  if (!canBuild) return 'Requires the builder role or above';
  return undefined;
}

export function HandoverTab({ yardId, canBuild, yardArchived, onChanged }: HandoverTabProps) {
  const toast = useToast();
  const { navigate } = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useResource(`handovers:${yardId}`, () => api.listHandovers(yardId));
  const detail = useResource(selectedId ? `handover:${selectedId}` : null, () => api.handoverDetail(selectedId as string));
  const { reload: reloadList, setData: setList } = list;
  useReloadOnRevision(reloadList);

  async function generate(note: string): Promise<boolean> {
    try {
      const { handover } = await api.createHandover(yardId, note ? { note } : {});
      const summary: HandoverSummary = {
        id: handover.id,
        yardId: handover.yardId,
        note: handover.note,
        generatedBy: handover.generatedBy,
        generatedByName: handover.generatedByName,
        createdAt: handover.createdAt,
        counts: handover.counts,
        logbook: handover.logbook,
      };
      setList((prev) =>
        prev ? { handovers: [summary, ...prev.handovers.filter((h) => h.id !== summary.id)] } : prev
      );
      setSelectedId(handover.id);
      toast.success(
        'Handover generated',
        `Snapshot frozen — ${handover.counts.deliverables} ${
          handover.counts.deliverables === 1 ? 'deliverable' : 'deliverables'
        } and ${handover.counts.evidence} evidence ${handover.counts.evidence === 1 ? 'link' : 'links'}.`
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
    <HandoverView
      yardId={yardId}
      canBuild={canBuild}
      yardArchived={yardArchived}
      handovers={list.data?.handovers ?? []}
      loading={list.loading && !list.data}
      error={list.error}
      onRetry={list.reload}
      selectedId={selectedId}
      detail={detail.data?.handover ?? null}
      detailLoading={detail.loading && !detail.data}
      detailError={detail.error}
      onRetryDetail={detail.reload}
      onSelect={setSelectedId}
      onBack={() => setSelectedId(null)}
      onGenerate={generate}
      onOpenTab={(tab) => navigate(`/app/yards/${yardId}${tab === 'logbook' ? '?tab=logbook' : '?tab=evidence'}`)}
    />
  );
}

export function HandoverView({
  canBuild,
  yardArchived,
  handovers,
  loading,
  error,
  onRetry,
  selectedId,
  detail,
  detailLoading,
  detailError,
  onRetryDetail,
  onSelect,
  onBack,
  onGenerate,
  onOpenTab,
}: HandoverViewProps) {
  const [generateOpen, setGenerateOpen] = useState(false);
  const canWrite = canBuild && !yardArchived;
  const lockReason = lockTitle(canBuild, yardArchived);

  let body: ReactNode;
  if (selectedId) {
    if (detailError && !detail) {
      body = <ErrorState error={detailError} onRetry={onRetryDetail} />;
    } else if (detailLoading || !detail) {
      body = (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-[190px] w-full rounded-[10px]" />
          <Skeleton className="h-[150px] w-full rounded-[10px]" />
        </div>
      );
    } else {
      body = (
        <HandoverDetailView
          key={detail.id}
          detail={detail}
          canWrite={canWrite}
          lockReason={lockReason}
          onBack={onBack}
          onOpenGenerate={() => setGenerateOpen(true)}
          onOpenTab={onOpenTab}
        />
      );
    }
  } else {
    body = (
      <HandoverListView
        handovers={handovers}
        loading={loading}
        error={error}
        onRetry={onRetry}
        canWrite={canWrite}
        lockReason={lockReason}
        onSelect={onSelect}
        onOpenGenerate={() => setGenerateOpen(true)}
      />
    );
  }

  return (
    <>
      {body}
      <GenerateHandoverDialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onGenerate={async (note) => {
          const ok = await onGenerate(note);
          if (ok) setGenerateOpen(false);
          return ok;
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

interface HandoverListViewProps {
  handovers: HandoverSummary[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canWrite: boolean;
  lockReason: string | undefined;
  onSelect(id: string): void;
  onOpenGenerate(): void;
}

function HandoverListView({
  handovers,
  loading,
  error,
  onRetry,
  canWrite,
  lockReason,
  onSelect,
  onOpenGenerate,
}: HandoverListViewProps) {
  return (
    <div className="space-y-4">
      <SectionHeading
        className="mb-3"
        action={
          <>
            <span className="tabular mr-1.5 font-mono text-[11px] text-fg-subtle">
              {handovers.length} {handovers.length === 1 ? 'handover' : 'handovers'}
            </span>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus />}
              disabled={!canWrite}
              title={lockReason}
              onClick={onOpenGenerate}
            >
              Generate handover
            </Button>
          </>
        }
      >
        Handover
      </SectionHeading>

      <p className="max-w-2xl text-[12.5px] leading-relaxed text-fg-muted">
        A handover freezes the Yard’s record into one immutable snapshot for the next owner — deliverables with owners and
        evidence links, decisions that stand, open threads and reviews, documents, momentum, and the logbook position it was
        taken at. Later changes never rewrite it; generate a new handover when the Yard has moved on.
      </p>

      {loading && handovers.length === 0 ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-[104px] w-full rounded-[10px]" />
          <Skeleton className="h-[104px] w-full rounded-[10px]" />
        </div>
      ) : error && handovers.length === 0 ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : handovers.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="No handover yet"
          description="Generate a handover to freeze the Yard’s record into one snapshot the next owner can read: deliverables with owners and evidence links, standing decisions, open threads, reviews, documents, and the logbook position."
        />
      ) : (
        <ul className="space-y-3">
          {handovers.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => onSelect(h.id)}
                className="w-full rounded-[10px] border border-line bg-surface p-4 text-left surface-sheen transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="neutral" icon={<ClipboardList />}>
                    Snapshot
                  </Chip>
                  <Chip tone="ok">
                    {h.counts.deliverables} {h.counts.deliverables === 1 ? 'deliverable' : 'deliverables'}
                  </Chip>
                  <Chip tone="neutral">
                    {h.counts.evidence} {h.counts.evidence === 1 ? 'evidence link' : 'evidence links'}
                  </Chip>
                  <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(h.createdAt)}</span>
                </div>
                <p className="mt-2.5 break-words text-[14px] font-semibold tracking-[-0.01em] text-fg">
                  {h.note ? truncate(h.note, 160) : 'Snapshot without a note'}
                </p>
                <p className="mt-1 text-[11.5px] text-fg-subtle">
                  Generated by {h.generatedByName} · {formatDateTime(h.createdAt)} · Record up to Logbook event #
                  {h.logbook.latestEventId ?? '—'} ({h.logbook.eventCount} {h.logbook.eventCount === 1 ? 'event' : 'events'})
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Generate dialog
// ---------------------------------------------------------------------------

function GenerateHandoverDialog({
  open,
  onClose,
  onGenerate,
}: {
  open: boolean;
  onClose(): void;
  onGenerate(note: string): Promise<boolean>;
}) {
  const noteField = useFieldIds('handover-note');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setNote('');
      setNoteError(null);
      setSubmitting(false);
    }
  }, [open]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const clean = note.trim();
    if (clean.length > NOTE_MAX) {
      setNoteError(`Keep the note to ${NOTE_MAX} characters or fewer.`);
      return;
    }
    setNoteError(null);
    setSubmitting(true);
    const ok = await onGenerate(clean);
    if (!ok) setSubmitting(false);
  }

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose()}
      size="lg"
      title="Generate handover"
      description="Freezes the Yard’s current record into an immutable snapshot. Nothing in it changes later — generate a new handover when the Yard moves on."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="generate-handover-form" loading={submitting}>
            {submitting ? 'Generating…' : 'Generate handover'}
          </Button>
        </>
      }
    >
      <form id="generate-handover-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field
          label="Note for the next owner"
          htmlFor={noteField.id}
          optional
          hint={`${note.length}/${NOTE_MAX}`}
          error={noteError ?? undefined}
        >
          <Textarea
            id={noteField.id}
            autoFocus
            rows={6}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (noteError) setNoteError(null);
            }}
            placeholder="What the record cannot say — context, risks, what to check first…"
            maxLength={NOTE_MAX}
            aria-invalid={noteError ? true : undefined}
            disabled={submitting}
          />
        </Field>
        <p className="text-[12px] leading-relaxed text-fg-subtle">
          The structured snapshot is built from the Yard’s record: active deliverables with owners, stages, progress, review
          state, blockers and evidence; every evidence link; decisions that stand; open threads; reviews awaiting a decision;
          documents; momentum; and the logbook position. Hand-written handover documents stay in Documents and are listed in
          the snapshot too.
        </p>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

function HandoverDetailView({
  detail,
  canWrite,
  lockReason,
  onBack,
  onOpenGenerate,
  onOpenTab,
}: {
  detail: Handover;
  canWrite: boolean;
  lockReason: string | undefined;
  onBack(): void;
  onOpenGenerate(): void;
  onOpenTab(tab: 'evidence' | 'logbook'): void;
}) {
  const { snapshot, counts, logbook } = detail;
  const truncated = snapshot.truncated;
  const activeCuts = truncatedNote(truncated, counts);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack}>
          All handovers
        </Button>
        <Button variant="secondary" size="sm" icon={<FileOutput />} disabled={!canWrite} title={lockReason} onClick={onOpenGenerate}>
          New handover
        </Button>
      </div>

      <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="ok" icon={<Lock />}>
            Immutable snapshot
          </Chip>
          <Chip tone="neutral">{YARD_STATUS_LABEL[snapshot.yard.status]}</Chip>
          <span className="ml-auto font-mono text-[11px] text-fg-subtle">{formatDateTime(detail.createdAt)}</span>
        </div>
        <h3 className="mt-3 break-words text-[17px] font-semibold tracking-[-0.015em] text-fg">
          Handover — {snapshot.yard.name}
        </h3>
        <p className="mt-1 text-[12px] text-fg-muted">
          Generated {relativeTime(detail.createdAt)} by{' '}
          <span className="font-medium text-fg">{detail.generatedByName}</span> · record up to Logbook event #
          {logbook.latestEventId ?? '—'} ({logbook.eventCount} {logbook.eventCount === 1 ? 'event' : 'events'})
          {logbook.latestEventAt ? ` · latest ${formatDateTime(logbook.latestEventAt)}` : ''}
        </p>
        <p className="mt-1 text-[11.5px] text-fg-subtle">
          /{snapshot.yard.slug} · Yard opened {formatDate(snapshot.yard.createdAt)}
          {snapshot.yard.archivedAt ? ` · archived ${formatDate(snapshot.yard.archivedAt)}` : ''}
        </p>
        {detail.note && (
          <div className="mt-4 rounded-[8px] border border-line-strong bg-ink/50 p-3.5" aria-label="Note for the next owner">
            <p className="mono-label text-fg-subtle">Note from {detail.generatedByName}</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-fg">{detail.note}</p>
          </div>
        )}
        {snapshot.yard.productBrief && (
          <p className="mt-3 text-[12.5px] leading-relaxed text-fg-muted">{snapshot.yard.productBrief}</p>
        )}
      </article>

      <AtAGlance momentum={snapshot.momentum} counts={counts} />

      {activeCuts.length > 0 && (
        <InlineNotice tone="warn" icon={<AlertTriangle />}>
          Some lists were capped when this snapshot was taken — the counts above are the true totals. Capped:{' '}
          {activeCuts.join('; ')}.
        </InlineNotice>
      )}

      <section aria-label="Deliverables" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading
          className="mb-3"
          action={
            <span className="tabular font-mono text-[11px] text-fg-subtle">
              {snapshot.deliverables.length}
              {truncated.deliverables ? ` of ${counts.deliverables}` : ''}{' '}
              {counts.deliverables === 1 ? 'deliverable' : 'deliverables'}
            </span>
          }
        >
          Deliverables
        </SectionHeading>
        {snapshot.deliverables.length === 0 ? (
          <p className="text-[12.5px] text-fg-subtle">No active deliverables at handover.</p>
        ) : (
          <ol className="space-y-3">
            {snapshot.deliverables.map((d) => (
              <HandoverDeliverableCard key={d.id} deliverable={d} onOpenTab={onOpenTab} />
            ))}
          </ol>
        )}
        {counts.archivedDeliverables > 0 && (
          <p className="mt-3 text-[11.5px] text-fg-subtle">
            {counts.archivedDeliverables} archived {counts.archivedDeliverables === 1 ? 'deliverable is' : 'deliverables are'}{' '}
            counted but not listed.
          </p>
        )}
      </section>

      <section aria-label="Evidence links" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading
          className="mb-1"
          action={
            <span className="tabular font-mono text-[11px] text-fg-subtle">
              {snapshot.evidence.length}
              {truncated.evidence ? ` of ${counts.evidence}` : ''} {counts.evidence === 1 ? 'link' : 'links'}
            </span>
          }
        >
          Evidence links
        </SectionHeading>
        <p className="mb-3 text-[12px] text-fg-subtle">
          Every evidence row on the Yard at handover, newest first. Repository checks open on GitHub; sign-offs and audits
          live on the Yard’s Evidence tab.
        </p>
        {snapshot.evidence.length === 0 ? (
          <p className="text-[12.5px] text-fg-subtle">No evidence on record at handover.</p>
        ) : (
          <ul className="space-y-1.5">
            {snapshot.evidence.map((link) => (
              <li
                key={link.evidenceId}
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-[6px] border border-line bg-ink/30 px-3 py-2"
              >
                <EvidenceLinkRow link={link} deliverableTitle={deliverableTitleFor(snapshot, link.deliverableId)} onOpenTab={onOpenTab} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Decisions that stand" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="tabular font-mono text-[11px] text-fg-subtle">
                {snapshot.decisions.length}
                {truncated.decisions ? ` of ${counts.activeDecisions}` : ''}
              </span>
            }
          >
            Decisions that stand
          </SectionHeading>
          {snapshot.decisions.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">No active decisions at handover.</p>
          ) : (
            <ul className="space-y-3">
              {snapshot.decisions.map((d) => (
                <li key={d.id} className="rounded-[8px] border border-line bg-ink/30 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone="ok">{DECISION_STATUS_LABEL.active}</Chip>
                    {d.deliverableTitle && <span className="truncate text-[12px] text-fg-muted">{d.deliverableTitle}</span>}
                    <span className="ml-auto text-[11.5px] text-fg-subtle">
                      {d.createdBy?.name ?? 'A member'} · {relativeTime(d.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 break-words text-[13px] font-semibold text-fg">{d.title}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-fg-muted">{d.rationale}</p>
                  {d.sourceThreadTitle && (
                    <p className="mt-1.5 text-[11.5px] text-fg-subtle">From thread “{d.sourceThreadTitle}”</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Open threads" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="tabular font-mono text-[11px] text-fg-subtle">
                {snapshot.threads.length}
                {truncated.threads ? ` of ${counts.openThreads}` : ''}
              </span>
            }
          >
            Open threads
          </SectionHeading>
          {snapshot.threads.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">No open threads at handover.</p>
          ) : (
            <ul className="space-y-3">
              {snapshot.threads.map((t) => (
                <li key={t.id} className="rounded-[8px] border border-line bg-ink/30 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone="warn">Open</Chip>
                    {t.deliverableTitle && <span className="truncate text-[12px] text-fg-muted">{t.deliverableTitle}</span>}
                    <span className="ml-auto text-[11.5px] text-fg-subtle">
                      {t.commentCount} {t.commentCount === 1 ? 'reply' : 'replies'}
                    </span>
                  </div>
                  <p className="mt-2 break-words text-[13px] font-semibold text-fg">{t.title}</p>
                  <p className="mt-1 text-[11.5px] text-fg-subtle">
                    {t.createdBy?.name ?? 'A member'} · {relativeTime(t.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Reviews awaiting a decision" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="tabular font-mono text-[11px] text-fg-subtle">
                {snapshot.reviews.length}
                {truncated.reviews ? ` of ${counts.requestedReviews}` : ''}
              </span>
            }
          >
            Reviews awaiting a decision
          </SectionHeading>
          {snapshot.reviews.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">No reviews awaiting a decision at handover.</p>
          ) : (
            <ul className="space-y-3">
              {snapshot.reviews.map((r) => (
                <li key={r.id} className="rounded-[8px] border border-line bg-ink/30 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone="warn">Requested</Chip>
                    {r.deliverableTitle && <span className="truncate text-[12px] text-fg-muted">{r.deliverableTitle}</span>}
                    <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(r.createdAt)}</span>
                  </div>
                  <p className="mt-2 break-words text-[13px] font-semibold text-fg">{r.title}</p>
                  {r.summary && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-fg-muted">{r.summary}</p>
                  )}
                  <p className="mt-1.5 text-[11.5px] text-fg-subtle">Requested by {r.requestedBy?.name ?? 'A member'}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Documents" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="tabular font-mono text-[11px] text-fg-subtle">
                {snapshot.documents.length}
                {truncated.documents ? ` of ${counts.documents}` : ''}
              </span>
            }
          >
            Documents
          </SectionHeading>
          {snapshot.documents.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">No documents at handover.</p>
          ) : (
            <ul className="space-y-1.5">
              {snapshot.documents.map((doc) => (
                <li
                  key={doc.id}
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[6px] border border-line bg-ink/30 px-3 py-2"
                >
                  <Chip tone={doc.kind === 'handover' ? 'ok' : 'neutral'}>{DOCUMENT_KIND_LABEL[doc.kind]}</Chip>
                  <span className="min-w-0 flex-1 basis-40 truncate text-[12.5px] font-medium text-fg">{doc.title}</span>
                  <Chip tone="neutral">v{doc.version}</Chip>
                  <span className="text-[11.5px] text-fg-subtle">
                    {doc.updatedBy?.name ?? 'A member'} · {relativeTime(doc.updatedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[11.5px] text-fg-subtle">
            Hand-written handover notes live in Documents and are listed here — the snapshot replaces nothing.
          </p>
        </section>
      </div>

      <section aria-label="Record at handover" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <SectionHeading className="mb-2">Record at handover</SectionHeading>
        <p className="text-[12.5px] leading-relaxed text-fg-muted">
          This snapshot covers the Yard’s record up to Logbook event{' '}
          <span className="font-mono text-fg">#{logbook.latestEventId ?? '—'}</span> —{' '}
          {logbook.eventCount} {logbook.eventCount === 1 ? 'event' : 'events'} on the Yard at that moment
          {logbook.latestEventAt ? `, the latest ${formatDateTime(logbook.latestEventAt)}` : ''}. The generation itself was
          written to the Logbook as <span className="font-mono text-fg">handover.generated</span> just after this cursor.
        </p>
        <div className="mt-3">
          <Button variant="secondary" size="sm" icon={<ArrowRight />} onClick={() => onOpenTab('logbook')}>
            Open the Logbook
          </Button>
        </div>
      </section>

      <p className="pb-1 text-center text-[11.5px] text-fg-subtle">
        This snapshot is immutable — nothing here changes when the Yard moves on. Generate a new handover to capture the latest
        record.
      </p>
    </div>
  );
}

function AtAGlance({ momentum: m, counts: c }: { momentum: Momentum; counts: Handover['counts'] }) {
  return (
    <section aria-label="At a glance" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mono-label text-fg-subtle">Momentum at handover</span>
            <ReadinessChip label={m.readinessLabel} tone={m.readinessTone} />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="tabular text-[30px] font-bold leading-none tracking-[-0.04em] text-fg">{m.completionPct}%</span>
            <span className="text-[12.5px] text-fg-muted">
              {m.stepsDone} of {m.stepsTotal} steps complete
            </span>
          </div>
          <ProgressBar className="mt-3" value={m.completionPct} tone={momentumTone(m.readinessTone)} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 sm:border-l sm:border-line sm:pl-5">
          <CountStat label="Deliverables" value={c.deliverables} />
          <CountStat label="Evidence links" value={c.evidence} />
          <CountStat label="Decisions standing" value={c.activeDecisions} />
          <CountStat label="Open threads" value={c.openThreads} />
          <CountStat label="Reviews requested" value={c.requestedReviews} />
          <CountStat label="Documents" value={c.documents} />
        </dl>
      </div>
      <p className="mt-4 border-t border-line pt-3 text-[11.5px] leading-relaxed text-fg-subtle">
        By status: {c.deliverablesByStatus.verified} verified · {c.deliverablesByStatus.checks_passing} checks passing ·{' '}
        {c.deliverablesByStatus.executing} executing · {c.deliverablesByStatus.scoped} scoped
        {c.archivedDeliverables > 0
          ? ` · ${c.archivedDeliverables} archived (not listed)`
          : ''}{' '}
        · {c.logbookEvents} Logbook {c.logbookEvents === 1 ? 'event' : 'events'}
      </p>
    </section>
  );
}

function CountStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="mt-0.5 font-mono text-[10px] uppercase leading-4 tracking-[0.1em] text-fg-subtle">{label}</dt>
      <dd className={`tabular text-[19px] font-semibold leading-tight ${value > 0 ? 'text-fg' : 'text-fg-subtle'}`}>{value}</dd>
    </div>
  );
}

function HandoverDeliverableCard({
  deliverable: d,
  onOpenTab,
}: {
  deliverable: HandoverDeliverable;
  onOpenTab(tab: 'evidence' | 'logbook'): void;
}) {
  return (
    <li className="rounded-[8px] border border-line bg-ink/30 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={d.status} label={STATUS_LABEL[d.status]} />
        <Chip tone={REVIEW_STATE_TONE[d.reviewState]}>{REVIEW_STATE_LABEL[d.reviewState]}</Chip>
        {d.blocked && (
          <Chip tone="danger" icon={<AlertTriangle />}>
            Blocked
          </Chip>
        )}
        <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(d.updatedAt)}</span>
      </div>
      <p className="mt-2 break-words text-[13.5px] font-semibold tracking-[-0.01em] text-fg">{d.title}</p>
      <p className="mt-1 text-[11.5px] leading-relaxed text-fg-subtle">
        {d.owner ? `Owner ${d.owner.name}` : 'No owner'} · {d.progress.completed}/{d.progress.total} stages complete
        {d.blocked && d.blockedBy.length > 0 ? ` · Waiting on ${d.blockedBy.map((b) => b.title).join(', ')}` : ''}
        {d.dependsOn.length > 0 ? ` · Depends on ${d.dependsOn.map((dep) => dep.title).join(', ')}` : ''}
      </p>
      {d.stages.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label={`Stages of ${d.title}`}>
          {d.stages.map((s) => (
            <li
              key={s.id}
              className={`inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[11px] leading-4 ${
                s.completed ? 'border-ok/25 bg-ok/10 text-ok' : 'border-line bg-white/[0.03] text-fg-muted'
              }`}
            >
              {s.completed ? (
                <Check className="size-3" aria-hidden="true" />
              ) : (
                <Circle className="size-2.5" aria-hidden="true" />
              )}
              {s.title}
            </li>
          ))}
        </ul>
      )}
      {d.contract.definitionOfDone && (
        <p className="mt-2 break-words text-[12px] leading-relaxed text-fg-muted">
          <span className="text-fg-subtle">Done when:</span> {d.contract.definitionOfDone}
        </p>
      )}
      {d.evidence.length > 0 && (
        <ul className="mt-2.5 space-y-1" aria-label={`Evidence for ${d.title}`}>
          {d.evidence.map((link) => (
            <li key={link.evidenceId}>
              <EvidenceLinkRow link={link} deliverableTitle={null} onOpenTab={onOpenTab} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function linkLabel(link: HandoverEvidenceLink): string {
  if (link.kind === 'github_repo') return link.externalRef || evidenceKindLabel(link.kind);
  if (link.kind === 'manual_signoff') return 'Manual sign-off';
  if (link.kind === 'ai_audit') return `AI audit · run ${shortId(link.externalRef)}`;
  return link.externalRef || evidenceKindLabel(link.kind);
}

function EvidenceLinkRow({
  link,
  deliverableTitle,
  onOpenTab,
}: {
  link: HandoverEvidenceLink;
  deliverableTitle: string | null;
  onOpenTab(tab: 'evidence' | 'logbook'): void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
      <Chip tone={link.kind === 'manual_signoff' ? 'ok' : 'neutral'}>{evidenceKindLabel(link.kind)}</Chip>
      {link.url ? (
        <a
          href={link.url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-w-0 items-center gap-1 break-all rounded-[3px] font-medium text-fg underline decoration-line-strong underline-offset-[3px] transition-colors hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {linkLabel(link)}
          <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <button
          type="button"
          onClick={() => onOpenTab('evidence')}
          className="inline-flex min-w-0 items-center gap-1 break-all rounded-[3px] text-left font-medium text-fg underline decoration-line-strong underline-offset-[3px] transition-colors hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {linkLabel(link)}
          <span className="whitespace-nowrap text-[11px] font-normal text-fg-subtle">· view in Evidence</span>
        </button>
      )}
      {deliverableTitle && <span className="truncate text-[11.5px] text-fg-muted">{deliverableTitle}</span>}
      <span className="text-[11px] text-fg-subtle">recorded {formatDate(link.observedAt)}</span>
    </div>
  );
}

function deliverableTitleFor(snapshot: HandoverSnapshot, deliverableId: string | null): string | null {
  if (!deliverableId) return null;
  const match = snapshot.deliverables.find((d) => d.id === deliverableId);
  return match ? match.title : null;
}

const CUT_LABELS: Array<{ key: keyof HandoverSnapshot['truncated']; label: string; cap: number }> = [
  { key: 'deliverables', label: 'deliverables', cap: 200 },
  { key: 'evidence', label: 'evidence links', cap: 200 },
  { key: 'decisions', label: 'decisions', cap: 50 },
  { key: 'threads', label: 'threads', cap: 50 },
  { key: 'reviews', label: 'reviews', cap: 50 },
  { key: 'documents', label: 'documents', cap: 100 },
];

function truncatedNote(truncated: HandoverSnapshot['truncated'], counts: Handover['counts']): string[] {
  const notes: string[] = [];
  for (const { key, label, cap } of CUT_LABELS) {
    if (!truncated[key]) continue;
    const total =
      key === 'deliverables'
        ? counts.deliverables
        : key === 'evidence'
          ? counts.evidence
          : key === 'decisions'
            ? counts.activeDecisions
            : key === 'threads'
              ? counts.openThreads
              : key === 'reviews'
                ? counts.requestedReviews
                : counts.documents;
    notes.push(`${label}: first ${cap} of ${total} listed`);
  }
  return notes;
}
