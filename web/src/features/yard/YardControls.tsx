import { useEffect, useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, Check, Pencil, RefreshCw, Rocket, Wrench } from 'lucide-react';
import { api, toApiError } from '../../lib/api.ts';
import {
  YARD_STATUS_ACTION,
  YARD_STATUS_HINT,
  YARD_STATUS_LABEL,
  YARD_STATUS_TONE,
  errorMeta,
  errorTitle,
} from '../../lib/describe.ts';
import { YARD_NEXT, type Yard, type YardStatus } from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dot } from '../../components/ui/Badge.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { InlineNotice } from '../../components/ui/States.tsx';
import { cn } from '../../components/ui/cn.ts';

interface YardControlsProps {
  yard: Yard;
  canBuild: boolean;
  canAdmin: boolean;
  onYardChange(yard: Yard): void;
  onChanged(): void;
}

type DialogKind = 'edit' | 'status' | 'archive' | null;

export function YardControls({ yard, canBuild, canAdmin, onYardChange, onChanged }: YardControlsProps) {
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [restoring, setRestoring] = useState(false);
  const archived = yard.archivedAt !== null;

  async function restore() {
    if (restoring) return;
    setRestoring(true);
    try {
      const { yard: updated } = await api.restoreYard(yard.id, yard.version);
      onYardChange(updated);
      toast.success('Yard restored', 'The yard is active again and accepts changes.');
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409) onChanged();
    } finally {
      setRestoring(false);
    }
  }

  return (
    <section
      aria-label="Yard controls"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-[10px] border border-line bg-surface px-4 py-3"
    >
      {archived ? (
        <>
          <div className="flex min-w-0 flex-1 basis-[260px] items-start gap-2.5">
            <Archive className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden="true" />
            <p className="text-[12.5px] leading-relaxed text-fg">
              <span className="font-medium">Archived.</span>{' '}
              <span className="text-fg-muted">
                This yard is read-only — nothing was deleted. Restore it to make changes.
              </span>
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className="rounded-[4px] border border-line px-1.5 py-0.5 font-mono text-[10.5px] leading-4 text-fg-subtle"
              title="Current version — edits must name it to avoid overwriting someone else."
            >
              v{yard.version}
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={<ArchiveRestore />}
              loading={restoring}
              disabled={!canAdmin || restoring}
              title={!canAdmin ? 'Requires the admin role or above' : undefined}
              onClick={restore}
            >
              Restore yard
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 basis-[260px] flex-wrap items-center gap-x-2.5 gap-y-1">
            <YardStatusPill status={yard.status} />
            <span className="text-[12.5px] text-fg-muted">{YARD_STATUS_HINT[yard.status]}</span>
            <span
              className="rounded-[4px] border border-line px-1.5 py-0.5 font-mono text-[10.5px] leading-4 text-fg-subtle"
              title="Current version — edits must name it to avoid overwriting someone else."
            >
              v{yard.version}
            </span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              icon={<Pencil />}
              disabled={!canBuild}
              title={!canBuild ? 'Requires the builder role or above' : 'Rename this yard or rewrite its product brief'}
              onClick={() => setDialog('edit')}
            >
              Edit details
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={yard.status === 'in_dry_dock' ? <Rocket /> : <Wrench />}
              disabled={!canAdmin}
              title={!canAdmin ? 'Requires the admin role or above' : `Move this yard to ${YARD_NEXT[yard.status] ? YARD_STATUS_LABEL[YARD_NEXT[yard.status]!].toLowerCase() : ''}`}
              onClick={() => setDialog('status')}
            >
              {YARD_STATUS_ACTION[yard.status]}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Archive />}
              disabled={!canAdmin}
              title={!canAdmin ? 'Requires the admin role or above' : 'Hide this yard and make it read-only — restorable at any time'}
              onClick={() => setDialog('archive')}
            >
              Archive
            </Button>
          </div>
        </>
      )}

      <EditYardDialog
        open={dialog === 'edit'}
        yard={yard}
        onClose={() => setDialog(null)}
        onSaved={(updated) => {
          setDialog(null);
          onYardChange(updated);
          toast.success(`Saved as v${updated.version}`, 'The yard details were updated and recorded in the logbook.');
          onChanged();
        }}
        onReload={() => {
          setDialog(null);
          onChanged();
        }}
      />
      <YardStatusDialog
        open={dialog === 'status'}
        yard={yard}
        onClose={() => setDialog(null)}
        onUpdated={(updated) => {
          setDialog(null);
          onYardChange(updated);
          toast.success(`Yard moved to ${YARD_STATUS_LABEL[updated.status]}`, YARD_STATUS_HINT[updated.status]);
          onChanged();
        }}
        onConflict={onChanged}
      />
      <ArchiveYardDialog
        open={dialog === 'archive'}
        yard={yard}
        onClose={() => setDialog(null)}
        onArchived={(updated) => {
          setDialog(null);
          onYardChange(updated);
          toast.success('Yard archived', 'It is read-only and hidden from the yards list. Restore it any time.');
          onChanged();
        }}
      />
    </section>
  );
}

function YardStatusPill({ status }: { status: YardStatus }) {
  const tone = YARD_STATUS_TONE[status];
  const cls =
    tone === 'ok'
      ? 'border-ok/45 bg-ok/15 text-ok'
      : tone === 'warn'
        ? 'border-warn/35 bg-warn/10 text-warn'
        : 'border-line bg-white/[0.03] text-fg-muted';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-4',
        cls
      )}
    >
      <Dot tone={tone} />
      {YARD_STATUS_LABEL[status]}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Edit details (OD-30): name + product brief, slug immutable, optimistic concurrency
// ---------------------------------------------------------------------------

interface EditYardDialogProps {
  open: boolean;
  yard: Yard;
  onClose(): void;
  onSaved(yard: Yard): void;
  onReload(): void;
}

function EditYardDialog({ open, yard, onClose, onSaved, onReload }: EditYardDialogProps) {
  const ids = useFieldIds('yard-edit');
  const [name, setName] = useState(yard.name);
  const [brief, setBrief] = useState(yard.productBrief);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; meta?: string } | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(yard.name);
    setBrief(yard.productBrief);
    setNameError(null);
    setError(null);
    setConflict(false);
    setSaving(false);
  }, [open, yard.name, yard.productBrief]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setNameError('Name must be at least 2 characters.');
      return;
    }
    const patch: { name?: string; productBrief?: string } = {};
    if (cleanName !== yard.name) patch.name = cleanName;
    if (brief.trim() !== yard.productBrief) patch.productBrief = brief.trim();
    if (patch.name === undefined && patch.productBrief === undefined) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const { yard: updated } = await api.updateYard(yard.id, yard.version, patch);
      onSaved(updated);
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.status === 409) {
        setConflict(true);
        setError({ message: e2.message, meta: errorMeta(e2) });
      } else if (e2.code === 'validation_failed' || e2.code === 'invalid_request' || e2.code === 'yard_archived') {
        setError({ message: e2.message, meta: errorMeta(e2) });
      } else {
        setError({ message: `${errorTitle(e2)}: ${e2.message}`, meta: errorMeta(e2) });
      }
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Edit yard details"
      description="Rename the yard or rewrite its product brief. The slug is permanent so links never break."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="yard-edit-form" icon={<Check />} loading={saving}>
            {saving ? 'Saving…' : `Save as v${yard.version + 1}`}
          </Button>
        </>
      }
    >
      <form id="yard-edit-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {conflict && (
          <InlineNotice tone="danger" icon={<RefreshCw />}>
            <p className="font-medium text-fg">Someone saved a newer version while you were editing.</p>
            <p className="mt-0.5">{error?.message}</p>
            {error?.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{error.meta}</p>}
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
        {error && !conflict && (
          <InlineNotice tone="danger">
            <p>{error.message}</p>
            {error.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{error.meta}</p>}
          </InlineNotice>
        )}

        <Field label="Name" htmlFor={ids.id} error={nameError ?? undefined}>
          <Input
            id={ids.id}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            maxLength={120}
            aria-invalid={nameError ? true : undefined}
            disabled={saving}
          />
        </Field>

        <Field label="Product brief" htmlFor={`${ids.id}-brief`} hint="What this product is and who it serves" hintPlacement="below">
          <Textarea
            id={`${ids.id}-brief`}
            rows={4}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            maxLength={4000}
            disabled={saving}
          />
        </Field>

        <p className="text-[12px] text-fg-subtle">
          Slug <span className="font-mono text-fg-muted">/{yard.slug}</span> — permanent.
        </p>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Yard status move (OD-29): one legal step at a time, hand-set until layer 6
// ---------------------------------------------------------------------------

interface YardStatusDialogProps {
  open: boolean;
  yard: Yard;
  onClose(): void;
  onUpdated(yard: Yard): void;
  onConflict(): void;
}

function YardStatusDialog({ open, yard, onClose, onUpdated, onConflict }: YardStatusDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; meta?: string } | null>(null);
  const next = YARD_NEXT[yard.status];

  useEffect(() => {
    if (open) {
      setBusy(false);
      setError(null);
    }
  }, [open, yard.status, yard.version]);

  if (!next) return null;
  const from = YARD_STATUS_LABEL[yard.status];
  const to = YARD_STATUS_LABEL[next];

  async function confirm() {
    if (busy || !next) return;
    setBusy(true);
    setError(null);
    try {
      const { yard: updated } = await api.changeYardStatus(yard.id, next, yard.version);
      onUpdated(updated);
    } catch (err) {
      const e = toApiError(err);
      setError({ message: e.message, meta: errorMeta(e) });
      setBusy(false);
      if (e.status === 409) onConflict();
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={YARD_STATUS_ACTION[yard.status]}
      description={
        next === 'refitting'
          ? 'Refitting keeps the yard live while improvements land. Return it to launched when maintenance is done.'
          : next === 'launched' && yard.status === 'refitting'
            ? 'Return the yard to launched once maintenance is done.'
            : 'Launching marks the yard as live for its users. Once launched, a yard can move to refitting and back, but never returns to dry dock.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={<Check />} loading={busy} onClick={confirm}>
            {busy ? 'Moving…' : YARD_STATUS_ACTION[yard.status]}
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        {error && (
          <InlineNotice tone="danger">
            <p>{error.message}</p>
            {error.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{error.meta}</p>}
          </InlineNotice>
        )}
        <p className="flex flex-wrap items-center gap-2 text-[13px] text-fg">
          <YardStatusPill status={yard.status} />
          <span aria-hidden="true" className="text-fg-subtle">
            →
          </span>
          <span className="font-medium">{to}</span>
        </p>
        <p className="rounded-[6px] border border-line bg-ink/40 px-3 py-2.5 text-[12.5px] leading-relaxed text-fg-muted">
          {from} → {to}. Status is set by hand for now — layer 6 deployments will drive launches later. Every move is
          recorded in the Logbook with your name on it.
        </p>
        <p className="text-[12px] text-fg-subtle">Only owners and admins can move a yard between statuses.</p>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Archive (OD-30): never deletes; the yard becomes read-only and restorable
// ---------------------------------------------------------------------------

interface ArchiveYardDialogProps {
  open: boolean;
  yard: Yard;
  onClose(): void;
  onArchived(yard: Yard): void;
}

function ArchiveYardDialog({ open, yard, onClose, onArchived }: ArchiveYardDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; meta?: string } | null>(null);

  useEffect(() => {
    if (open) {
      setBusy(false);
      setError(null);
    }
  }, [open, yard.version]);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { yard: updated } = await api.archiveYard(yard.id, yard.version);
      onArchived(updated);
    } catch (err) {
      const e = toApiError(err);
      setError({ message: e.message, meta: errorMeta(e) });
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Archive “${yard.name}”?`}
      description="The yard and its deliverables become read-only and leave the default yards list. Nothing is deleted."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" icon={<Archive />} loading={busy} onClick={confirm}>
            {busy ? 'Archiving…' : 'Archive yard'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && (
          <InlineNotice tone="danger">
            <p>{error.message}</p>
            {error.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{error.meta}</p>}
          </InlineNotice>
        )}
        <p className="text-[12.5px] leading-relaxed text-fg-muted">
          An owner or admin can restore it at any time, with everything intact. While archived, the yard accepts no
          edits, new deliverables, agent runs or evidence.
        </p>
      </div>
    </Dialog>
  );
}
