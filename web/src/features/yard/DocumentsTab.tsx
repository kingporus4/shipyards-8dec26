import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, FileText, History, Pencil, Plus, X } from 'lucide-react';
import { api, toApiError, type ApiError } from '../../lib/api.ts';
import { DOCUMENT_KIND_LABEL, errorMeta, errorTitle, memberName } from '../../lib/describe.ts';
import { formatDateTime, relativeTime } from '../../lib/format.ts';
import {
  DOCUMENT_KINDS,
  type DocumentDetail,
  type DocumentKind,
  type DocumentSummary,
  type DocumentVersion,
  type Member,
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

export interface DocumentsTabProps {
  yardId: string;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  onChanged(): void;
}

export interface DocumentsViewProps {
  documents: DocumentSummary[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  yardArchived: boolean;
  members: Member[];
  selectedId: string | null;
  detail: DocumentDetail | null;
  detailLoading: boolean;
  detailError: ApiError | null;
  onRetryDetail(): void;
  onSelect(id: string): void;
  onBack(): void;
  onCreate(input: { title: string; kind: DocumentKind; body: string }): Promise<boolean>;
  onSave(documentId: string, expectedVersion: number, patch: { title?: string; kind?: DocumentKind; body?: string }): Promise<ApiError | null>;
  onLoadVersion(documentId: string, version: number): Promise<DocumentVersion | null>;
}

function lockTitle(canBuild: boolean, yardArchived: boolean): string | undefined {
  if (yardArchived) return 'Restore the yard to make changes';
  if (!canBuild) return 'Requires the builder role or above';
  return undefined;
}

export function DocumentsTab({ yardId, canBuild, yardArchived, members, onChanged }: DocumentsTabProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useResource(`documents:${yardId}`, () => api.listDocuments(yardId));
  const detail = useResource(selectedId ? `document:${selectedId}` : null, () => api.documentDetail(selectedId as string));
  const { reload: reloadList, setData: setList } = list;
  const { reload: reloadDetail, setData: setDetail } = detail;
  useReloadOnRevision(reloadList);

  async function createDocument(input: { title: string; kind: DocumentKind; body: string }): Promise<boolean> {
    try {
      const { document } = await api.createDocument(yardId, input);
      const summary: DocumentSummary = {
        id: document.id,
        yardId: document.yardId,
        title: document.title,
        kind: document.kind,
        version: document.version,
        createdBy: document.createdBy,
        updatedBy: document.updatedBy,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      };
      setList((prev) => (prev ? { documents: [summary, ...prev.documents.filter((d) => d.id !== summary.id)] } : prev));
      setSelectedId(document.id);
      toast.success('Document created', `“${document.title}” at v${document.version}.`);
      onChanged();
      return true;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return false;
    }
  }

  async function saveDocument(
    documentId: string,
    expectedVersion: number,
    patch: { title?: string; kind?: DocumentKind; body?: string }
  ): Promise<ApiError | null> {
    try {
      const { document } = await api.updateDocument(documentId, expectedVersion, patch);
      setDetail((prev) => (prev && prev.document.id === documentId ? { ...prev, document } : prev));
      reloadDetail();
      toast.success('Document updated', `“${document.title}” is now v${document.version}.`);
      onChanged();
      return null;
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'version_conflict' || e.status === 404) reloadDetail();
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return e;
    }
  }

  async function loadVersion(documentId: string, version: number): Promise<DocumentVersion | null> {
    try {
      const res = await api.documentVersion(documentId, version);
      return res.version;
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      return null;
    }
  }

  return (
    <DocumentsView
      documents={list.data?.documents ?? []}
      loading={list.loading && !list.data}
      error={list.error}
      onRetry={list.reload}
      canBuild={canBuild}
      yardArchived={yardArchived}
      members={members}
      selectedId={selectedId}
      detail={detail.data}
      detailLoading={detail.loading && !detail.data}
      detailError={detail.error}
      onRetryDetail={detail.reload}
      onSelect={setSelectedId}
      onBack={() => setSelectedId(null)}
      onCreate={createDocument}
      onSave={saveDocument}
      onLoadVersion={loadVersion}
    />
  );
}

export function DocumentsView({
  documents,
  loading,
  error,
  onRetry,
  canBuild,
  yardArchived,
  members,
  selectedId,
  detail,
  detailLoading,
  detailError,
  onRetryDetail,
  onSelect,
  onBack,
  onCreate,
  onSave,
  onLoadVersion,
}: DocumentsViewProps) {
  const canWrite = canBuild && !yardArchived;

  if (selectedId) {
    if (detailError && !detail) return <ErrorState error={detailError} onRetry={onRetryDetail} />;
    if (detailLoading || !detail) {
      return (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-[220px] w-full rounded-[10px]" />
          <Skeleton className="h-[120px] w-full rounded-[10px]" />
        </div>
      );
    }
    return (
      <DocumentDetailView
        key={detail.document.id}
        detail={detail}
        canBuild={canBuild}
        canWrite={canWrite}
        yardArchived={yardArchived}
        members={members}
        onBack={onBack}
        onSave={onSave}
        onLoadVersion={onLoadVersion}
      />
    );
  }

  return (
    <DocumentsList
      documents={documents}
      loading={loading}
      error={error}
      onRetry={onRetry}
      canBuild={canBuild}
      canWrite={canWrite}
      yardArchived={yardArchived}
      members={members}
      onSelect={onSelect}
      onCreate={onCreate}
    />
  );
}

interface DocumentsListProps {
  documents: DocumentSummary[];
  loading: boolean;
  error: ApiError | null;
  onRetry(): void;
  canBuild: boolean;
  canWrite: boolean;
  yardArchived: boolean;
  members: Member[];
  onSelect(id: string): void;
  onCreate(input: { title: string; kind: DocumentKind; body: string }): Promise<boolean>;
}

function DocumentsList({
  documents,
  loading,
  error,
  onRetry,
  canBuild,
  canWrite,
  yardArchived,
  members,
  onSelect,
  onCreate,
}: DocumentsListProps) {
  const ids = {
    title: useFieldIds('new-document-title'),
    kind: useFieldIds('new-document-kind'),
    body: useFieldIds('new-document-body'),
  };
  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DocumentKind>('requirements');
  const [body, setBody] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!newOpen) {
      setTitle('');
      setKind('requirements');
      setBody('');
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
    setTitleError(badTitle ? 'Give the document a title of at least 2 characters.' : null);
    setBodyError(badBody ? 'Write the first version of the document.' : null);
    if (badTitle || badBody) return;
    setSubmitting(true);
    const ok = await onCreate({ title: cleanTitle, kind, body: cleanBody });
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
              {documents.length} {documents.length === 1 ? 'document' : 'documents'}
            </span>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus />}
              disabled={!canWrite}
              title={lockTitle(canBuild, yardArchived)}
              onClick={() => setNewOpen(true)}
            >
              New document
            </Button>
          </>
        }
      >
        Documents
      </SectionHeading>

      {loading && documents.length === 0 ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-[96px] w-full rounded-[10px]" />
          <Skeleton className="h-[96px] w-full rounded-[10px]" />
        </div>
      ) : error && documents.length === 0 ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No documents yet"
          description="Requirements, architecture notes, API contracts, runbooks and handover notes live here. Every edit keeps the previous version, so nothing is lost."
        />
      ) : (
        <ul className="space-y-3">
          {documents.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => onSelect(d.id)}
                className="w-full rounded-[10px] border border-line bg-surface p-4 text-left surface-sheen transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="neutral">{DOCUMENT_KIND_LABEL[d.kind]}</Chip>
                  <Chip tone="neutral">v{d.version}</Chip>
                  <span className="ml-auto text-[11.5px] text-fg-subtle">{relativeTime(d.updatedAt)}</span>
                </div>
                <p className="mt-2.5 break-words text-[14px] font-semibold tracking-[-0.01em] text-fg">{d.title}</p>
                <p className="mt-1 text-[11.5px] text-fg-subtle">
                  Updated by {memberName(members, d.updatedBy)}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={newOpen}
        onClose={() => !submitting && setNewOpen(false)}
        size="lg"
        title="New document"
        description="The first version is saved as v1 and recorded in the logbook. Every later edit adds a version rather than overwriting history."
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="new-document-form" loading={submitting}>
              {submitting ? 'Creating…' : 'Create document'}
            </Button>
          </>
        }
      >
        <form id="new-document-form" onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)]">
            <Field label="Title" htmlFor={ids.title.id} error={titleError ?? undefined}>
              <Input
                id={ids.title.id}
                autoFocus
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (titleError) setTitleError(null);
                }}
                placeholder="API contract — work objects"
                maxLength={200}
                aria-invalid={titleError ? true : undefined}
                disabled={submitting}
              />
            </Field>
            <Field label="Kind" htmlFor={ids.kind.id}>
              <Select
                id={ids.kind.id}
                value={kind}
                onChange={(e) => setKind(e.target.value as DocumentKind)}
                disabled={submitting}
              >
                {DOCUMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {DOCUMENT_KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Body" htmlFor={ids.body.id} error={bodyError ?? undefined}>
            <Textarea
              id={ids.body.id}
              rows={9}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (bodyError) setBodyError(null);
              }}
              placeholder="Write the first version…"
              maxLength={50000}
              aria-invalid={bodyError ? true : undefined}
              disabled={submitting}
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}

interface DocumentDetailViewProps {
  detail: DocumentDetail;
  canBuild: boolean;
  canWrite: boolean;
  yardArchived: boolean;
  members: Member[];
  onBack(): void;
  onSave(documentId: string, expectedVersion: number, patch: { title?: string; kind?: DocumentKind; body?: string }): Promise<ApiError | null>;
  onLoadVersion(documentId: string, version: number): Promise<DocumentVersion | null>;
}

function DocumentDetailView({
  detail,
  canBuild,
  canWrite,
  yardArchived,
  members,
  onBack,
  onSave,
  onLoadVersion,
}: DocumentDetailViewProps) {
  const { document, versions } = detail;
  const editIds = { title: useFieldIds('edit-document-title'), kind: useFieldIds('edit-document-kind'), body: useFieldIds('edit-document-body') };
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(document.title);
  const [draftKind, setDraftKind] = useState<DocumentKind>(document.kind);
  const [draftBody, setDraftBody] = useState(document.body);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [viewed, setViewed] = useState<DocumentVersion | null>(null);
  const [viewingVersion, setViewingVersion] = useState<number | null>(null);

  function startEditing() {
    setDraftTitle(document.title);
    setDraftKind(document.kind);
    setDraftBody(document.body);
    setTitleError(null);
    setBodyError(null);
    setSaveError(null);
    setEditing(true);
  }

  function reloadLatestDraft() {
    setDraftTitle(document.title);
    setDraftKind(document.kind);
    setDraftBody(document.body);
    setTitleError(null);
    setBodyError(null);
    setSaveError(null);
  }

  async function onSaveSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || !canWrite) return;
    const cleanTitle = draftTitle.trim();
    const cleanBody = draftBody.trim();
    const badTitle = cleanTitle.length < 2;
    const badBody = cleanBody.length < 1;
    setTitleError(badTitle ? 'Give the document a title of at least 2 characters.' : null);
    setBodyError(badBody ? 'The document body cannot be empty.' : null);
    if (badTitle || badBody) return;

    const patch: { title?: string; kind?: DocumentKind; body?: string } = {};
    if (cleanTitle !== document.title) patch.title = cleanTitle;
    if (draftKind !== document.kind) patch.kind = draftKind;
    if (cleanBody !== document.body) patch.body = cleanBody;
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    setSaveError(null);
    setSaving(true);
    const err = await onSave(document.id, document.version, patch);
    setSaving(false);
    if (err) setSaveError(err);
    else setEditing(false);
  }

  async function viewVersion(version: number) {
    if (viewingVersion !== null) return;
    if (viewed?.version === version) {
      setViewed(null);
      return;
    }
    setViewingVersion(version);
    const result = await onLoadVersion(document.id, version);
    setViewingVersion(null);
    if (result) setViewed(result);
  }

  const lockReason = lockTitle(canBuild, yardArchived);
  const hiddenVersions = document.version - versions.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack}>
          All documents
        </Button>
        {!editing && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Pencil />}
            disabled={!canWrite}
            title={lockReason}
            onClick={startEditing}
          >
            Edit document
          </Button>
        )}
      </div>

      {editing ? (
        <section aria-label="Edit document" className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <SectionHeading className="mb-3">Edit document</SectionHeading>
          <form onSubmit={onSaveSubmit} noValidate className="space-y-3.5">
            {saveError && (
              <InlineNotice tone="danger">
                <p className="font-medium text-fg">{errorTitle(saveError)}</p>
                <p className="mt-0.5">{saveError.message}</p>
                {saveError.code === 'version_conflict' && (
                  <p className="mt-1 text-fg-muted">
                    Your edits are still in the editor. Save again to apply them on top of v{document.version}, or reload the
                    latest version.
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {saveError.code === 'version_conflict' && (
                    <Button variant="secondary" size="sm" onClick={reloadLatestDraft}>
                      Reload latest (v{document.version})
                    </Button>
                  )}
                  <span className="font-mono text-[11px] text-fg-subtle">{errorMeta(saveError)}</span>
                </div>
              </InlineNotice>
            )}
            <div className="grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)]">
              <Field label="Title" htmlFor={editIds.title.id} error={titleError ?? undefined}>
                <Input
                  id={editIds.title.id}
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    if (titleError) setTitleError(null);
                  }}
                  maxLength={200}
                  aria-invalid={titleError ? true : undefined}
                  disabled={saving}
                />
              </Field>
              <Field label="Kind" htmlFor={editIds.kind.id}>
                <Select
                  id={editIds.kind.id}
                  value={draftKind}
                  onChange={(e) => setDraftKind(e.target.value as DocumentKind)}
                  disabled={saving}
                >
                  {DOCUMENT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {DOCUMENT_KIND_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Body" htmlFor={editIds.body.id} error={bodyError ?? undefined}>
              <Textarea
                id={editIds.body.id}
                rows={10}
                value={draftBody}
                onChange={(e) => {
                  setDraftBody(e.target.value);
                  if (bodyError) setBodyError(null);
                }}
                maxLength={50000}
                aria-invalid={bodyError ? true : undefined}
                disabled={saving}
              />
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-fg-subtle">
                Saving creates v{document.version + 1} and keeps v{document.version} in the history.
              </p>
              <div className="flex items-center gap-2">
                <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" loading={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </div>
          </form>
        </section>
      ) : (
        <article className="rounded-[10px] border border-line bg-surface p-4 surface-sheen sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="neutral">{DOCUMENT_KIND_LABEL[document.kind]}</Chip>
            <Chip tone="ok">v{document.version}</Chip>
          </div>
          <h3 className="mt-3 break-words text-[16px] font-semibold tracking-[-0.015em] text-fg">{document.title}</h3>
          <p className="mt-1 text-[11.5px] text-fg-subtle">
            Created by {memberName(members, document.createdBy)} · {relativeTime(document.createdAt)} · Updated by{' '}
            {memberName(members, document.updatedBy)} · {relativeTime(document.updatedAt)}
          </p>
          <p className="mt-3 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-fg-muted">{document.body}</p>
        </article>
      )}

      <section aria-label="Version history" className="space-y-2.5">
        <SectionHeading>
          <span className="inline-flex items-center gap-1.5">
            <History className="size-3.5" aria-hidden="true" />
            Version history
          </span>
        </SectionHeading>
        {hiddenVersions > 0 && (
          <p className="text-[11.5px] text-fg-subtle">
            Showing the newest {versions.length} of {document.version} versions. Older versions are kept in the logbook.
          </p>
        )}
        {viewed && (
          <div className="rounded-[8px] border border-line-strong bg-ink/50 p-3.5" aria-label={`Version ${viewed.version} preview`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="neutral">v{viewed.version}</Chip>
                <span className="break-words text-[12.5px] font-medium text-fg">{viewed.title}</span>
                <Chip tone="neutral">{DOCUMENT_KIND_LABEL[viewed.kind]}</Chip>
              </div>
              <Button variant="ghost" size="sm" icon={<X />} onClick={() => setViewed(null)}>
                Close
              </Button>
            </div>
            <p className="mt-1 text-[11.5px] text-fg-subtle">
              {memberName(members, viewed.createdBy)} · {formatDateTime(viewed.createdAt)} · read-only
            </p>
            <p className="mt-2.5 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-fg-muted">{viewed.body}</p>
          </div>
        )}
        <ol className="space-y-1.5">
          {versions.map((v) => {
            const current = v.version === document.version;
            const open = viewed?.version === v.version;
            return (
              <li
                key={v.version}
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-[6px] border border-line bg-surface px-3 py-2"
              >
                <Chip tone={current ? 'ok' : 'neutral'}>v{v.version}</Chip>
                {current && <Chip tone="ok">Current</Chip>}
                <span className="min-w-0 flex-1 basis-40 truncate text-[12.5px] text-fg-muted">
                  {v.title} · {DOCUMENT_KIND_LABEL[v.kind]}
                </span>
                <span className="text-[11.5px] text-fg-subtle">
                  {memberName(members, v.createdBy)} · {relativeTime(v.createdAt)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Eye />}
                  loading={viewingVersion === v.version}
                  disabled={viewingVersion !== null && viewingVersion !== v.version}
                  onClick={() => viewVersion(v.version)}
                >
                  {open ? 'Hide' : 'View'}
                </Button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
