import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import { isValidSlug, suggestSlug } from '../../lib/format.ts';
import type { Yard } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Input, Textarea } from '../../components/ui/Field.tsx';
import { InlineNotice } from '../../components/ui/States.tsx';

interface Props {
  open: boolean;
  onClose(): void;
  orgId: string;
  onCreated(yard: Yard): void;
}

export function NewYardDialog({ open, onClose, orgId, onCreated }: Props) {
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [brief, setBrief] = useState('');
  const [errors, setErrors] = useState<{ name?: string; slug?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setName('');
      setSlug('');
      setSlugTouched(false);
      setBrief('');
      setErrors({});
      setSubmitting(false);
    }
  }, [open]);

  const effectiveSlug = slugTouched ? slug : suggestSlug(name);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session) return;
    const next: typeof errors = {};
    const cleanName = name.trim();
    if (cleanName.length < 2) next.name = 'Use at least 2 characters.';
    if (effectiveSlug && !isValidSlug(effectiveSlug)) next.slug = 'Use 3–48 lowercase letters, numbers and single hyphens.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const body: { name: string; slug?: string; productBrief?: string } = { name: cleanName };
      if (effectiveSlug) body.slug = effectiveSlug;
      if (brief.trim()) body.productBrief = brief.trim();
      const { yard } = await api.createYard(session.token, orgId, body);
      onCreated(yard);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'slug_taken') {
        setErrors({ slug: 'That slug is already used in this organization.' });
      } else if (err instanceof ApiError && err.code === 'validation_failed') {
        setErrors({ form: err.message });
      } else {
        setErrors({ form: errorMessage(err) });
      }
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Open a new yard"
      description="A yard is one product under construction. You can add its deliverables next."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="new-yard-form" loading={submitting}>
            {submitting ? 'Opening…' : 'Create yard'}
          </Button>
        </>
      }
    >
      <form id="new-yard-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {errors.form && <InlineNotice tone="danger">{errors.form}</InlineNotice>}

        <Field label="Yard name" htmlFor="yard-name" error={errors.name}>
          <Input
            id="yard-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="PropPulse AI"
            aria-invalid={errors.name ? true : undefined}
            disabled={submitting}
          />
        </Field>

        <Field label="URL slug" htmlFor="yard-slug" hint="derived from the name" error={errors.slug}>
          <Input
            id="yard-slug"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
            }}
            placeholder="proppulse-ai"
            className="font-mono text-[12.5px]"
            aria-invalid={errors.slug ? true : undefined}
            disabled={submitting}
          />
        </Field>

        <Field label="Product brief" htmlFor="yard-brief" optional hint="what the product is for">
          <Textarea
            id="yard-brief"
            rows={3}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="A short description of what this product does and who it serves."
            disabled={submitting}
          />
        </Field>
      </form>
    </Dialog>
  );
}
