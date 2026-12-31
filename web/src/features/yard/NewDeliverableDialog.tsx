import { useEffect, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { api, toApiError } from '../../lib/api.ts';
import { errorMeta } from '../../lib/describe.ts';
import type { Deliverable } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button, IconButton } from '../../components/ui/Button.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Textarea } from '../../components/ui/Field.tsx';
import { InlineNotice } from '../../components/ui/States.tsx';

interface NewDeliverableDialogProps {
  open: boolean;
  onClose(): void;
  yardId: string;
  onCreated(deliverable: Deliverable): void;
}

const DEFAULT_STAGES = ['Scope confirmed', 'Implementation', 'Checks pass'];

export function NewDeliverableDialog({ open, onClose, yardId, onCreated }: NewDeliverableDialogProps) {
  const { session } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [domainConstraint, setDomainConstraint] = useState('');
  const [architecturalBoundary, setArchitecturalBoundary] = useState('');
  const [definitionOfDone, setDefinitionOfDone] = useState('');
  const [stages, setStages] = useState<string[]>(DEFAULT_STAGES);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [contractErrors, setContractErrors] = useState<{
    domainConstraint?: string;
    architecturalBoundary?: string;
    definitionOfDone?: string;
  }>({});
  const [formError, setFormError] = useState<{ message: string; meta?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setTitle('');
      setDomainConstraint('');
      setArchitecturalBoundary('');
      setDefinitionOfDone('');
      setStages(DEFAULT_STAGES);
      setTitleError(null);
      setContractErrors({});
      setFormError(null);
      setSubmitting(false);
    }
  }, [open]);

  function updateStage(index: number, value: string) {
    setStages((list) => list.map((s, i) => (i === index ? value : s)));
  }

  function removeStage(index: number) {
    setStages((list) => list.filter((_, i) => i !== index));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || submitting) return;
    const cleanTitle = title.trim();
    const contract = {
      domainConstraint: domainConstraint.trim(),
      architecturalBoundary: architecturalBoundary.trim(),
      definitionOfDone: definitionOfDone.trim(),
    };
    const nextContractErrors: typeof contractErrors = {};
    if (!contract.domainConstraint) nextContractErrors.domainConstraint = 'Required.';
    if (!contract.architecturalBoundary) nextContractErrors.architecturalBoundary = 'Required.';
    if (!contract.definitionOfDone) nextContractErrors.definitionOfDone = 'Required.';

    const badTitle = cleanTitle.length < 2;
    setTitleError(badTitle ? 'Give the deliverable a title of at least 2 characters.' : null);
    setContractErrors(nextContractErrors);
    if (badTitle || Object.keys(nextContractErrors).length > 0) return;

    setFormError(null);
    setSubmitting(true);

    const stageInputs = stages.map((s) => s.trim()).filter(Boolean).map((t) => ({ title: t }));

    try {
      const { deliverable } = await api.createDeliverable(yardId, {
        title: cleanTitle,
        contract,
        ...(stageInputs.length > 0 ? { stages: stageInputs } : {}),
      });
      toast.success('Deliverable created', `“${deliverable.title}” is scoped at v${deliverable.version}.`);
      onCreated(deliverable);
    } catch (err) {
      const apiErr = toApiError(err);
      setFormError({ message: apiErr.message, meta: errorMeta(apiErr) });
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="New deliverable"
      description="One shippable unit of work. All three contract fields are required to keep scope honest; stages track build progress."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="new-deliverable-form" loading={submitting}>
            {submitting ? 'Creating…' : 'Create deliverable'}
          </Button>
        </>
      }
    >
      <form id="new-deliverable-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && (
          <InlineNotice tone="danger">
            <p>{formError.message}</p>
            {formError.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{formError.meta}</p>}
          </InlineNotice>
        )}

        <Field label="Title" htmlFor="deliverable-title" error={titleError ?? undefined}>
          <Input
            id="deliverable-title"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tenant-aware authentication"
            maxLength={200}
            aria-invalid={titleError ? true : undefined}
            disabled={submitting}
          />
        </Field>

        <div>
          <p className="mono-label mb-2 text-fg-subtle">Contract · all three required</p>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field
              label="Domain constraint"
              htmlFor="deliverable-domain"
              hint="Business rules"
              hintPlacement="below"
              error={contractErrors.domainConstraint}
            >
              <Textarea
                id="deliverable-domain"
                rows={3}
                value={domainConstraint}
                onChange={(e) => {
                  setDomainConstraint(e.target.value);
                  if (contractErrors.domainConstraint) setContractErrors((c) => ({ ...c, domainConstraint: undefined }));
                }}
                placeholder="What the domain allows and forbids"
                maxLength={2000}
                aria-invalid={contractErrors.domainConstraint ? true : undefined}
                disabled={submitting}
              />
            </Field>
            <Field
              label="Architectural boundary"
              htmlFor="deliverable-arch"
              hint="Where it lives"
              hintPlacement="below"
              error={contractErrors.architecturalBoundary}
            >
              <Textarea
                id="deliverable-arch"
                rows={3}
                value={architecturalBoundary}
                onChange={(e) => {
                  setArchitecturalBoundary(e.target.value);
                  if (contractErrors.architecturalBoundary) {
                    setContractErrors((c) => ({ ...c, architecturalBoundary: undefined }));
                  }
                }}
                placeholder="What this touches — and what it must not"
                maxLength={2000}
                aria-invalid={contractErrors.architecturalBoundary ? true : undefined}
                disabled={submitting}
              />
            </Field>
            <Field
              label="Definition of done"
              htmlFor="deliverable-dod"
              hint="How we know"
              hintPlacement="below"
              error={contractErrors.definitionOfDone}
            >
              <Textarea
                id="deliverable-dod"
                rows={3}
                value={definitionOfDone}
                onChange={(e) => {
                  setDefinitionOfDone(e.target.value);
                  if (contractErrors.definitionOfDone) setContractErrors((c) => ({ ...c, definitionOfDone: undefined }));
                }}
                placeholder="The observable result that means it is finished"
                maxLength={2000}
                aria-invalid={contractErrors.definitionOfDone ? true : undefined}
                disabled={submitting}
              />
            </Field>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="mono-label text-fg-subtle">Stages</p>
            <Button
              variant="ghost"
              size="sm"
              icon={<Plus />}
              disabled={submitting || stages.length >= 30}
              onClick={() => setStages((list) => [...list, ''])}
            >
              Add stage
            </Button>
          </div>
          {stages.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">
              No stages — the deliverable will be created without a checklist. You can add one above.
            </p>
          ) : (
            <ol className="space-y-1.5">
              {stages.map((s, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-right font-mono text-[10.5px] text-fg-subtle">{i + 1}</span>
                  <Input
                    value={s}
                    onChange={(e) => updateStage(i, e.target.value)}
                    placeholder="Stage title"
                    maxLength={200}
                    aria-label={`Stage ${i + 1}`}
                    disabled={submitting}
                  />
                  <IconButton
                    label={`Remove stage ${i + 1}`}
                    onClick={() => removeStage(i)}
                    disabled={submitting}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}
        </div>
      </form>
    </Dialog>
  );
}
