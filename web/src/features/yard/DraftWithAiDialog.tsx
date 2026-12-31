import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, ShieldCheck, Sparkles, Square } from 'lucide-react';
import { api, toApiError } from '../../lib/api.ts';
import { errorTitle, isTerminalRun, runErrorLabel, RUN_STATUS_LABEL } from '../../lib/describe.ts';
import { isAbortError, RunWaitTimeoutError, waitForRun } from '../../lib/runs.ts';
import type { Agent, AgentRun } from '../../lib/types.ts';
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
  const [run, setRun] = useState<AgentRun | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const pollRef = useRef<AbortController | null>(null);
  const runRef = useRef<AgentRun | null>(null);

  function updateRun(next: AgentRun | null) {
    runRef.current = next;
    setRun(next);
  }

  function stopPolling() {
    pollRef.current?.abort();
    pollRef.current = null;
  }

  useEffect(() => {
    if (!open) {
      stopPolling();
      const inFlight = runRef.current;
      updateRun(null);
      if (inFlight && !isTerminalRun(inFlight)) {
        // Closing the dialog stops a run that is still in flight, so no approval appears later from a closed dialog.
        void api.cancelAgentRun(inFlight.id).catch(() => undefined);
      }
      setPrompt('');
      setAgentSlug('');
      setPromptError(null);
      setFormError(null);
      setSubmitting(false);
      setCancelling(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      stopPolling();
      const inFlight = runRef.current;
      if (inFlight && !isTerminalRun(inFlight)) {
        void api.cancelAgentRun(inFlight.id).catch(() => undefined);
      }
    };
  }, []);

  const effectiveAgent = agentSlug || enabledAgents[0]?.slug || '';
  const selectedAgent = enabledAgents.find((a) => a.slug === effectiveAgent);
  const canDraft = aiAvailable && enabledAgents.length > 0;
  const activeStatus = run && !isTerminalRun(run) ? run.status : null;
  const busy = submitting || activeStatus !== null || cancelling;

  function handleStartError(err: unknown) {
    const e = toApiError(err);
    if (e.code === 'ai_not_configured') {
      setFormError('The server has no AI gateway configured. Set GEMINI_API_KEY and restart the platform, or create the deliverable manually.');
    } else if (e.status === 429) {
      setFormError('Rate limit reached — wait a moment, then try again.');
    } else {
      setFormError(`${errorTitle(e)}: ${e.message}`);
    }
  }

  function finishRun(done: AgentRun) {
    if (done.status === 'succeeded') {
      toast.success('Draft ready for review', 'An approval request is waiting for a supervisor, admin or owner.');
      onDrafted();
      return;
    }
    if (done.status === 'cancelled') {
      setFormError('The run was cancelled — nothing was proposed.');
      return;
    }
    const label = runErrorLabel(done.errorCode);
    setFormError(`The agent run failed${label ? ` (${label.toLowerCase()})` : ''}: ${done.error ?? 'unknown error'}`);
  }

  async function followRun(started: AgentRun) {
    const controller = new AbortController();
    pollRef.current = controller;
    try {
      const done = await waitForRun(started.id, {
        signal: controller.signal,
        onUpdate: (snapshot) => updateRun(snapshot.run),
      });
      if (pollRef.current === controller) pollRef.current = null;
      updateRun(done.run);
      finishRun(done.run);
    } catch (err) {
      if (pollRef.current === controller) pollRef.current = null;
      if (isAbortError(err)) return;
      if (err instanceof RunWaitTimeoutError) {
        setFormError(err.message);
        return;
      }
      const e = toApiError(err);
      setFormError(`${errorTitle(e)}: ${e.message}`);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || submitting || activeStatus !== null || !canDraft) return;
    const clean = prompt.trim();
    if (clean.length < 3) {
      setPromptError('Describe what the deliverable should cover — a sentence or two is enough.');
      return;
    }
    setPromptError(null);
    setFormError(null);
    setSubmitting(true);
    updateRun(null);
    let started: AgentRun;
    try {
      const res = await api.startAgentRun(yardId, {
        mode: 'draft-deliverable',
        prompt: clean,
        ...(effectiveAgent ? { agentSlug: effectiveAgent } : {}),
      });
      started = res.run;
    } catch (err) {
      setSubmitting(false);
      handleStartError(err);
      return;
    }
    setSubmitting(false);
    updateRun(started);
    if (isTerminalRun(started)) {
      finishRun(started);
      return;
    }
    await followRun(started);
  }

  async function cancelRun() {
    if (!run || cancelling || isTerminalRun(run)) return;
    setCancelling(true);
    try {
      const res = await api.cancelAgentRun(run.id);
      stopPolling();
      setCancelling(false);
      updateRun(res.run);
      finishRun(res.run);
    } catch (err) {
      setCancelling(false);
      const e = toApiError(err);
      // A run that finished on its own is picked up by the poll that is still running.
      if (e.code !== 'run_finished') setFormError(`${errorTitle(e)}: ${e.message}`);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Draft a deliverable with AI"
      description="Describe the outcome you want. The agent proposes a title, a contract and stages — it never lands in the yard on its own."
      footer={
        activeStatus !== null ? (
          <>
            <span className="mr-auto inline-flex items-center gap-2 text-[12px] text-fg-subtle" role="status" aria-live="polite">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Run status: <span className="font-medium text-fg-muted">{RUN_STATUS_LABEL[activeStatus]}</span>
            </span>
            <Button variant="danger" icon={<Square />} onClick={cancelRun} loading={cancelling}>
              Cancel run
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            {canDraft ? (
              <Button variant="primary" type="submit" form="draft-ai-form" icon={<Sparkles />} loading={submitting}>
                {submitting ? 'Starting…' : 'Draft deliverable'}
              </Button>
            ) : (
              <Button variant="primary" onClick={onCreateManually} disabled={submitting}>
                Create manually instead
              </Button>
            )}
          </>
        )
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
            No drafting agent is installed in this Yard right now. Install one in the Agents tab, or create the
            deliverable manually instead.
          </InlineNotice>
        )}
        {activeStatus !== null && (
          <InlineNotice tone="neutral" icon={<Loader2 className="animate-spin" />}>
            <p className="font-medium text-fg">
              {activeStatus === 'queued' ? 'Run queued' : 'Run running'}
            </p>
            <p className="mt-0.5">
              {activeStatus === 'queued'
                ? 'The run is waiting for the agent worker to pick it up. Closing this dialog or choosing Cancel run stops it.'
                : 'The agent is working outside this request. You can keep this dialog open, close it, or cancel the run — nothing lands until a supervisor approves.'}
            </p>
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
            disabled={busy || !canDraft}
          />
        </Field>

        <Field
          label="Agent"
          htmlFor="draft-agent"
          hint={selectedAgent ? `${selectedAgent.kind} agent · v${selectedAgent.version} · installed in this Yard` : undefined}
        >
          <Select
            id="draft-agent"
            value={effectiveAgent}
            onChange={(e) => setAgentSlug(e.target.value)}
            disabled={busy || !canDraft}
          >
            {enabledAgents.length === 0 ? (
              <option value="">No drafting agent available</option>
            ) : (
              enabledAgents.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name} — {a.kind} · v{a.version}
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
