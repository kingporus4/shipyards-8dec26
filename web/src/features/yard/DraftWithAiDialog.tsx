import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ShieldCheck, Sparkles } from 'lucide-react';
import { api, toApiError } from '../../lib/api.ts';
import { errorTitle } from '../../lib/describe.ts';
import type { Agent } from '../../lib/types.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { Field, Select, Textarea } from '../../components/ui/Field.tsx';
import { InlineNotice } from '../../components/ui/States.tsx';

interface DraftWithAiDialogProps {
  open: boolean;
  onClose(): void;
  yardId: string;
  /** Agents whose default mode is draft-deliverable. */
  agents: Agent[];
  aiAvailable: boolean;
  onDrafted(): void;
  onCreateManually(): void;
}

export function DraftWithAiDialog({
  open,
  onClose,
  yardId,
  agents,
  aiAvailable,
  onDrafted,
  onCreateManually,
}: DraftWithAiDialogProps) {
  const { session } = useAuth();
  const toast = useToast();
  const enabledAgents = agents.filter((a) => a.enabled);
  const [prompt, setPrompt] = useState('');
  const [agentSlug, setAgentSlug] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setPrompt('');
      setAgentSlug('');
      setPromptError(null);
      setFormError(null);
      setSubmitting(false);
    }
  }, [open]);

  const effectiveAgent = agentSlug || enabledAgents[0]?.slug || '';
  const selectedAgent = enabledAgents.find((a) => a.slug === effectiveAgent);
  const canDraft = aiAvailable && enabledAgents.length > 0;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || submitting || !canDraft) return;
    const clean = prompt.trim();
    if (clean.length < 3) {
      setPromptError('Describe what the deliverable should cover — a sentence or two is enough.');
      return;
    }
    setPromptError(null);
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await api.startAgentRun(session.token, yardId, {
        mode: 'draft-deliverable',
        prompt: clean,
        ...(effectiveAgent ? { agentSlug: effectiveAgent } : {}),
      });
      if (res.run.status === 'failed') {
        setFormError(`The agent run failed: ${res.run.error ?? 'unknown error'}`);
        setSubmitting(false);
        return;
      }
      toast.success('Draft ready for review', 'An approval request is waiting for a supervisor, admin or owner.');
      onDrafted();
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.code === 'ai_not_configured') {
        setFormError('The server has no AI gateway configured. Set GEMINI_API_KEY and restart the platform, or create the deliverable manually.');
      } else if (e2.status === 429) {
        setFormError('Rate limit reached — wait a moment, then try again.');
      } else {
        setFormError(`${errorTitle(e2)}: ${e2.message}`);
      }
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Draft a deliverable with AI"
      description="Describe the outcome you want. The agent proposes a title, a contract and stages — it never lands in the yard on its own."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          {canDraft ? (
            <Button variant="primary" type="submit" form="draft-ai-form" icon={<Sparkles />} loading={submitting}>
              {submitting ? 'Drafting…' : 'Draft deliverable'}
            </Button>
          ) : (
            <Button variant="primary" onClick={onCreateManually} disabled={submitting}>
              Create manually instead
            </Button>
          )}
        </>
      }
    >
      <form id="draft-ai-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {!aiAvailable && (
          <InlineNotice tone="warn" icon={<AlertTriangle />}>
            <p className="font-medium text-fg">AI gateway not configured</p>
            <p className="mt-0.5">
              The platform server has no <span className="font-mono text-[11.5px]">GEMINI_API_KEY</span>, so agent runs cannot
              start. You can still scope the deliverable yourself.
            </p>
          </InlineNotice>
        )}
        {aiAvailable && enabledAgents.length === 0 && (
          <InlineNotice tone="warn" icon={<AlertTriangle />}>
            No drafting agent is enabled on this platform right now. Create the deliverable manually instead.
          </InlineNotice>
        )}
        {formError && (
          <InlineNotice tone="danger" icon={<AlertTriangle />}>
            {formError}
          </InlineNotice>
        )}

        <Field
          label="What should the agent draft?"
          htmlFor="draft-prompt"
          error={promptError ?? undefined}
          hint="plain words are fine"
        >
          <Textarea
            id="draft-prompt"
            autoFocus
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. A tenant-aware sign-in flow: email + password, sessions that expire, and a test for the expired-session path."
            maxLength={4000}
            aria-invalid={promptError ? true : undefined}
            disabled={submitting || !canDraft}
          />
        </Field>

        <Field label="Agent" htmlFor="draft-agent" hint={selectedAgent ? `${selectedAgent.kind} agent` : undefined}>
          <Select
            id="draft-agent"
            value={effectiveAgent}
            onChange={(e) => setAgentSlug(e.target.value)}
            disabled={submitting || !canDraft}
          >
            {enabledAgents.length === 0 ? (
              <option value="">No drafting agent available</option>
            ) : (
              enabledAgents.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name} — {a.kind}
                </option>
              ))
            )}
          </Select>
        </Field>
        {selectedAgent && selectedAgent.capabilities.length > 0 && (
          <p className="-mt-2 font-mono text-[10.5px] leading-relaxed text-fg-subtle">
            {selectedAgent.capabilities.join(' · ')}
          </p>
        )}

        <InlineNotice icon={<ShieldCheck />}>
          Agent drafts never land directly. The proposal becomes an approval request; a supervisor, admin or owner approves it
          before the deliverable is created.
        </InlineNotice>
      </form>
    </Dialog>
  );
}
