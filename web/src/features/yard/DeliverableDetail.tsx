import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { api, toApiError, type UpdateDeliverableInput } from '../../lib/api.ts';
import {
  CONTRACT_FIELD_LABELS,
  REVIEW_STATE_LABEL,
  REVIEW_STATE_TONE,
  STATUS_HINT,
  STATUS_LABEL,
  asAiAudit,
  describeContextManifest,
  describeRunAgent,
  errorMeta,
  errorTitle,
  gateStateFor,
  isTerminalRun,
  missingContractFields,
  runErrorLabel,
  RUN_STATUS_LABEL,
} from '../../lib/describe.ts';
import { formatDate, formatDateTime, relativeTime } from '../../lib/format.ts';
import { isAbortError, RunWaitTimeoutError, waitForRun } from '../../lib/runs.ts';
import {
  DELIVERABLE_STATUSES,
  NEXT_STATUS,
  type Agent,
  type AgentEvaluation,
  type AgentRun,
  type Deliverable,
  type DeliverableStatus,
  type DependencyRef,
  type Evidence,
  type Member,
  type Stage,
} from '../../lib/types.ts';
import { useToast } from '../../state/toast.tsx';
import { Button, IconButton } from '../../components/ui/Button.tsx';
import { Chip, StatusBadge } from '../../components/ui/Badge.tsx';
import { Field, Input, Select, Textarea, useFieldIds } from '../../components/ui/Field.tsx';
import { InlineNotice } from '../../components/ui/States.tsx';
import { SectionHeading } from '../../components/ui/SectionHeading.tsx';
import { cn } from '../../components/ui/cn.ts';
import { EvidenceCard } from './EvidenceCard.tsx';
import { DeliverableRoles } from './DeliverableRoles.tsx';

const MAX_STAGES = 30;

interface DeliverableDetailProps {
  yardId: string;
  deliverable: Deliverable;
  evidence: Evidence[];
  canBuild: boolean;
  agents: Agent[];
  aiAvailable: boolean;
  members: Member[];
  yardDeliverables: Deliverable[];
  yardArchived: boolean;
  onLocalChange(updated: Deliverable): void;
  onChanged(): void;
}

type StageFocusTarget = { kind: 'input' | 'up' | 'down' | 'remove' | 'add'; stageId?: string };

export function DeliverableDetail({
  yardId,
  deliverable: d,
  evidence,
  canBuild,
  agents,
  aiAvailable,
  members,
  yardDeliverables,
  yardArchived,
  onLocalChange,
  onChanged,
}: DeliverableDetailProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editingStages, setEditingStages] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [newStageTitle, setNewStageTitle] = useState('');
  const [depError, setDepError] = useState<string | null>(null);
  const [depTarget, setDepTarget] = useState('');
  const [auditRun, setAuditRun] = useState<AgentRun | null>(null);
  const [auditEvaluation, setAuditEvaluation] = useState<AgentEvaluation | null>(null);
  const auditAbortRef = useRef<AbortController | null>(null);
  const [transitionRun, setTransitionRun] = useState<AgentRun | null>(null);
  const transitionAbortRef = useRef<AbortController | null>(null);
  const primaryActionRef = useRef<HTMLButtonElement | null>(null);
  const auditActionRef = useRef<HTMLButtonElement | null>(null);
  const verifyActionRef = useRef<HTMLButtonElement | null>(null);
  const gateHeadingRef = useRef<HTMLParagraphElement | null>(null);
  const verifiedBannerRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<DeliverableStatus | null>(null);
  const addStageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingStageFocusRef = useRef<StageFocusTarget | null>(null);

  const next = NEXT_STATUS[d.status];
  const gate = gateStateFor(d, evidence);
  const missingFields = missingContractFields(d.contract);
  const isVerified = d.status === 'verified';
  const isArchived = d.archivedAt !== null;
  const readOnly = isArchived || yardArchived;
  const frozen = isVerified || readOnly;
  const canEditContract = canBuild && !readOnly && !isVerified;
  const canEditStages = canBuild && !frozen;
  const canToggleStage = canBuild && !frozen;
  const canEditOwner = canBuild && !readOnly;
  const canEditDeps = canBuild && !readOnly && !isVerified;
  const auditAgent = agents.find((a) => a.enabled && a.defaultMode === 'audit-deliverable');
  const canAudit = canBuild && aiAvailable && Boolean(auditAgent) && !readOnly;
  const transitionAgent = agents.find((a) => a.enabled && a.defaultMode === 'transition-deliverable');
  const canPropose = canBuild && aiAvailable && Boolean(transitionAgent) && !readOnly && !isVerified;
  const linked = evidence
    .filter((e) => e.deliverableId === d.id)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const stagesDone = d.stages.filter((s) => s.completed).length;
  const blockedLabel = d.blockedBy.map((b) => `${b.title} (${STATUS_LABEL[b.status]})`).join(', ');
  const ownerInMembers = d.owner ? members.some((m) => m.userId === d.owner!.userId) : true;
  const depCandidates = yardDeliverables.filter(
    (x) => x.id !== d.id && x.archivedAt === null && !d.dependsOn.some((dep) => dep.id === x.id)
  );

  useEffect(
    () => () => {
      auditAbortRef.current?.abort();
      transitionAbortRef.current?.abort();
    },
    []
  );

  useEffect(() => {
    if (d.status === 'verified' && editing) setEditing(false);
  }, [d.status, editing]);

  useEffect(() => {
    if ((d.status === 'verified' || d.archivedAt !== null) && editingStages) setEditingStages(false);
  }, [d.status, d.archivedAt, editingStages]);

  useEffect(() => {
    if (pendingFocusRef.current !== d.status || busy !== null) return;
    pendingFocusRef.current = null;
    const target =
      next === null
        ? verifiedBannerRef.current
        : next === 'verified'
          ? gate.satisfied && canBuild
            ? verifyActionRef.current
            : canAudit
              ? auditActionRef.current
              : gateHeadingRef.current
          : canBuild
            ? primaryActionRef.current
            : null;
    target?.focus();
  }, [d.status, busy, next, gate.satisfied, canBuild, canAudit]);

  // After a stage edit, return focus to the control that changed (or the nearest sane fallback).
  useEffect(() => {
    if (busy !== null) return;
    const pending = pendingStageFocusRef.current;
    if (!pending) return;
    pendingStageFocusRef.current = null;
    if (pending.kind === 'add') {
      addStageInputRef.current?.focus();
      return;
    }
    const byId = (part: string) =>
      pending.stageId ? document.getElementById(`stage-${part}-${pending.stageId}`) : null;
    const primary = pending.kind === 'input' ? byId('input') : byId(pending.kind);
    if (primary instanceof HTMLElement && !(primary as HTMLButtonElement).disabled && primary.offsetParent !== null) {
      primary.focus();
      return;
    }
    const input = byId('input');
    if (input instanceof HTMLElement && input.offsetParent !== null) input.focus();
    else addStageInputRef.current?.focus();
  }, [d, busy]);

  function handleStageError(err: unknown) {
    const e = toApiError(err);
    setStageError(`${e.message} (${errorMeta(e)})`);
    toast.error(errorTitle(e), e.message, errorMeta(e));
    if (e.status === 409 || e.code === 'deliverable_frozen' || e.code === 'deliverable_archived' || e.code === 'yard_archived') {
      onChanged();
    }
  }

  async function advance(to: DeliverableStatus) {
    if (busy) return;
    setBusy('status');
    try {
      const { deliverable: updated } = await api.changeDeliverableStatus(d.id, to, d.version);
      pendingFocusRef.current = updated.status;
      onLocalChange(updated);
      if (to === 'verified') toast.success('Deliverable verified', 'Evidence is on record and the gate is closed.');
      else toast.success(`Moved to ${STATUS_LABEL[to]}`, STATUS_HINT[to]);
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'evidence_required') {
        toast.error('Evidence required', e.message, errorMeta(e));
      } else if (e.code === 'stages_incomplete') {
        toast.error('Stages incomplete', e.message, errorMeta(e));
      } else if (e.code === 'contract_incomplete') {
        toast.error('Contract incomplete', e.message, errorMeta(e));
      } else if (e.code === 'deliverable_frozen') {
        toast.error('Deliverable frozen', e.message, errorMeta(e));
      } else if (e.status === 409) {
        toast.error(errorTitle(e), e.message, errorMeta(e));
      } else if (e.code === 'invalid_transition') {
        toast.error('That move is not allowed', e.message, errorMeta(e));
      } else {
        toast.error(errorTitle(e), e.message, errorMeta(e));
      }
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function runAudit() {
    if (!canAudit || busy) return;
    setBusy('audit');
    setAuditRun(null);
    setAuditEvaluation(null);
    const controller = new AbortController();
    auditAbortRef.current = controller;
    try {
      // The run is queued and executed outside this request (OD-41); poll until it is final.
      const started = await api.startAgentRun(yardId, {
        mode: 'audit-deliverable',
        deliverableId: d.id,
        agentSlug: auditAgent?.slug,
      });
      setAuditRun(started.run);
      const res = await waitForRun(started.run.id, {
        signal: controller.signal,
        onUpdate: (snapshot) => setAuditRun(snapshot.run),
      });
      setAuditRun(res.run);
      setAuditEvaluation(res.evaluation ?? null);
      if (res.run.status === 'cancelled') {
        toast.info('Audit cancelled', 'The run was stopped before it finished; nothing was recorded.');
      } else if (res.run.status === 'failed') {
        const label = runErrorLabel(res.run.errorCode);
        const message = res.run.error ?? 'The agent run did not complete.';
        toast.error('Audit run failed', label ? `${label}: ${message}` : message);
      } else if (res.evidence) {
        const audit = asAiAudit(res.evidence.summary);
        if (audit.verdict === 'pass') {
          toast.success('Audit passed', 'Passing evidence is linked — this deliverable can now be verified.');
        } else {
          toast.info('Audit found gaps', 'Review the gaps in the linked evidence, close them, then run another audit.');
        }
      } else {
        toast.success('Audit finished', 'No evidence was attached to the run.');
      }
      onChanged();
    } catch (err) {
      if (isAbortError(err)) return;
      if (err instanceof RunWaitTimeoutError) {
        toast.info('Audit still running', err.message);
        return;
      }
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      if (auditAbortRef.current === controller) auditAbortRef.current = null;
      setBusy(null);
    }
  }

  async function cancelAudit() {
    if (!auditRun || isTerminalRun(auditRun)) return;
    try {
      const res = await api.cancelAgentRun(auditRun.id);
      setAuditRun(res.run);
    } catch (err) {
      const e = toApiError(err);
      // run_finished means the poll already has (or is about to fetch) the terminal state.
      if (e.code !== 'run_finished') toast.error(errorTitle(e), e.message, errorMeta(e));
    }
  }

  async function proposeTransition() {
    if (!canPropose || busy || next === null) return;
    setBusy('transition');
    setTransitionRun(null);
    const controller = new AbortController();
    transitionAbortRef.current = controller;
    const target = STATUS_LABEL[next];
    try {
      // The proposal only waits in Approvals; the deliverable moves when a decider approves it.
      const started = await api.startAgentRun(yardId, {
        mode: 'transition-deliverable',
        deliverableId: d.id,
        agentSlug: transitionAgent?.slug,
      });
      setTransitionRun(started.run);
      const res = await waitForRun(started.run.id, {
        signal: controller.signal,
        onUpdate: (snapshot) => setTransitionRun(snapshot.run),
      });
      setTransitionRun(res.run);
      if (res.run.status === 'cancelled') {
        toast.info('Proposal cancelled', 'The run was stopped before it finished; nothing was proposed.');
      } else if (res.run.status === 'failed') {
        const label = runErrorLabel(res.run.errorCode);
        const message = res.run.error ?? 'The agent run did not complete.';
        toast.error('Proposal run failed', label ? `${label}: ${message}` : message);
      } else if (res.approval) {
        toast.success(
          'Proposal sent for approval',
          `Moving to ${target} is waiting in Approvals for a supervisor’s decision.`
        );
      } else {
        toast.success('Proposal finished', 'No approval was attached to the run.');
      }
      onChanged();
    } catch (err) {
      if (isAbortError(err)) return;
      if (err instanceof RunWaitTimeoutError) {
        toast.info('Proposal still running', err.message);
        return;
      }
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      if (transitionAbortRef.current === controller) transitionAbortRef.current = null;
      setBusy(null);
    }
  }

  async function cancelProposal() {
    if (!transitionRun || isTerminalRun(transitionRun)) return;
    try {
      const res = await api.cancelAgentRun(transitionRun.id);
      setTransitionRun(res.run);
    } catch (err) {
      const e = toApiError(err);
      if (e.code !== 'run_finished') toast.error(errorTitle(e), e.message, errorMeta(e));
    }
  }

  async function toggleStage(stage: Stage) {
    if (!canToggleStage || busy) return;
    setBusy(stage.id);
    setStageError(null);
    try {
      const { stage: updatedStage } = await api.setStageCompleted(stage.id, !stage.completed);
      const updated: Deliverable = {
        ...d,
        stages: d.stages.map((s) => (s.id === updatedStage.id ? updatedStage : s)),
      };
      onLocalChange(updated);
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      setStageError(`${e.message} (${errorMeta(e)})`);
      toast.error(errorTitle(e), e.message, errorMeta(e));
    } finally {
      setBusy(null);
    }
  }

  async function archive() {
    if (busy) return;
    setBusy('archive');
    try {
      await api.archiveDeliverable(d.id, d.version);
      toast.success('Deliverable archived', 'It is read-only and listed under Archived deliverables. Restore it any time.');
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409 || e.code === 'deliverable_archived') onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (busy) return;
    setBusy('restore');
    try {
      await api.restoreDeliverable(d.id, d.version);
      toast.success('Deliverable restored', 'It is active again and accepts edits.');
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409 || e.code === 'deliverable_archived') onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function changeOwner(value: string) {
    if (!canEditOwner || busy) return;
    const ownerUserId = value === '' ? null : value;
    setBusy('owner');
    try {
      const { deliverable: updated } = await api.setDeliverableOwner(d.id, d.version, ownerUserId);
      onLocalChange(updated);
      toast.success(
        ownerUserId ? 'Owner assigned' : 'Owner cleared',
        ownerUserId
          ? 'Recorded in the logbook. Responsibility only — it grants no permissions.'
          : 'This deliverable is now unassigned.'
      );
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function addDep() {
    if (!depTarget || !canEditDeps || busy) return;
    setBusy('dep-add');
    setDepError(null);
    try {
      const { deliverable: updated } = await api.addDependency(d.id, d.version, depTarget);
      onLocalChange(updated);
      setDepTarget('');
      toast.success('Dependency added', 'Recorded in the logbook.');
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      setDepError(e.code === 'dependency_cycle' ? e.message : `${errorTitle(e)}: ${e.message}`);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function removeDep(dep: DependencyRef) {
    if (!canEditDeps || busy) return;
    setBusy(`dep:${dep.id}`);
    setDepError(null);
    try {
      const { deliverable: updated } = await api.removeDependency(d.id, dep.id, d.version);
      onLocalChange(updated);
      toast.success('Dependency removed', `${d.title} no longer depends on ${dep.title}.`);
      onChanged();
    } catch (err) {
      const e = toApiError(err);
      setDepError(`${errorTitle(e)}: ${e.message}`);
      toast.error(errorTitle(e), e.message, errorMeta(e));
      if (e.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function addStageFromForm(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    const title = newStageTitle.trim();
    if (!canEditStages || busy) return;
    if (title.length === 0) {
      addStageInputRef.current?.focus();
      return;
    }
    if (d.stages.length >= MAX_STAGES) {
      setStageError(`A deliverable can hold at most ${MAX_STAGES} stages.`);
      return;
    }
    setBusy('stage-add');
    setStageError(null);
    try {
      const { deliverable: updated } = await api.addStage(d.id, d.version, title);
      setNewStageTitle('');
      const added = updated.stages[updated.stages.length - 1];
      pendingStageFocusRef.current = added ? { kind: 'input', stageId: added.id } : { kind: 'add' };
      onLocalChange(updated);
      onChanged();
    } catch (err) {
      handleStageError(err);
    } finally {
      setBusy(null);
    }
  }

  async function renameStage(stageId: string, title: string): Promise<boolean> {
    const stage = d.stages.find((s) => s.id === stageId);
    const clean = title.trim();
    if (!stage || clean.length === 0 || clean === stage.title) return false;
    if (clean.length > 200) {
      setStageError('Stage titles are limited to 200 characters.');
      return false;
    }
    if (busy) return false;
    setBusy(`stage:${stageId}`);
    setStageError(null);
    try {
      const { deliverable: updated } = await api.renameStage(d.id, stageId, d.version, clean);
      onLocalChange(updated);
      onChanged();
      return true;
    } catch (err) {
      handleStageError(err);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function moveStage(stageId: string, dir: -1 | 1) {
    if (!canEditStages || busy) return;
    const index = d.stages.findIndex((s) => s.id === stageId);
    const targetIndex = index + dir;
    if (index < 0 || targetIndex < 0 || targetIndex >= d.stages.length) return;
    const ids = d.stages.map((s) => s.id);
    [ids[index], ids[targetIndex]] = [ids[targetIndex]!, ids[index]!];
    setBusy(`stage:${stageId}`);
    setStageError(null);
    try {
      const { deliverable: updated } = await api.reorderStages(d.id, d.version, ids);
      pendingStageFocusRef.current = { kind: dir === -1 ? 'up' : 'down', stageId };
      onLocalChange(updated);
      onChanged();
    } catch (err) {
      handleStageError(err);
    } finally {
      setBusy(null);
    }
  }

  async function deleteStage(stage: Stage) {
    if (!canEditStages || busy) return;
    const index = d.stages.findIndex((s) => s.id === stage.id);
    const neighbor = d.stages[index + 1] ?? d.stages[index - 1];
    setBusy(`stage:${stage.id}`);
    setStageError(null);
    try {
      const { deliverable: updated } = await api.removeStage(d.id, stage.id, d.version);
      pendingStageFocusRef.current = neighbor ? { kind: 'input', stageId: neighbor.id } : { kind: 'add' };
      onLocalChange(updated);
      toast.success('Stage removed', `“${stage.title}” was removed from this deliverable.`);
      onChanged();
    } catch (err) {
      handleStageError(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <article id="deliverable-detail" className="scroll-mt-20 rounded-[10px] border border-line bg-surface surface-sheen">
      <header className="border-b border-line px-5 pb-5 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mono-label text-fg-subtle">Deliverable {String(d.position + 1).padStart(2, '0')}</p>
            <h2 className="mt-1.5 break-words text-[18px] font-semibold leading-snug tracking-[-0.02em] text-fg">{d.title}</h2>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            <StatusBadge status={d.status} label={STATUS_LABEL[d.status]} />
            <span title="Review state is derived from the lifecycle and recorded evidence — it is not a separate status.">
              <Chip tone={REVIEW_STATE_TONE[d.reviewState]}>{REVIEW_STATE_LABEL[d.reviewState]}</Chip>
            </span>
            <span
              className="hidden rounded-[4px] border border-line px-1.5 py-0.5 font-mono text-[10.5px] leading-4 text-fg-subtle sm:inline"
              title="Current version — edits must name it to avoid overwriting someone else."
            >
              v{d.version}
            </span>
          </div>
        </div>
        <p className="mt-1.5 text-[12.5px] text-fg-muted">{STATUS_HINT[d.status]}</p>

        <div className="mt-5">
          <LifecycleStepper status={d.status} />
        </div>

        {missingFields.length > 0 && !isVerified && !readOnly && (
          <InlineNotice tone="warn" className="mt-4">
            <p className="font-medium text-fg">Incomplete contract</p>
            <p className="mt-0.5 text-fg-muted">
              Missing {missingFields.map((f) => CONTRACT_FIELD_LABELS[f]).join(', ')}. Complete all three contract fields before moving past Scoped.
            </p>
          </InlineNotice>
        )}

        {isArchived && (
          <InlineNotice tone="warn" icon={<Archive />} className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-fg">Archived — read-only.</p>
                <p className="mt-0.5 text-fg-muted">
                  This deliverable is out of momentum and accepts no edits. Nothing was deleted.
                </p>
              </div>
              {canBuild && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ArchiveRestore />}
                  loading={busy === 'restore'}
                  disabled={busy !== null}
                  onClick={restore}
                >
                  Restore deliverable
                </Button>
              )}
            </div>
          </InlineNotice>
        )}

        {yardArchived && !isArchived && (
          <InlineNotice tone="warn" icon={<Archive />} className="mt-4">
            <p className="font-medium text-fg">Yard archived — read-only.</p>
            <p className="mt-0.5 text-fg-muted">This yard is archived. Restore the yard to make changes.</p>
          </InlineNotice>
        )}

        {!isArchived && d.blocked && (
          <InlineNotice tone="warn" icon={<Lock />} className="mt-4">
            <p className="font-medium text-fg">Blocked — waiting on {blockedLabel}</p>
            <p className="mt-0.5 text-fg-muted">
              Dependencies are informative: they explain what is outstanding and never stop a lifecycle move.
            </p>
          </InlineNotice>
        )}

        {!readOnly &&
          (next === null ? (
            <div
              ref={verifiedBannerRef}
              tabIndex={-1}
              className="mt-5 flex items-start gap-2.5 rounded-[8px] border border-ok/25 bg-ok/[0.05] px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden="true" />
              <p className="text-[12.5px] leading-relaxed text-fg">
                <span className="font-medium">Verified.</span>{' '}
                <span className="text-fg-muted">
                  {gate.evidence
                    ? `Evidence on record from ${formatDateTime(gate.evidence.observedAt)}. This deliverable is closed and frozen.`
                    : 'Evidence is on record. This deliverable is closed and frozen.'}
                </span>
              </p>
            </div>
          ) : next === 'verified' ? (
            <div
              className={cn(
                'mt-5 rounded-[8px] border px-4 py-3.5',
                gate.satisfied ? 'border-ok/25 bg-ok/[0.05]' : 'border-line-strong bg-ink/40'
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-[260px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className={cn('size-4 shrink-0', gate.satisfied ? 'text-ok' : 'text-fg-muted')} aria-hidden="true" />
                    <p
                      ref={gateHeadingRef}
                      tabIndex={-1}
                      className="rounded-[4px] text-[13px] font-medium text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      Verification gate
                    </p>
                    <Chip tone={gate.satisfied ? 'ok' : 'warn'}>
                      {gate.satisfied
                        ? 'Satisfied'
                        : !gate.stagesComplete
                          ? 'Waiting for stages'
                          : 'Waiting for evidence'}
                    </Chip>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-muted">
                    {gate.satisfied
                      ? `All stages are complete and backed by ${gate.evidence?.kind === 'ai_audit' ? 'a passing AI audit' : 'a manual sign-off'} on record. Verifying closes and freezes this deliverable.`
                      : !gate.stagesComplete && gate.evidenceSatisfied
                        ? `Passing evidence is on record, but ${gate.incompleteStages.length} ${gate.incompleteStages.length === 1 ? 'stage is' : 'stages are'} still open: ${gate.incompleteStages.map((s) => s.title).join(', ')}. Complete every stage to enable verification.`
                        : !gate.stagesComplete
                          ? `Complete all remaining stages (${gate.incompleteStages.map((s) => s.title).join(', ')}) and link passing audit evidence or a manual sign-off before verifying.`
                          : 'A deliverable can only move to Verified with evidence on record: a passing AI audit linked to this deliverable, or a manual sign-off.'}
                  </p>
                  {!gate.evidenceSatisfied && gate.hasFailingAudit && (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-fg-muted">
                      The last audit found gaps. Close them, then run another audit.
                    </p>
                  )}
                  {!gate.evidenceSatisfied && !aiAvailable && (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-warn">
                      AI auditing is unavailable because the server has no approved AI provider configured (set GEMINI_API_KEY or OPENAI_API_KEY).
                    </p>
                  )}
                  {busy === 'audit' && auditRun && !isTerminalRun(auditRun) && (
                    <p role="status" aria-live="polite" className="mt-1.5 text-[12px] leading-relaxed text-fg-muted">
                      Audit run {RUN_STATUS_LABEL[auditRun.status].toLowerCase()} — the agent is working outside this
                      request. Evidence appears here when it finishes.
                    </p>
                  )}
                  {busy === 'transition' && transitionRun && !isTerminalRun(transitionRun) && (
                    <p role="status" aria-live="polite" className="mt-1.5 text-[12px] leading-relaxed text-fg-muted">
                      Proposal run {RUN_STATUS_LABEL[transitionRun.status].toLowerCase()} — the agent is working
                      outside this request. The move waits in Approvals once it is proposed.
                    </p>
                  )}
                  {auditRun?.contextManifest && isTerminalRun(auditRun) && (
                    <p className="mt-1.5 font-mono text-[10.5px] leading-relaxed text-fg-subtle">
                      Audit context: {describeContextManifest(auditRun.contextManifest)} · {describeRunAgent(auditRun)}
                    </p>
                  )}
                  {auditRun && isTerminalRun(auditRun) && auditEvaluation?.regression && (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-danger">
                      Audit regression: {auditEvaluation.regressionReason ?? 'the verdict fell from pass to needs-work against the previous audit of this deliverable'}.
                    </p>
                  )}
                  {transitionRun?.contextManifest && isTerminalRun(transitionRun) && (
                    <p className="mt-1.5 font-mono text-[10.5px] leading-relaxed text-fg-subtle">
                      Proposal context: {describeContextManifest(transitionRun.contextManifest)} ·{' '}
                      {describeRunAgent(transitionRun)}
                    </p>
                  )}
                  {!canBuild && (
                    <p className="mt-1.5 text-[12px] text-fg-subtle">Running audits and verifying require the builder role.</p>
                  )}
                </div>
                {canBuild && (
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {busy === 'audit' && auditRun && !isTerminalRun(auditRun) ? (
                      <Button variant="secondary" icon={<X />} onClick={cancelAudit}>
                        Cancel audit
                      </Button>
                    ) : (
                      !gate.evidenceSatisfied && (
                        <Button
                          ref={auditActionRef}
                          variant="secondary"
                          icon={<ScanSearch />}
                          loading={busy === 'audit'}
                          disabled={!canAudit || busy !== null}
                          title={!aiAvailable ? 'AI gateway not configured' : !auditAgent ? 'No audit agent available' : undefined}
                          onClick={runAudit}
                        >
                          Run audit
                        </Button>
                      )
                    )}
                    {busy === 'transition' && transitionRun && !isTerminalRun(transitionRun) ? (
                      <Button variant="secondary" icon={<X />} onClick={cancelProposal}>
                        Cancel proposal
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        icon={<Sparkles />}
                        disabled={!canPropose || busy !== null}
                        title={
                          !aiAvailable
                            ? 'AI gateway not configured'
                            : !transitionAgent
                              ? 'No transition agent available'
                              : 'Ask the Transition Planner to propose verifying; it waits in Approvals for a decision'
                        }
                        onClick={proposeTransition}
                      >
                        Propose with AI
                      </Button>
                    )}
                    <Button
                      ref={verifyActionRef}
                      variant="ok"
                      icon={<ShieldCheck />}
                      loading={busy === 'status'}
                      disabled={!gate.satisfied || busy !== null}
                      title={
                        !gate.stagesComplete
                          ? 'Complete all stages first'
                          : !gate.evidenceSatisfied
                            ? 'Needs passing evidence first'
                            : undefined
                      }
                      onClick={() => advance('verified')}
                    >
                      Verify deliverable
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-line bg-ink/40 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-fg-muted">
                <ArrowRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                <span className="truncate">
                  Next: <span className="font-medium text-fg">{STATUS_LABEL[next]}</span>
                  <span className="hidden text-fg-subtle lg:inline"> — {STATUS_HINT[next]}</span>
                </span>
              </div>
              {canBuild ? (
                <div className="flex flex-wrap items-center gap-2">
                  {busy === 'transition' && transitionRun && !isTerminalRun(transitionRun) ? (
                    <Button variant="secondary" icon={<X />} onClick={cancelProposal}>
                      Cancel proposal
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      icon={<Sparkles />}
                      loading={busy === 'transition'}
                      disabled={!canPropose || busy !== null}
                      title={
                        !aiAvailable
                          ? 'AI gateway not configured'
                          : !transitionAgent
                            ? 'No transition agent available'
                            : `Ask the Transition Planner to propose ${STATUS_LABEL[next]}; it waits in Approvals for a decision`
                      }
                      onClick={proposeTransition}
                    >
                      Propose with AI
                    </Button>
                  )}
                  <Button
                    ref={primaryActionRef}
                    variant="primary"
                    icon={<ArrowRight />}
                    loading={busy === 'status'}
                    disabled={busy !== null}
                    onClick={() => advance(next)}
                  >
                    {next === 'executing' ? 'Start executing' : 'Move to checks passing'}
                  </Button>
                </div>
              ) : (
                <span className="text-[12px] text-fg-subtle">Requires the builder role</span>
              )}
            </div>
          ))}
      </header>

      <div className="space-y-6 px-5 py-5">
        {/* Contract ---------------------------------------------------------- */}
        <section aria-label="Contract">
          <SectionHeading
            className="mb-3"
            action={
              canEditContract && !editing ? (
                <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setEditing(true)}>
                  Edit contract
                </Button>
              ) : undefined
            }
          >
            Contract
          </SectionHeading>

          {editing ? (
            <ContractEditor
              deliverable={d}
              onCancel={() => setEditing(false)}
              onSaved={(updated) => {
                setEditing(false);
                onLocalChange(updated);
                toast.success(`Saved as v${updated.version}`, 'The contract was updated and recorded in the logbook.');
                onChanged();
              }}
              onReload={() => {
                setEditing(false);
                onChanged();
              }}
            />
          ) : (
            <dl className="grid gap-3 sm:grid-cols-3">
              <ContractItem label="Domain constraint" value={d.contract.domainConstraint} />
              <ContractItem label="Architectural boundary" value={d.contract.architecturalBoundary} />
              <ContractItem label="Definition of done" value={d.contract.definitionOfDone} />
            </dl>
          )}
        </section>

        {/* Stages ------------------------------------------------------------- */}
        <section aria-label="Stages" className="border-t border-line pt-5">
          <SectionHeading
            className="mb-3"
            action={
              <div className="flex items-center gap-1">
                <span className="tabular mr-1 font-mono text-[11px] text-fg-subtle">
                  {stagesDone}/{d.stages.length}
                </span>
                {canEditStages && !editingStages && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Pencil />}
                    onClick={() => {
                      setEditingStages(true);
                      setStageError(null);
                    }}
                  >
                    Edit stages
                  </Button>
                )}
                {editingStages && (
                  <Button variant="ghost" size="sm" icon={<Check />} onClick={() => setEditingStages(false)}>
                    Done
                  </Button>
                )}
              </div>
            }
          >
            Stages
          </SectionHeading>

          {stageError && (
            <InlineNotice tone="danger" className="mb-2.5">
              {stageError}
            </InlineNotice>
          )}

          {editingStages ? (
            <div>
              {d.stages.length === 0 ? (
                <p className="mb-2.5 text-[12.5px] text-fg-subtle">No stages yet — add the first one below.</p>
              ) : (
                <ul className="space-y-1.5">
                  {d.stages.map((s, i) => (
                    <StageEditRow
                      key={s.id}
                      stage={s}
                      index={i}
                      total={d.stages.length}
                      disabled={busy !== null}
                      onRename={renameStage}
                      onMove={moveStage}
                      onRemove={deleteStage}
                    />
                  ))}
                </ul>
              )}
              <form onSubmit={addStageFromForm} className="mt-2.5 flex flex-wrap items-center gap-2">
                <Input
                  ref={addStageInputRef}
                  id="stage-add-input"
                  aria-label="New stage title"
                  placeholder={d.stages.length >= MAX_STAGES ? 'Stage limit reached' : 'New stage title'}
                  value={newStageTitle}
                  onChange={(e) => setNewStageTitle(e.target.value)}
                  maxLength={200}
                  disabled={busy !== null || d.stages.length >= MAX_STAGES}
                  className="min-w-0 flex-1 basis-[180px]"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  icon={<Plus />}
                  loading={busy === 'stage-add'}
                  disabled={busy !== null || newStageTitle.trim().length === 0 || d.stages.length >= MAX_STAGES}
                >
                  Add stage
                </Button>
              </form>
              <p className="mt-1.5 text-[11.5px] text-fg-subtle">
                Rename a stage by editing its title and pressing Enter or leaving the field. {d.stages.length}/{MAX_STAGES} stages.
              </p>
            </div>
          ) : d.stages.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">
              No stages were defined for this deliverable.{canEditStages ? ' Use Edit stages to add some.' : ''}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {d.stages.map((s) => {
                const toggling = busy === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={s.completed}
                      disabled={!canToggleStage || busy !== null}
                      onClick={() => toggleStage(s)}
                      title={
                        isVerified
                          ? 'Stages are frozen after verification'
                          : readOnly
                            ? 'Read-only'
                            : canBuild
                              ? s.completed
                                ? 'Reopen this stage'
                                : 'Mark this stage complete'
                              : 'Requires the builder role'
                      }
                      className={cn(
                        'group flex w-full items-center gap-3 rounded-[6px] border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default',
                        s.completed ? 'border-ok/20 bg-ok/[0.04]' : 'border-line bg-ink/30',
                        canToggleStage &&
                          !busy &&
                          (s.completed ? 'hover:border-ok/35' : 'hover:border-line-strong hover:bg-ink/50')
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-colors',
                          s.completed
                            ? 'border-ok-strong bg-ok-strong text-ok-ink'
                            : 'border-line-strong text-transparent',
                          canToggleStage && !s.completed && 'group-hover:border-fg-muted'
                        )}
                      >
                        {toggling ? (
                          <Loader2 className="size-3 animate-spin text-fg-muted" />
                        ) : (
                          <Check className="size-3" strokeWidth={3} />
                        )}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 text-[13px] leading-snug',
                          s.completed ? 'text-fg-muted line-through decoration-1 decoration-fg-muted/80' : 'text-fg'
                        )}
                      >
                        {s.title}
                      </span>
                      {s.completed && s.completedAt && (
                        <span className="shrink-0 font-mono text-[10.5px] text-fg-subtle" title={formatDateTime(s.completedAt)}>
                          {relativeTime(s.completedAt)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Ownership ---------------------------------------------------------- */}
        <section aria-label="Ownership" className="border-t border-line pt-5">
          <SectionHeading className="mb-3">Ownership</SectionHeading>
          <div className="grid gap-3.5 sm:grid-cols-[minmax(0,300px)_minmax(0,1fr)] sm:items-start">
            <div>
              {canEditOwner ? (
                <Field label="Owner" htmlFor={`owner-select-${d.id}`}>
                  <Select
                    id={`owner-select-${d.id}`}
                    value={d.owner?.userId ?? ''}
                    disabled={busy !== null}
                    onChange={(e) => changeOwner(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {d.owner && !ownerInMembers && (
                      <option value={d.owner.userId}>{d.owner.name} (not in this organization)</option>
                    )}
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <div>
                  <p className="text-[12.5px] font-medium text-fg">Owner</p>
                  <p className="mt-1.5 text-[13px] text-fg">
                    {d.owner ? (
                      <>
                        {d.owner.name} <span className="text-fg-subtle">· {d.owner.email}</span>
                      </>
                    ) : (
                      <span className="text-fg-subtle">Unassigned</span>
                    )}
                  </p>
                </div>
              )}
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-fg-subtle">
                {d.owner && canEditOwner ? `${d.owner.name} · ${d.owner.email}. ` : ''}
                A responsibility label pointing at an organization member — it grants no permissions.
              </p>
            </div>
            <div className="rounded-[7px] border border-line bg-ink/35 px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="mono-label text-fg-subtle">Review state</p>
                <Chip tone={REVIEW_STATE_TONE[d.reviewState]}>{REVIEW_STATE_LABEL[d.reviewState]}</Chip>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-fg-subtle">
                Derived from the lifecycle and recorded evidence — not a separate status and never edited by hand.
              </p>
            </div>
          </div>
        </section>

        {/* Dependencies ------------------------------------------------------- */}
        <section aria-label="Dependencies" className="border-t border-line pt-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="text-[11.5px] text-fg-subtle">
                {d.dependsOn.length} waiting · {d.blocks.length} blocking
              </span>
            }
          >
            Dependencies
          </SectionHeading>

          {depError && (
            <InlineNotice tone="danger" className="mb-3">
              {depError}
            </InlineNotice>
          )}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="rounded-[7px] border border-line bg-ink/35 px-3.5 py-3">
              <p className="mono-label text-fg-subtle">Depends on</p>
              {d.dependsOn.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-fg-subtle">Nothing — this deliverable is not waiting on another.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {d.dependsOn.map((dep) => (
                    <li key={dep.id} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <StatusBadge status={dep.status} label={STATUS_LABEL[dep.status]} />
                        <span className="truncate text-[12.5px] text-fg">{dep.title}</span>
                      </span>
                      {canEditDeps && (
                        <IconButton
                          label={`Remove dependency on ${dep.title}`}
                          disabled={busy !== null}
                          onClick={() => removeDep(dep)}
                        >
                          {busy === `dep:${dep.id}` ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <X className="size-3.5" aria-hidden="true" />
                          )}
                        </IconButton>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canEditDeps && (
                <form
                  className="mt-3 flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addDep();
                  }}
                >
                  <Select
                    aria-label="Add dependency"
                    value={depTarget}
                    disabled={busy !== null || depCandidates.length === 0}
                    onChange={(e) => setDepTarget(e.target.value)}
                    className="min-w-0 flex-1 basis-[160px]"
                  >
                    <option value="">
                      {depCandidates.length === 0 ? 'No other deliverables available' : 'Choose a deliverable…'}
                    </option>
                    {depCandidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({STATUS_LABEL[c.status]})
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="submit"
                    variant="secondary"
                    icon={<Plus />}
                    loading={busy === 'dep-add'}
                    disabled={!depTarget || busy !== null}
                  >
                    Add
                  </Button>
                </form>
              )}
            </div>

            <div className="rounded-[7px] border border-line bg-ink/35 px-3.5 py-3">
              <p className="mono-label text-fg-subtle">Blocks</p>
              {d.blocks.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-fg-subtle">Nothing depends on this deliverable.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {d.blocks.map((dep) => (
                    <li key={dep.id} className="flex min-w-0 items-center gap-2">
                      <StatusBadge status={dep.status} label={STATUS_LABEL[dep.status]} />
                      <span className="truncate text-[12.5px] text-fg">{dep.title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-fg-subtle">
            {isVerified ? 'Dependency links are frozen after verification. ' : ''}
            Dependencies are informative: a deliverable reads as blocked while something it depends on is not yet verified,
            but they never gate lifecycle moves.
          </p>
        </section>

        {/* Specialist agents ---------------------------------------------------- */}
        <DeliverableRoles
          yardId={yardId}
          deliverableId={d.id}
          canBuild={canBuild}
          agents={agents}
          aiAvailable={aiAvailable}
          readOnly={readOnly}
          onChanged={onChanged}
        />

        {/* Linked evidence ---------------------------------------------------- */}
        <section aria-label="Linked evidence" className="border-t border-line pt-5">
          <SectionHeading
            className="mb-3"
            action={
              <span className="text-[11.5px] text-fg-subtle">
                {linked.length} {linked.length === 1 ? 'record' : 'records'}
              </span>
            }
          >
            Linked evidence
          </SectionHeading>
          {linked.length === 0 ? (
            <p className="text-[12.5px] leading-relaxed text-fg-subtle">
              Nothing is linked to this deliverable yet. The verification gate reads passing audits and manual sign-offs recorded against it.
            </p>
          ) : (
            <ul className="space-y-2">
              {linked.map((e) => (
                <li key={e.id}>
                  <EvidenceCard evidence={e} deliverables={[d]} compact />
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <p className="font-mono text-[10.5px] text-fg-subtle">
            Created {formatDate(d.createdAt)} · updated {relativeTime(d.updatedAt)}
            {d.sourceRunId ? ` · drafted by agent run ${d.sourceRunId.slice(0, 8)}` : ''}
          </p>
          {canBuild && !isArchived && !yardArchived && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Archive />}
              loading={busy === 'archive'}
              disabled={busy !== null}
              title="Hide this deliverable and make it read-only — restorable at any time"
              onClick={archive}
            >
              Archive deliverable
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------

function StageEditRow({
  stage,
  index,
  total,
  disabled,
  onRename,
  onMove,
  onRemove,
}: {
  stage: Stage;
  index: number;
  total: number;
  disabled: boolean;
  onRename(stageId: string, title: string): Promise<boolean>;
  onMove(stageId: string, dir: -1 | 1): void;
  onRemove(stage: Stage): void;
}) {
  const [value, setValue] = useState(stage.title);
  const inflightRef = useRef<string | null>(null);

  useEffect(() => {
    setValue(stage.title);
  }, [stage.title]);

  async function commit() {
    const clean = value.trim();
    if (clean.length === 0 || clean === stage.title) {
      setValue(stage.title);
      return;
    }
    if (inflightRef.current !== null) return;
    inflightRef.current = clean;
    const saved = await onRename(stage.id, clean);
    inflightRef.current = null;
    if (!saved) setValue(stage.title);
  }

  return (
    <li
      className={cn(
        'flex items-center gap-1 rounded-[6px] border px-2 py-1.5',
        stage.completed ? 'border-ok/20 bg-ok/[0.04]' : 'border-line bg-ink/30'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-[18px] shrink-0 items-center justify-center rounded-[4px] border',
          stage.completed ? 'border-ok-strong bg-ok-strong text-ok-ink' : 'border-line-strong text-transparent'
        )}
      >
        <Check className="size-3" strokeWidth={3} />
      </span>
      <Input
        id={`stage-input-${stage.id}`}
        aria-label={`Stage ${index + 1} title`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setValue(stage.title);
            e.currentTarget.blur();
          }
        }}
        maxLength={200}
        disabled={disabled}
        className="h-8 min-w-0 flex-1"
      />
      <IconButton
        id={`stage-up-${stage.id}`}
        label={`Move ${stage.title} up`}
        disabled={disabled || index === 0}
        onClick={() => onMove(stage.id, -1)}
      >
        <ArrowUp className="size-3.5" aria-hidden="true" />
      </IconButton>
      <IconButton
        id={`stage-down-${stage.id}`}
        label={`Move ${stage.title} down`}
        disabled={disabled || index === total - 1}
        onClick={() => onMove(stage.id, 1)}
      >
        <ArrowDown className="size-3.5" aria-hidden="true" />
      </IconButton>
      <IconButton
        id={`stage-remove-${stage.id}`}
        label={`Remove ${stage.title}`}
        disabled={disabled}
        onClick={() => onRemove(stage)}
      >
        <X className="size-3.5" aria-hidden="true" />
      </IconButton>
    </li>
  );
}

// ---------------------------------------------------------------------------

function LifecycleStepper({ status }: { status: DeliverableStatus }) {
  const currentIndex = DELIVERABLE_STATUSES.indexOf(status);
  return (
    <ol className="grid grid-cols-4 gap-x-1 gap-y-2" aria-label="Deliverable lifecycle">
      {DELIVERABLE_STATUSES.map((s, i) => {
        const current = i === currentIndex;
        const done = i < currentIndex || (current && status === 'verified');
        const isLast = i === DELIVERABLE_STATUSES.length - 1;
        const nodeCls = done
          ? 'border-ok-strong bg-ok-strong text-ok-ink'
          : current
            ? s === 'executing' || s === 'checks_passing'
              ? 'border-warn bg-warn/15 text-warn'
              : 'border-fg/50 bg-white/[0.06] text-fg'
            : 'border-line-strong bg-transparent text-fg-subtle';
        return (
          <li key={s} aria-current={current ? 'step' : undefined} className="min-w-0">
            <div className="flex items-center">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-[22px] shrink-0 items-center justify-center rounded-full border font-mono text-[10px] transition-colors',
                  nodeCls
                )}
              >
                {done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
              </span>
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={cn('ml-1.5 h-px flex-1 sm:ml-2', i < currentIndex ? 'bg-ok-strong/60' : 'bg-line-strong')}
                />
              )}
            </div>
            <p
              className={cn(
                'mt-1.5 pr-1 text-[9.5px] leading-tight tracking-[-0.025em] whitespace-nowrap sm:text-[11.5px] sm:tracking-normal',
                current ? 'font-medium text-fg' : done ? 'text-fg-muted' : 'text-fg-subtle'
              )}
            >
              {STATUS_LABEL[s]}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function ContractItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[7px] border border-line bg-ink/35 px-3.5 py-3">
      <dt className="mono-label text-fg-subtle">{label}</dt>
      <dd className={cn('mt-1.5 break-words text-[12.5px] leading-relaxed', value ? 'text-fg' : 'text-fg-subtle')}>
        {value || 'Not specified.'}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface ContractEditorProps {
  deliverable: Deliverable;
  onCancel(): void;
  onSaved(updated: Deliverable): void;
  onReload(): void;
}

function ContractEditor({ deliverable, onCancel, onSaved, onReload }: ContractEditorProps) {
  const ids = useFieldIds('contract');
  const [title, setTitle] = useState(deliverable.title);
  const [domainConstraint, setDomainConstraint] = useState(deliverable.contract.domainConstraint);
  const [architecturalBoundary, setArchitecturalBoundary] = useState(deliverable.contract.architecturalBoundary);
  const [definitionOfDone, setDefinitionOfDone] = useState(deliverable.contract.definitionOfDone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCodeMeta, setErrorCodeMeta] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setError('Title must be at least 2 characters.');
      setErrorCodeMeta(null);
      return;
    }
    const patch: UpdateDeliverableInput = {};
    if (cleanTitle !== deliverable.title) patch.title = cleanTitle;
    const nextContract = {
      domainConstraint: domainConstraint.trim(),
      architecturalBoundary: architecturalBoundary.trim(),
      definitionOfDone: definitionOfDone.trim(),
    };
    const c = deliverable.contract;
    if (
      nextContract.domainConstraint !== c.domainConstraint ||
      nextContract.architecturalBoundary !== c.architecturalBoundary ||
      nextContract.definitionOfDone !== c.definitionOfDone
    ) {
      patch.contract = nextContract;
    }
    if (patch.title === undefined && patch.contract === undefined) {
      onCancel();
      return;
    }

    setSaving(true);
    setError(null);
    setErrorCodeMeta(null);
    setConflict(false);
    try {
      const { deliverable: updated } = await api.updateDeliverable(deliverable.id, deliverable.version, patch);
      onSaved(updated);
    } catch (err) {
      const e2 = toApiError(err);
      setErrorCodeMeta(errorMeta(e2));
      if (e2.status === 409) {
        setConflict(true);
        setError(e2.message);
      } else if (e2.code === 'validation_failed' || e2.code === 'contract_incomplete' || e2.code === 'deliverable_frozen') {
        setError(e2.message);
      } else {
        setError(errorTitle(e2) + ': ' + e2.message);
      }
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3.5">
      {conflict && (
        <InlineNotice tone="danger" icon={<RefreshCw />}>
          <p className="font-medium text-fg">Someone saved a newer version while you were editing.</p>
          <p className="mt-0.5">{error}</p>
          {errorCodeMeta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{errorCodeMeta}</p>}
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
          <p>{error}</p>
          {errorCodeMeta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{errorCodeMeta}</p>}
        </InlineNotice>
      )}

      <Field label="Title" htmlFor={ids.id}>
        <Input
          id={ids.id}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          disabled={saving}
        />
      </Field>
      <div className="grid gap-3.5 sm:grid-cols-3">
        <Field label="Domain constraint" htmlFor={`${ids.id}-domain`}>
          <Textarea
            id={`${ids.id}-domain`}
            rows={3}
            value={domainConstraint}
            onChange={(e) => setDomainConstraint(e.target.value)}
            maxLength={2000}
            disabled={saving}
          />
        </Field>
        <Field label="Architectural boundary" htmlFor={`${ids.id}-arch`}>
          <Textarea
            id={`${ids.id}-arch`}
            rows={3}
            value={architecturalBoundary}
            onChange={(e) => setArchitecturalBoundary(e.target.value)}
            maxLength={2000}
            disabled={saving}
          />
        </Field>
        <Field label="Definition of done" htmlFor={`${ids.id}-dod`}>
          <Textarea
            id={`${ids.id}-dod`}
            rows={3}
            value={definitionOfDone}
            onChange={(e) => setDefinitionOfDone(e.target.value)}
            maxLength={2000}
            disabled={saving}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" icon={<Check />} loading={saving}>
          {saving ? 'Saving…' : `Save as v${deliverable.version + 1}`}
        </Button>
      </div>
    </form>
  );
}
