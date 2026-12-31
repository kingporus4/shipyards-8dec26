import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ClipboardCheck, Lock, Plus, Send, X } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import {
  REVIEW_STATUS_LABEL,
  REVIEW_STATUS_TONE,
  errorMeta,
  errorTitle,
  memberName,
} from '../../lib/describe.ts';
import { formatDateTime, relativeTime, truncate } from '../../lib/format.ts';
import {
  roleAtLeast,
  type Deliverable,
  type Member,
  type OrgRole,
  type Review,
  type ReviewDecision,
  type ReviewDetail,
} from '../../lib/types.ts';
import { useResource } from '../../state/resource.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { useReloadOnRevision } from './useReloadOnRevision.ts';

export interface ReviewsTabProps {
  yardId: string;
  role: OrgRole;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  currentUserId: string;
  onChanged(): void;
}

export interface ReviewsViewProps {
  reviews: Review[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  role: OrgRole;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  currentUserId: string;
  selectedId: string | null;
  detail: ReviewDetail | null;
  detailLoading: boolean;
  detailError: ApiError | null;
  onRetryDetail(): void;
  onSelect(id: string): void;
  onBack(): void;
  onCreate(input: { title: string; summary?: string; deliverableId: string | null }): Promise<boolean>;
  onComment(reviewId: string, body: string): Promise<boolean>;
  onDecide(reviewId: string, decision: ReviewDecision, note: string): Promise<boolean>;
}

function lockTitle(canBuild: boolean, yardArchived: boolean): string | undefined {
  if (yardArchived) return 'Restore the yard to make changes';
  if (!canBuild) return 'Requires the builder role or above';
  return undefined;
}

export function ReviewsTab({ yardId, role, canBuild, yardArchived, members, deliverables, currentUserId, onChanged }: ReviewsTabProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useResource(`reviews:${yardId}`, () => api.listReviews(yardId));
  const detail = useResource(selectedId ? `review:${selectedId}` : null, () => api.reviewDetail(selectedId as string));
  const { reload: reloadList, setData: setList } = list;
  const { reload: reloadDetail, setData: setDetail } = detail;
  useReloadOnRevision(reloadList);

  async function createReview(input: { title: string; summary?: string; deliverableId: string | null }): Promise<boolean> {
    try {
      const { review } = await api.createReview(yardId, input);
      setList((prev) => (prev ? { reviews: [review, ...prev.reviews.filter((r) => r.id !== review.id)] } : prev));
      setSelectedId(review.id);
      toast.success('Review requested', `“${review.title}” is waiting for a decision.`);
      onChanged();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  async function addComment(reviewId: string, body: string): Promise<boolean> {
    try {
      await api.addReviewComment(reviewId, { body });
      setDetail((prev) =>
        prev && prev.review.id === reviewId
          ? { ...prev, review: { ...prev.review, commentCount: prev.review.commentCount + 1 } }
          : prev
      );
      reloadDetail();
      onChanged();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      reloadDetail();
      return false;
    }
  }

  async function decide(reviewId: string, decision: ReviewDecision, note: string): Promise<boolean> {
    try {
      const { review } = await api.decideReview(reviewId, { decision, note: note.trim() || undefined });
      setDetail((prev) => (prev && prev.review.id === reviewId ? { ...prev, review } : prev));
      reloadDetail();
      toast.success(
        decision === 'approved' ? 'Review approved' : 'Changes requested',
        `“${review.title}”`
      );
      onChanged();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      reloadDetail();
      return false;
    }
  }

  return (
    <ReviewsView
      reviews={list.data?.reviews ?? []}
      loading={list.loading && !list.data}
      error={list.error}
      onRetry={list.reload}
      role={role}
      canBuild={canBuild}
      yardArchived={yardArchived}
      members={members}
      deliverables={deliverables}
      currentUserId={currentUserId}
      selectedId={selectedId}
      detail={detail.data}
      detailLoading={detail.loading && !detail.data}
      detailError={detail.error}
      onRetryDetail={detail.reload}
      onSelect={setSelectedId}
      onBack={() => setSelectedId(null)}
      onCreate={createReview}
      onComment={addComment}
      onDecide={decide}
    />
  );
}

export function ReviewsView({
  reviews,
  loading,
  error,
  onRetry,
  role,
  canBuild,
  yardArchived,
  members,
  deliverables,
  currentUserId,
  selectedId,
  detail,
  detailLoading,
  detailError,
  onRetryDetail,
  onSelect,
  onBack,
  onCreate,
  onComment,
  onDecide,
}: ReviewsViewProps) {
  const canWrite = canBuild && !yardArchived;

  if (selectedId) {
    if (detailError && !detail) return <ErrorState error={detailError} onRetry={onRetryDetail} />;
    if (detailLoading || !detail) {
      return (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-[200px] w-full rounded-[10px]" />
          <Skeleton className="h-[110px] w-full rounded-[8px]" />
        </div>
      );
    }
    return (
      <ReviewDetailView
        key={detail.review.id}
        detail={detail}
        role={role}
        canBuild={canBuild}
        canWrite={canWrite}
        yardArchived={yardArchived}
        members={members}
        currentUserId={currentUserId}
        onBack={onBack}
        onComment={onComment}
        onDecide={onDecide}
      />
    );
  }

  return (
    <ReviewsListView
      reviews={reviews}
      loading={loading}
      error={error}
      onRetry={onRetry}
      canBuild={canBuild}
      canWrite={canWrite}
      yardArchived={yardArchived}
      members={members}
      deliverables={deliverables}
      onSelect={onSelect}
      onCreate={onCreate}
    />
  );
}

interface ReviewsListViewProps {
  reviews: Review[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  canWrite: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  onSelect(id: string): void;
  onCreate(input: { title: string; summary?: string; deliverableId: string | null }): Promise<boolean>;
}

function ReviewsListView({
  reviews,
  loading,
  error,
  onRetry,
  canBuild,
  canWrite,
  yardArchived,
  members,
  deliverables,
  onSelect,
  onCreate,
}: ReviewsListViewProps) {
  const ids = {
    title: useFieldIds('new-review-title'),
    deliverable: useFieldIds('new-review-deliverable'),
    summary: useFieldIds('new-review-summary'),
  };
  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [deliverableId, setDeliverableId] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!newOpen) {
      setTitle('');
      setSummary('');
      setDeliverableId('');
      setTitleError(null);
      setSubmitting(false);
    }
  }, [newOpen]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !canWrite) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setTitleError('Give the review a title of at least 2 characters.');
      return;
    }
    setTitleError(null);
    setSubmitting(true);
    const cleanSummary = summary.trim();
    const ok = await onCreate({
      title: cleanTitle,
      ...(cleanSummary ? { summary: cleanSummary } : {}),
      deliverableId: deliverableId || null,
    });
    if (ok) setNewOpen(false);
    else setSubmitting(false);
  }

  return (
    <div className="space-y-4">
      <SectionHeading
        className="mb-3"
        action={
          <>
            <span className="tabular mr-1.5 font-mono text-[11px] text-fg-subtle">
              {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
            </span>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus />}
              disabled={!canWrite}
              title={lockTitle(canBuild, yardArchived)}
              onClick={() => setNewOpen(true)}
            >
              Request review
            </Button>
          </>
        }
      >
        Reviews
      </SectionHeading>

      {loading && reviews.length === 0 ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-[112px] w-full rounded-[10px]" />
          <Skeleton className="h-[112px] w-full rounded-[10px]" />
        </div>
      ) : error && reviews.length === 0 ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck />}
          title="No reviews yet"
          description="Request a review when work is ready for a second pair of eyes. Builders and reviewers discuss in comments; a supervisor, admin or owner approves it or asks for changes."
        />
      ) : (
        <ul className="space-y-3">
          {reviews.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSelect(r.id)}
                className="w-full rounded-[10px] border border-line bg-surface p-4 text-left surface-sheen transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={REVIEW_STATUS_TONE[r.status]}>{REVIEW_STATUS_LABEL[r.status]}</Chip>
                  {r.deliverableTitle && <Chip tone="neutral">{r.deliverableTitle}</Chip>}
                  <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(r.createdAt)}</span>
                </div>
                <p className="mt-2.5 break-words text-[14px] font-semibold tracking-[-0.01em] text-fg">{r.title}</p>
                {r.summary && (
                  <p className="mt-1 break-words text-[12.5px] leading-relaxed text-fg-muted">{truncate(r.summary, 180)}</p>
                )}
                <p className="mt-2 text-[11.5px] text-fg-subtle">
                  Requested by {memberName(members, r.requestedBy)} · {r.commentCount}{' '}
                  {r.commentCount === 1 ? 'comment' : 'comments'}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={newOpen}
        onClose={() => !submitting && setNewOpen(false)}
        title="Request review"
        description="Ask for a second pair of eyes on a piece of work. A supervisor, admin or owner decides; anyone who can build can comment."
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="new-review-form" loading={submitting}>
              {submitting ? 'Requesting…' : 'Request review'}
            </Button>
          </>
        }
      >
        <form id="new-review-form" onSubmit={onSubmit} noValidate className="space-y-4">
          <Field label="Title" htmlFor={ids.title.id} error={titleError ?? undefined}>
            <Input
              id={ids.title.id}
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError(null);
              }}
              placeholder="Review: document versioning"
              maxLength={200}
              aria-invalid={titleError ? true : undefined}
              disabled={submitting}
            />
          </Field>
          <Field label="Deliverable" htmlFor={ids.deliverable.id} optional>
            <Select
              id={ids.deliverable.id}
              value={deliverableId}
              onChange={(e) => setDeliverableId(e.target.value)}
              disabled={submitting}
            >
              <option value="">No deliverable</option>
              {deliverables.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Summary" htmlFor={ids.summary.id} optional>
            <Textarea
              id={ids.summary.id}
              rows={4}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="What should the reviewer focus on?"
              maxLength={4000}
              disabled={submitting}
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}

interface ReviewDetailViewProps {
  detail: ReviewDetail;
  role: OrgRole;
  canBuild: boolean;
  canWrite: boolean;
  yardArchived: boolean;
  members: Member[];
  currentUserId: string;
  onBack(): void;
  onComment(reviewId: string, body: string): Promise<boolean>;
  onDecide(reviewId: string, decision: ReviewDecision, note: string): Promise<boolean>;
}

function ReviewDetailView({
  detail,
  role,
  canBuild,
  canWrite,
  yardArchived,
  members,
  currentUserId,
  onBack,
  onComment,
  onDecide,
}: ReviewDetailViewProps) {
  const { review, comments } = detail;
  const noteIds = useFieldIds('review-decision-note');
  const replyIds = useFieldIds('review-reply');
  const [note, setNote] = useState('');
  const [deciding, setDeciding] = useState<ReviewDecision | null>(null);
  const [reply, setReply] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replying, setReplying] = useState(false);

  useEffect(() => {
    setNote('');
    setDeciding(null);
    setReply('');
    setReplyError(null);
    setReplying(false);
  }, [review.id]);

  const requested = review.status === 'requested';
  const selfBlocked = review.requestedBy === currentUserId && !roleAtLeast(role, 'admin');
  const canDecide = requested && roleAtLeast(role, 'supervisor') && !yardArchived && !selfBlocked;

  async function onDecideClick(decision: ReviewDecision) {
    if (deciding || !canDecide) return;
    setDeciding(decision);
    const ok = await onDecide(review.id, decision, note);
    setDeciding(null);
    if (ok) setNote('');
  }

  async function onReplySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (replying || !canWrite || !requested) return;
    const clean = reply.trim();
    if (clean.length < 1) {
      setReplyError('Write a comment before posting.');
      return;
    }
    setReplyError(null);
    setReplying(true);
    const ok = await onComment(review.id, clean);
    setReplying(false);
    if (ok) setReply('');
  }

  const hiddenComments = review.commentCount - comments.length;

  return (
    <div className="space-y-5">
      <div>
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack}>
          All reviews
        </Button>
      </div>

      <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={REVIEW_STATUS_TONE[review.status]}>{REVIEW_STATUS_LABEL[review.status]}</Chip>
          {review.deliverableTitle && <Chip tone="neutral">{review.deliverableTitle}</Chip>}
        </div>
        <h3 className="mt-3 break-words text-[16px] font-semibold tracking-[-0.015em] text-fg">{review.title}</h3>
        <p className="mt-1 text-[11.5px] text-fg-subtle">
          Requested by {memberName(members, review.requestedBy)} · {relativeTime(review.createdAt)}
        </p>
        {review.summary && (
          <p className="mt-3 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-fg-muted">{review.summary}</p>
        )}
        {!requested && (
          <InlineNotice
            className="mt-4"
            tone={review.status === 'approved' ? 'ok' : 'danger'}
            icon={review.status === 'approved' ? <CheckCircle2 /> : <AlertTriangle />}
          >
            <p className="font-medium text-fg">
              {review.status === 'approved' ? 'Approved' : 'Changes requested'} by{' '}
              {memberName(members, review.decidedBy)}
            </p>
            <p className="mt-0.5 text-fg-muted">
              {formatDateTime(review.decidedAt ?? '')}
              {review.decisionNote ? ` — “${review.decisionNote}”` : ''}
            </p>
          </InlineNotice>
        )}
      </article>

      {requested && (
        <section aria-label="Review decision" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading className="mb-2.5">Decision</SectionHeading>
          {canDecide ? (
            <div className="space-y-3">
              <Field label="Note" htmlFor={noteIds.id} optional>
                <Textarea
                  id={noteIds.id}
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional note for the requester…"
                  maxLength={2000}
                  disabled={deciding !== null}
                />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="danger"
                  icon={<X />}
                  loading={deciding === 'changes_requested'}
                  disabled={deciding !== null}
                  onClick={() => onDecideClick('changes_requested')}
                >
                  {deciding === 'changes_requested' ? 'Sending…' : 'Request changes'}
                </Button>
                <Button
                  variant="ok"
                  icon={<Check />}
                  loading={deciding === 'approved'}
                  disabled={deciding !== null}
                  onClick={() => onDecideClick('approved')}
                >
                  {deciding === 'approved' ? 'Approving…' : 'Approve'}
                </Button>
              </div>
            </div>
          ) : !roleAtLeast(role, 'supervisor') ? (
            <InlineNotice icon={<Lock />}>Only supervisors, admins and owners can decide a review.</InlineNotice>
          ) : yardArchived ? (
            <InlineNotice tone="warn" icon={<Lock />}>
              This yard is archived. Restore it from the yard header to decide this review.
            </InlineNotice>
          ) : (
            <InlineNotice icon={<Lock />}>
              You requested this review — an owner, admin or another supervisor has to decide it.
            </InlineNotice>
          )}
        </section>
      )}

      <section aria-label="Comments">
        <SectionHeading className="mb-2">
          Comments
          {review.commentCount > 0 && (
            <span className="ml-2 tabular font-mono text-[11px] text-fg-subtle">{review.commentCount}</span>
          )}
        </SectionHeading>
        {hiddenComments > 0 && (
          <p className="mb-2.5 text-[11.5px] text-fg-subtle">
            Showing the newest {comments.length} of {review.commentCount} comments.
          </p>
        )}
        {comments.length === 0 ? (
          <p className="text-[12.5px] text-fg-subtle">No comments yet.</p>
        ) : (
          <ol className="space-y-2.5">
            {comments.map((c) => (
              <li key={c.id} className="rounded-[8px] border border-line bg-surface px-3.5 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-fg">{memberName(members, c.authorUserId)}</span>
                  <span className="text-[11.5px] text-fg-subtle">{relativeTime(c.createdAt)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-fg-muted">{c.body}</p>
              </li>
            ))}
          </ol>
        )}

        {!requested ? (
          <InlineNotice className="mt-3.5" icon={<Lock />}>
            This review is decided — comments are closed.
          </InlineNotice>
        ) : yardArchived ? (
          <InlineNotice className="mt-3.5" tone="warn" icon={<Lock />}>
            This yard is archived. Restore it from the yard header to add comments.
          </InlineNotice>
        ) : !canBuild ? (
          <InlineNotice className="mt-3.5" icon={<Lock />}>
            Comments require the builder role or above.
          </InlineNotice>
        ) : (
          <form onSubmit={onReplySubmit} noValidate className="mt-3.5 space-y-2.5">
            <Field label="Comment" htmlFor={replyIds.id} error={replyError ?? undefined}>
              <Textarea
                id={replyIds.id}
                rows={3}
                value={reply}
                onChange={(e) => {
                  setReply(e.target.value);
                  if (replyError) setReplyError(null);
                }}
                placeholder="Share a finding or ask a question…"
                maxLength={4000}
                aria-invalid={replyError ? true : undefined}
                disabled={replying}
              />
            </Field>
            <div className="flex justify-end">
              <Button
                variant="primary"
                type="submit"
                icon={<Send />}
                loading={replying}
                disabled={replying || reply.trim().length === 0}
              >
                {replying ? 'Posting…' : 'Post comment'}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
