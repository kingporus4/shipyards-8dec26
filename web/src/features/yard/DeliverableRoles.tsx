import { useEffect, useRef, useState } from 'react';
import { ClipboardList, FileText, ShieldAlert, X } from 'lucide-react';
import { api, toApiError } from '../../lib/api.ts';
import {
  RUN_STATUS_LABEL,
  asAiRiskReview,
  asAiTestPlan,
  describeContextManifest,
  describeRunAgent,
  errorMeta,
  errorTitle,
  isTerminalRun,
  runErrorLabel,
} from '../../lib/describe.ts';
import { isAbortError, RunWaitTimeoutError, waitForRun } from '../../lib/runs.ts';
import type { Agent, AgentRun } from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Chip } from '../../components/ui/Badge.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';

type RoleMode = 'qa-test-plan' | 'security-risk-review' | 'documentation-draft';

interface RoleSpec {
  mode: RoleMode;
  agentName: string;
  description: string;
  action: string;
  contextLabel: string;
}

const ROLES: RoleSpec[] = [
  {
    mode: 'qa-test-plan',
    agentName: 'QA Engineer',
    description: 'Writes a test plan from the deliverable’s contract and stages.',
    action: 'Write test plan',
    contextLabel: 'Test plan context',
  },
  {
    mode: 'security-risk-review',
    agentName: 'Security Reviewer',
    description: 'Reviews the deliverable for security and delivery risk.',
    action: 'Run risk review',
    contextLabel: 'Risk review context',
  },
  {
    mode: 'documentation-draft',
    agentName: 'Documentation Engineer',
    description: 'Drafts a runbook document; it waits in Approvals before anything is created.',
    action: 'Draft document',
    contextLabel: 'Document draft context',
  },
];

interface DeliverableRolesProps {
  yardId: string;
  deliverableId: string;
  canBuild: boolean;
  agents: Agent[];
  aiAvailable: boolean;
  readOnly: boolean;
  onChanged(): void;
}

export function DeliverableRoles({
  yardId,
  deliverableId,
  canBuild,
  agents,
  aiAvailable,
  readOnly,
  onChanged,
}: DeliverableRolesProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<RoleMode | null>(null);
  const [runs, setRuns] = useState<Partial<Record<RoleMode, AgentRun>>>({});
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  function agentFor(mode: RoleMode): Agent | undefined {
    return agents.find((a) => a.enabled && a.defaultMode === mode);
  }

  async function runRole(spec: RoleSpec) {
    const agent = agentFor(spec.mode);
    if (!canBuild || !aiAvailable || readOnly || !agent || busy) return;
    setBusy(spec.mode);
    setRuns((prev) => ({ ...prev, [spec.mode]: undefined }));
    const controller = new AbortController();
    abortRef.current = controller;
    const setRun = (run: AgentRun) => setRuns((prev) => ({ ...prev, [spec.mode]: run }));
    try {
      const started = await api.startAgentRun(yardId, {
        mode: spec.mode,
        deliverableId,
        agentSlug: agent.slug,
      });
      setRun(started.run);
      const res = await waitForRun(started.run.id, {
        signal: controller.signal,
        onUpdate: (snapshot) => setRun(snapshot.run),
      });
      setRun(res.run);
      if (res.run.status === 'cancelled') {
        toast.info(`${spec.agentName} run cancelled`, 'The run was stopped before it finished; nothing was recorded.');
      } else if (res.run.status === 'failed') {
        const label = runErrorLabel(res.run.errorCode);
        const message = res.run.error ?? 'The agent run did not complete.';
        toast.error(`${spec.agentName} run failed`, label ? `${label}: ${message}` : message);
      } else if (spec.mode === 'qa-test-plan') {
        if (res.evidence) {
          const plan = asAiTestPlan(res.evidence.summary);
          toast.success(
            'Test plan ready',
            `${plan.cases.length} ${plan.cases.length === 1 ? 'case' : 'cases'} recorded as advisory evidence.`
          );
        } else {
          toast.success('Test plan finished', 'No evidence was attached to the run.');
        }
      } else if (spec.mode === 'security-risk-review') {
        if (res.evidence) {
          const review = asAiRiskReview(res.evidence.summary);
          toast.success(
            'Risk review ready',
            `Risk: ${review.risk} · ${review.findings.length} ${review.findings.length === 1 ? 'finding' : 'findings'} recorded as advisory evidence.`
          );
        } else {
          toast.success('Risk review finished', 'No evidence was attached to the run.');
        }
      } else if (res.approval) {
        toast.success(
          'Document draft sent for approval',
          'The draft is waiting in Approvals for a supervisor’s decision before a Document is created.'
        );
      } else {
        toast.success('Document draft finished', 'No approval was attached to the run.');
      }
      onChanged();
    } catch (err) {
      if (isAbortError(err)) return;
      if (err instanceof RunWaitTimeoutError) {
        toast.info(`${spec.agentName} still running`, err.message);
        return;
      }
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(null);
    }
  }

  async function cancelRun(mode: RoleMode) {
    const run = runs[mode];
    if (!run || isTerminalRun(run)) return;
    try {
      const res = await api.cancelAgentRun(run.id);
      setRuns((prev) => ({ ...prev, [mode]: res.run }));
    } catch (err) {
      const e = toApiError(err);
      if (e.code !== 'run_finished') toast.error(errorTitle(e), e.message, errorMeta(e));
    }
  }

  return (
    <section aria-label="Specialist agents" className="border-t border-line pt-5">
      <SectionHeading className="mb-2">Specialist agents</SectionHeading>
      <p className="mb-3 text-[12px] leading-relaxed text-fg-muted">
        QA test plans and security risk reviews are recorded as advisory evidence — they never satisfy the verification
        gate. A document draft waits in Approvals and creates a Document only when a decider approves it.
      </p>

      <div className="grid gap-2.5 sm:grid-cols-3">
        {ROLES.map((spec) => {
          const agent = agentFor(spec.mode);
          const run = runs[spec.mode];
          const running = busy === spec.mode && run && !isTerminalRun(run);
          const disabled = !canBuild || !aiAvailable || readOnly || !agent || busy !== null;
          const title = !aiAvailable
            ? 'AI gateway not configured'
            : !agent
              ? `No ${spec.agentName} agent installed in this Yard`
              : readOnly
                ? 'This deliverable is read-only'
                : !canBuild
                  ? 'Requires the builder role'
                  : undefined;
          const Icon = spec.mode === 'qa-test-plan' ? ClipboardList : spec.mode === 'security-risk-review' ? ShieldAlert : FileText;
          return (
            <article key={spec.mode} className="flex flex-col rounded-[7px] border border-line bg-ink/30 px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Icon className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                <p className="text-[12.5px] font-medium text-fg">{agent?.name ?? spec.agentName}</p>
                {agent && <span className="ml-auto font-mono text-[10.5px] text-fg-subtle">v{agent.version}</span>}
              </div>
              <p className="mt-1.5 flex-1 text-[12px] leading-relaxed text-fg-muted">{spec.description}</p>

              {running ? (
                <div className="mt-3 space-y-1.5">
                  <p role="status" aria-live="polite" className="text-[11.5px] leading-relaxed text-fg-muted">
                    Run {RUN_STATUS_LABEL[run.status].toLowerCase()} — the agent is working outside this request.
                  </p>
                  <Button variant="secondary" size="sm" icon={<X />} onClick={() => cancelRun(spec.mode)}>
                    Cancel run
                  </Button>
                </div>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3 self-start"
                  loading={busy === spec.mode}
                  disabled={disabled}
                  title={title}
                  onClick={() => runRole(spec)}
                >
                  {spec.action}
                </Button>
              )}

              {run && isTerminalRun(run) && run.contextManifest && (
                <p className="mt-2 font-mono text-[10.5px] leading-relaxed text-fg-subtle">
                  {spec.contextLabel}: {describeContextManifest(run.contextManifest)} · {describeRunAgent(run)}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {!canBuild ? (
        <p className="mt-2.5 text-[12px] text-fg-subtle">Running specialist agents requires the builder role.</p>
      ) : (
        <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-fg-subtle">
          <Chip tone="neutral">advisory</Chip>
          Results appear under Linked evidence; document drafts wait in Approvals.
        </p>
      )}
    </section>
  );
}
