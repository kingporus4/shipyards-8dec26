import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Lock, MessagesSquare, Plus, RotateCcw, Send } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import {
  DECISION_STATUS_LABEL,
  DECISION_STATUS_TONE,
  THREAD_STATUS_LABEL,
  THREAD_STATUS_TONE,
  errorMeta,
  errorTitle,
  memberName,
} from '../../lib/describe.ts';
import { relativeTime, truncate } from '../../lib/format.ts';
import type { Deliverable, Member, Thread, ThreadDetail } from '../../lib/types.ts';
import { useResource } from '../../state/resource.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { EmptyState, ErrorState, InlineNotice, Skeleton } from '../../components/ui/States.tsx';
import { useReloadOnRevision } from './useReloadOnRevision.ts';

export interface ThreadsTabProps {
  yardId: string;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  currentUserId: string;
  onChanged(): void;
}

export interface ThreadsViewProps {
  threads: Thread[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  currentUserId: string;
  selectedId: string | null;
  detail: ThreadDetail | null;
  detailLoading: boolean;
  detailError: ApiError | null;
  onRetryDetail(): void;
  onSelect(id: string): void;
  onBack(): void;
  onCreate(input: { title: string; body: string; deliverableId: string | null }): Promise<boolean>;
  onComment(threadId: string, body: string): Promise<boolean>;
  onSetResolved(threadId: string, resolved: boolean): Promise<boolean>;
}

function lockTitle(canBuild: boolean, yardArchived: boolean): string | undefined {
  if (yardArchived) return 'Restore the yard to make changes';
  if (!canBuild) return 'Requires the builder role or above';
  return undefined;
}

export function ThreadsTab({ yardId, canBuild, yardArchived, members, deliverables, currentUserId, onChanged }: ThreadsTabProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useResource(`threads:${yardId}`, () => api.listThreads(yardId));
  const detail = useResource(selectedId ? `thread:${selectedId}` : null, () => api.threadDetail(selectedId as string));
  const { reload: reloadList, setData: setList } = list;
  const { reload: reloadDetail, setData: setDetail } = detail;
  useReloadOnRevision(reloadList);

  async function createThread(input: { title: string; body: string; deliverableId: string | null }): Promise<boolean> {
    try {
      const { thread } = await api.createThread(yardId, input);
      setList((prev) =>
        prev && !prev.threads.some((t) => t.id === thread.id) ? { threads: [thread, ...prev.threads] } : prev
      );
      setSelectedId(thread.id);
      toast.success('Thread opened', `“${thread.title}”`);
      onChanged();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  async function addComment(threadId: string, body: string): Promise<boolean> {
    try {
      await api.addThreadComment(threadId, { body });
      setDetail((prev) =>
        prev && prev.thread.id === threadId
          ? { ...prev, thread: { ...prev.thread, commentCount: prev.thread.commentCount + 1 } }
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

  async function setResolved(threadId: string, resolved: boolean): Promise<boolean> {
    try {
      const { thread } = resolved ? await api.resolveThread(threadId) : await api.reopenThread(threadId);
      setDetail((prev) => (prev && prev.thread.id === threadId ? { ...prev, thread } : prev));
      reloadDetail();
      toast.success(resolved ? 'Thread resolved' : 'Thread reopened', `“${thread.title}”`);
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
    <ThreadsView
      threads={list.data?.threads ?? []}
      loading={list.loading && !list.data}
      error={list.error}
      onRetry={list.reload}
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
      onCreate={createThread}
      onComment={addComment}
      onSetResolved={setResolved}
    />
  );
}

export function ThreadsView({
  threads,
  loading,
  error,
  onRetry,
  canBuild,
  yardArchived,
  members,
  deliverables,
  selectedId,
  detail,
  detailLoading,
  detailError,
  onRetryDetail,
  onSelect,
  onBack,
  onCreate,
  onComment,
  onSetResolved,
}: ThreadsViewProps) {
  const canWrite = canBuild && !yardArchived;

  if (selectedId) {
    if (detailError && !detail) return <ErrorState error={detailError} onRetry={onRetryDetail} />;
    if (detailLoading || !detail) {
      return (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-[180px] w-full rounded-[10px]" />
          <Skeleton className="h-[92px] w-full rounded-[8px]" />
        </div>
      );
    }
    return (
      <ThreadDetailView
        detail={detail}
        canBuild={canBuild}
        canWrite={canWrite}
        yardArchived={yardArchived}
        members={members}
        onBack={onBack}
        onComment={onComment}
        onSetResolved={onSetResolved}
      />
    );
  }

  return (
    <ThreadsListView
      threads={threads}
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

interface ThreadsListViewProps {
  threads: Thread[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  canWrite: boolean;
  yardArchived: boolean;
  members: Member[];
  deliverables: Deliverable[];
  onSelect(id: string): void;
  onCreate(input: { title: string; body: string; deliverableId: string | null }): Promise<boolean>;
}

function ThreadsListView({
  threads,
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
}: ThreadsListViewProps) {
  const ids = {
    title: useFieldIds('new-thread-title'),
    deliverable: useFieldIds('new-thread-deliverable'),
    body: useFieldIds('new-thread-body'),
  };
  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [deliverableId, setDeliverableId] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!newOpen) {
      setTitle('');
      setBody('');
      setDeliverableId('');
      setTitleError(null);
      setBodyError(null);
      setSubmitting(false);
    }
  }, [newOpen]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !canWrite) return;
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    const badTitle = cleanTitle.length < 2;
    const badBody = cleanBody.length < 1;
    setTitleError(badTitle ? 'Give the thread a title of at least 2 characters.' : null);
    setBodyError(badBody ? 'Describe what the thread is about.' : null);
    if (badTitle || badBody) return;
    setSubmitting(true);
    const ok = await onCreate({ title: cleanTitle, body: cleanBody, deliverableId: deliverableId || null });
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
              {threads.length} {threads.length === 1 ? 'thread' : 'threads'}
            </span>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus />}
              disabled={!canWrite}
              title={lockTitle(canBuild, yardArchived)}
              onClick={() => setNewOpen(true)}
            >
              New thread
            </Button>
          </>
        }
      >
        Threads
      </SectionHeading>

      {loading && threads.length === 0 ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-[124px] w-full rounded-[10px]" />
          <Skeleton className="h-[124px] w-full rounded-[10px]" />
        </div>
      ) : error && threads.length === 0 ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : threads.length === 0 ? (
        <EmptyState
          icon={<MessagesSquare />}
          title="No threads yet"
          description="Threads are where questions and discussion about the work live. Open one to ask, decide in the replies, then resolve it — every step lands in the logbook."
        />
      ) : (
        <ul className="space-y-3">
          {threads.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onSelect(t.id)}
                className="w-full rounded-[10px] border border-line bg-surface p-4 text-left surface-sheen transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={THREAD_STATUS_TONE[t.status]}>{THREAD_STATUS_LABEL[t.status]}</Chip>
                  {t.deliverableTitle && <Chip tone="neutral">{t.deliverableTitle}</Chip>}
                  <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(t.createdAt)}</span>
                </div>
                <p className="mt-2.5 break-words text-[14px] font-semibold tracking-[-0.01em] text-fg">{t.title}</p>
                <p className="mt-1 break-words text-[12.5px] leading-relaxed text-fg-muted">{truncate(t.body, 160)}</p>
                <p className="mt-2 text-[11.5px] text-fg-subtle">
                  Opened by {memberName(members, t.createdBy)} · {t.commentCount} {t.commentCount === 1 ? 'reply' : 'replies'}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={newOpen}
        onClose={() => !submitting && setNewOpen(false)}
        title="New thread"
        description="Start a discussion about this yard's work. Link it to a deliverable so the conversation sits next to what it is about."
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="new-thread-form" loading={submitting}>
              {submitting ? 'Opening…' : 'Open thread'}
            </Button>
          </>
        }
      >
        <form id="new-thread-form" onSubmit={onSubmit} noValidate className="space-y-4">
          <Field label="Title" htmlFor={ids.title.id} error={titleError ?? undefined}>
            <Input
              id={ids.title.id}
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError(null);
              }}
              placeholder="Should the export wait for signed URLs?"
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
          <Field label="Body" htmlFor={ids.body.id} error={bodyError ?? undefined}>
            <Textarea
              id={ids.body.id}
              rows={5}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (bodyError) setBodyError(null);
              }}
              placeholder="What do you want to raise or settle?"
              maxLength={10000}
              aria-invalid={bodyError ? true : undefined}
              disabled={submitting}
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}

interface ThreadDetailViewProps {
  detail: ThreadDetail;
  canBuild: boolean;
  canWrite: boolean;
  yardArchived: boolean;
  members: Member[];
  onBack(): void;
  onComment(threadId: string, body: string): Promise<boolean>;
  onSetResolved(threadId: string, resolved: boolean): Promise<boolean>;
}

function ThreadDetailView({
  detail,
  canBuild,
  canWrite,
  yardArchived,
  members,
  onBack,
  onComment,
  onSetResolved,
}: ThreadDetailViewProps) {
  const { thread, comments, decisions } = detail;
  const replyIds = useFieldIds('thread-reply');
  const [reply, setReply] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replying, setReplying] = useState(false);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    setReply('');
    setReplyError(null);
    setReplying(false);
    setToggling(false);
  }, [thread.id]);

  async function onReplySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (replying || !canWrite || thread.status !== 'open') return;
    const clean = reply.trim();
    if (clean.length < 1) {
      setReplyError('Write a reply before posting.');
      return;
    }
    setReplyError(null);
    setReplying(true);
    const ok = await onComment(thread.id, clean);
    setReplying(false);
    if (ok) setReply('');
  }

  async function onToggleResolved() {
    if (toggling || !canWrite) return;
    setToggling(true);
    await onSetResolved(thread.id, thread.status !== 'resolved');
    setToggling(false);
  }

  const resolved = thread.status === 'resolved';
  const hiddenReplies = thread.commentCount - comments.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack}>
          All threads
        </Button>
        {canWrite && (
          <Button
            variant="secondary"
            size="sm"
            icon={resolved ? <RotateCcw /> : <CheckCircle2 />}
            loading={toggling}
            onClick={onToggleResolved}
          >
            {resolved ? 'Reopen thread' : 'Resolve thread'}
          </Button>
        )}
      </div>

      <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={THREAD_STATUS_TONE[thread.status]}>{THREAD_STATUS_LABEL[thread.status]}</Chip>
          {thread.deliverableTitle && <Chip tone="neutral">{thread.deliverableTitle}</Chip>}
        </div>
        <h3 className="mt-3 break-words text-[16px] font-semibold tracking-[-0.015em] text-fg">{thread.title}</h3>
        <p className="mt-1 text-[11.5px] text-fg-subtle">
          Opened by {memberName(members, thread.createdBy)} · {relativeTime(thread.createdAt)}
          {resolved && thread.resolvedAt
            ? ` · Resolved by ${memberName(members, thread.resolvedBy)} · ${relativeTime(thread.resolvedAt)}`
            : ''}
        </p>
        <p className="mt-3 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-fg-muted">{thread.body}</p>
      </article>

      {decisions.length > 0 && (
        <section aria-label="Linked decisions">
          <SectionHeading className="mb-2">Linked decisions</SectionHeading>
          <ul className="space-y-2">
            {decisions.map((d) => (
              <li key={d.id} className="rounded-[8px] border border-line bg-surface px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={DECISION_STATUS_TONE[d.status]}>{DECISION_STATUS_LABEL[d.status]}</Chip>
                  <span className="break-words text-[13px] font-medium text-fg">{d.title}</span>
                </div>
                <p className="mt-1 break-words text-[12px] leading-relaxed text-fg-muted">{truncate(d.rationale, 220)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Replies">
        <SectionHeading className="mb-2">
          Replies
          {thread.commentCount > 0 && <span className="ml-2 tabular font-mono text-[11px] text-fg-subtle">{thread.commentCount}</span>}
        </SectionHeading>
        {hiddenReplies > 0 && (
          <p className="mb-2.5 text-[11.5px] text-fg-subtle">
            Showing the newest {comments.length} of {thread.commentCount} replies.
          </p>
        )}
        {comments.length === 0 ? (
          <p className="text-[12.5px] text-fg-subtle">No replies yet.</p>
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

        {resolved ? (
          <InlineNotice className="mt-3.5" icon={<CheckCircle2 />}>
            This thread is resolved. Reopen it to add comments.
          </InlineNotice>
        ) : yardArchived ? (
          <InlineNotice className="mt-3.5" tone="warn" icon={<Lock />}>
            This yard is archived. Restore it from the yard header to add replies.
          </InlineNotice>
        ) : !canBuild ? (
          <InlineNotice className="mt-3.5" icon={<Lock />}>
            Replying requires the builder role or above.
          </InlineNotice>
        ) : (
          <form onSubmit={onReplySubmit} noValidate className="mt-3.5 space-y-2.5">
            <Field label="Reply" htmlFor={replyIds.id} error={replyError ?? undefined}>
              <Textarea
                id={replyIds.id}
                rows={3}
                value={reply}
                onChange={(e) => {
                  setReply(e.target.value);
                  if (replyError) setReplyError(null);
                }}
                placeholder="Add to the discussion…"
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
                {replying ? 'Posting…' : 'Post reply'}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
