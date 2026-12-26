import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Cpu,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  MessageSquarePlus,
  Play,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import type {
  DeliverableReviewVerdict,
  PersonEntity,
  WorkflowDeliverable,
  YardMember,
  WorkflowStatus,
} from '../data/yardPipelineData';
import {
  buildDeliverablePreviewAudit,
  getNextDeliverableAction,
  isStageAiAssisted,
  type PipelinePhaseId,
  type StructuredCliEventKind,
} from '../utils/yardPipelineLogic';
import { MagneticButton } from './MagneticButton';
import {
  CaliperFrame,
  PRECISION_EASE,
  PRECISION_SPRING,
} from './PrecisionPrimitives';
import { VerificationStatus } from './VerificationStatus';

function humanStatusLabel(status: WorkflowStatus): string {
  switch (status) {
    case 'Verified':
      return 'Verified';
    case 'Checks Passing':
      return 'Ready for sign-off';
    case 'Executing':
      return 'In build';
    default:
      return 'Scoped';
  }
}

function statusPillClasses(status: WorkflowStatus): string {
  switch (status) {
    case 'Verified':
      return 'border-[#34D399]/40 bg-[#10B981]/12 text-[#34D399]';
    case 'Checks Passing':
      return 'border-[#34D399]/35 bg-[#10B981]/10 text-[#34D399]';
    case 'Executing':
      return 'border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#F59E0B]';
    default:
      return 'border-white/[0.14] bg-white/[0.04] text-[#A1A1AA]';
  }
}

function getPipelineStepIndex(status: WorkflowStatus): number {
  switch (status) {
    case 'Verified':
      return 4;
    case 'Checks Passing':
      return 3;
    case 'Executing':
      return 1;
    default:
      return 0;
  }
}

interface YardDeliverableInspectorProps {
  yardName: string;
  workflow: WorkflowDeliverable;
  members: YardMember[];
  people: PersonEntity[];
  isCiRunning: boolean;
  isGraduated: boolean;
  notice: string | null;
  onClose?: () => void;
  onInspectPerson: (personId: string) => void;
  onToggleStage: (workflowId: string, stageId: string) => void;
  onDelegateTask: (workflowId: string, assigneePersonId: string) => void;
  onAdvancePhase: (
    workflowId: string,
    targetPhase: PipelinePhaseId,
    review?: { rating?: 1 | 2 | 3 | 4 | 5; quote?: string }
  ) => void;
  onRunCiChecks: (workflowId: string) => void;
  onPushCommit: (workflowId: string, message: string) => { error?: string };
  onStructuredCliEvent: (
    workflowId: string,
    kind: StructuredCliEventKind
  ) => void;
  onFlagRegression: (workflowId: string, trigger: string) => { error?: string };
  onAddReviewNote: (
    workflowId: string,
    verdict: DeliverableReviewVerdict,
    note: string
  ) => { error?: string };
  onGraduateWorkflow: (workflowId: string) => void;
  onOpenAiStudio?: (workflowId: string) => void;
  onOpenWorkGraph?: (workflowId: string) => void;
}

export function YardDeliverableInspector({
  yardName,
  workflow,
  members,
  people,
  isCiRunning,
  isGraduated,
  notice,
  onClose,
  onInspectPerson,
  onToggleStage,
  onDelegateTask,
  onAdvancePhase,
  onRunCiChecks,
  onPushCommit,
  onStructuredCliEvent,
  onFlagRegression,
  onAddReviewNote,
  onGraduateWorkflow,
  onOpenAiStudio,
  onOpenWorkGraph,
}: YardDeliverableInspectorProps) {
  const [shipOpen, setShipOpen] = useState(false);
  const [shipRating, setShipRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [shipQuote, setShipQuote] = useState('');

  const [showRepoControls, setShowRepoControls] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [commitError, setCommitError] = useState<string | null>(null);

  const [showRegressionForm, setShowRegressionForm] = useState(false);
  const [regressionReason, setRegressionReason] = useState('');
  const [regressionError, setRegressionError] = useState<string | null>(null);

  const [reviewVerdict, setReviewVerdict] =
    useState<DeliverableReviewVerdict>('approved');
  const [reviewNoteText, setReviewNoteText] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [previewAuditOpen, setPreviewAuditOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  useEffect(() => {
    setShipOpen(false);
    setShipRating(5);
    setShipQuote('');
    setShowRegressionForm(false);
    setRegressionReason('');
    setRegressionError(null);
    setCommitError(null);
    setReviewError(null);
    setPreviewAuditOpen(false);
    setRecoveryOpen(false);
  }, [workflow.id]);

  const assignee = people.find((p) => p.id === workflow.assigneePersonId);
  const nextAction = getNextDeliverableAction(
    workflow,
    isCiRunning,
    isGraduated
  );
  const previewAudit = buildDeliverablePreviewAudit(workflow, yardName);
  const completedStages = workflow.stages.filter((s) => s.completed).length;

  function handleCommitSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = onPushCommit(workflow.id, commitMessage);
    if (res.error) {
      setCommitError(res.error);
      return;
    }
    setCommitMessage('');
    setCommitError(null);
  }

  function handleRegressionSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = onFlagRegression(workflow.id, regressionReason);
    if (res.error) {
      setRegressionError(res.error);
      return;
    }
    setRegressionReason('');
    setRegressionError(null);
    setShowRegressionForm(false);
  }

  function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = onAddReviewNote(workflow.id, reviewVerdict, reviewNoteText);
    if (res.error) {
      setReviewError(res.error);
      return;
    }
    setReviewNoteText('');
    setReviewError(null);
  }

  return (
    <div data-testid="workflow-inspector" className="space-y-5">
      {/* ShipYards Deliverable Contract Header */}
      <div className="border-b border-white/[0.08] pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2
              className="text-[22px] leading-snug font-semibold tracking-[-0.02em] text-[#FAFAFA]"
              style={{ textWrap: 'balance' }}
            >
              {workflow.title}
            </h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[12px]">
              <span
                className={`font-mono-tabular inline-flex items-center gap-1.5 border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(
                  workflow.status
                )}`}
              >
                {workflow.status === 'Verified' ||
                workflow.status === 'Checks Passing' ? (
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <CircleDot className="h-3 w-3" aria-hidden="true" />
                )}
                {humanStatusLabel(workflow.status)}
              </span>

              <span className="text-[#A1A1AA]">
                Assigned to{' '}
                <strong className="font-medium text-[#E4E4E7]">
                  {assignee?.name ?? 'Collaborator'}
                </strong>{' '}
                · branch{' '}
                <code className="font-mono-tabular inline-block max-w-full truncate align-bottom border border-white/[0.08] bg-[#0D0D10] px-1.5 py-0.5 text-[11px] text-[#D4D4D8]">
                  {workflow.branchName}
                </code>
              </span>

              {workflow.sandboxProbeStatus && (
                <span
                  className={`font-mono-tabular text-[11.5px] ${
                    workflow.sandboxProbeStatus === 'Live 200 OK'
                      ? 'text-[#34D399]'
                      : 'text-[#F59E0B]'
                  }`}
                >
                  · {workflow.sandboxProbeStatus}
                </span>
              )}
            </div>

            {/* 4-Stage Deliverable Progression Rail */}
            <div
              aria-label="Deliverable contract pipeline"
              className="relative mt-4 grid grid-cols-2 divide-y divide-white/[0.06] border border-white/[0.08] bg-[#0D0D10] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
            >
              <CaliperFrame
                tone={workflow.status === 'Verified' ? 'emerald' : 'neutral'}
              />
              {(
                [
                  { label: '01. Scope & Spec', sub: 'Contract defined' },
                  {
                    label: '02. Build & Commits',
                    sub: `${completedStages}/${workflow.stages.length} steps`,
                  },
                  { label: '03. CI & Checks', sub: workflow.ciStatus },
                  {
                    label: '04. Owner Sign-off',
                    sub:
                      workflow.status === 'Verified'
                        ? 'Accepted & archived'
                        : 'Founder gate',
                  },
                ] as const
              ).map((phase, idx) => {
                const activeIdx = getPipelineStepIndex(workflow.status);
                const isDone = idx < activeIdx || workflow.status === 'Verified';
                const isCurrent = idx === activeIdx && workflow.status !== 'Verified';
                return (
                  <div
                    key={phase.label}
                    className="relative px-3 py-2"
                  >
                    {isCurrent && (
                      <motion.span
                        layoutId="contract-active-stage"
                        transition={PRECISION_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 bg-[#16161B]"
                      />
                    )}
                    <div
                      className={`font-mono-tabular relative z-10 text-[11px] font-semibold ${
                        isDone
                          ? 'text-[#34D399]'
                          : isCurrent
                          ? 'text-[#FAFAFA]'
                          : 'text-[#71717A]'
                      }`}
                    >
                      {phase.label}
                    </div>
                    <div className="font-mono-tabular relative z-10 mt-0.5 truncate text-[10.5px] text-[#71717A]">
                      {phase.sub}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close deliverable details"
              className="grid h-8 w-8 shrink-0 place-items-center border border-white/[0.1] text-[#A1A1AA] transition-colors hover:border-white/[0.2] hover:text-[#FAFAFA]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {notice && (
          <p
            role="status"
            className={`mt-3 border px-3 py-2 text-[12.5px] font-medium ${
              notice.includes('blocked') ||
              notice.includes('Dispute') ||
              notice.includes('Regression')
                ? 'border-[#F59E0B]/30 bg-[#F59E0B]/[0.07] text-[#F59E0B]'
                : 'border-[#34D399]/30 bg-[#10B981]/[0.07] text-[#34D399]'
            }`}
          >
            {notice}
          </p>
        )}
      </div>

      {/* Inline Founder Sign-Off Banner (when opened) */}
      <AnimatePresence initial={false}>
        {shipOpen && workflow.status === 'Checks Passing' && (
          <motion.div
            key="inspector-ship-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: PRECISION_EASE }}
            className="space-y-2.5 border border-[#10B981]/35 bg-[#0D0D10] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="inspector-ship-quote"
                className="text-[12.5px] font-medium text-[#34D399]"
              >
                Sign off &amp; finish for {yardName}
              </label>
              <div
                role="group"
                aria-label="Founder satisfaction rating"
                className="inline-flex border border-white/[0.1] bg-[#09090B]"
              >
                {([1, 2, 3, 4, 5] as const).map((star) => {
                  const selected = shipRating === star;
                  return (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} of 5`}
                      aria-pressed={selected}
                      onClick={() => setShipRating(star)}
                      className={`font-mono-tabular h-7 px-2.5 text-[11.5px] font-medium transition-colors ${
                        selected
                          ? 'bg-[#27272A] text-[#34D399]'
                          : 'text-[#71717A] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {star}★
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                id="inspector-ship-quote"
                type="text"
                value={shipQuote}
                onChange={(e) => setShipQuote(e.target.value)}
                placeholder="Optional note for finished showcase…"
                className="h-8 min-w-[180px] flex-1 border border-white/[0.12] bg-[#09090B] px-3 text-[12.5px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onAdvancePhase(workflow.id, 'verification', {
                    rating: shipRating,
                    quote: shipQuote,
                  });
                  setShipOpen(false);
                  setShipQuote('');
                  setShipRating(5);
                }}
                className="h-8 shrink-0 bg-[#34D399] px-3.5 text-[12.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#6EE7B7]"
              >
                Confirm finish
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline Regression Banner (when opened) */}
      <AnimatePresence initial={false}>
        {showRegressionForm && workflow.status === 'Checks Passing' && (
          <motion.form
            key="inspector-regression-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: PRECISION_EASE }}
            onSubmit={handleRegressionSubmit}
            className="space-y-2 border border-[#F59E0B]/35 bg-[#0D0D10] p-4"
          >
            <label
              htmlFor={`insp-reg-${workflow.id}`}
              className="block text-[12.5px] font-medium text-[#F59E0B]"
            >
              What failed? Describe what needs to be fixed before finishing
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id={`insp-reg-${workflow.id}`}
                type="text"
                value={regressionReason}
                onChange={(e) => {
                  setRegressionReason(e.target.value);
                  if (regressionError) setRegressionError(null);
                }}
                placeholder="e.g. Edge case on multi-year cap calculation"
                className="h-8 min-w-[180px] flex-1 border border-white/[0.12] bg-[#09090B] px-3 text-[12.5px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
              />
              <button
                type="submit"
                className="h-8 shrink-0 bg-[#F59E0B] px-3.5 text-[12.5px] font-semibold text-[#09090B] hover:bg-[#FBBF24]"
              >
                Return to In progress
              </button>
            </div>
            {regressionError && (
              <p role="alert" className="text-[11.5px] text-[#F59E0B]">
                {regressionError}
              </p>
            )}
          </motion.form>
        )}
      </AnimatePresence>

      {/* Clean 2-Column GitHub Issue Body */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* Left Main Column */}
        <div className="min-w-0 space-y-5">
          {/* 1. Interactive Checklist */}
          <section className="border border-white/[0.1] bg-[#09090B]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5 text-[12.5px]">
              <span className="font-semibold text-[#FAFAFA]">Checklist</span>
              <span className="font-mono-tabular text-[12px] text-[#A1A1AA]">
                {completedStages}/{workflow.stages.length} done · {workflow.aiTool}
              </span>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {workflow.stages.map((stage) => {
                const aiAssisted = isStageAiAssisted(stage);
                return (
                  <button
                    key={stage.id}
                    type="button"
                    disabled={workflow.status === 'Verified'}
                    onClick={() => onToggleStage(workflow.id, stage.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[13px] transition-colors hover:bg-white/[0.025] disabled:cursor-default"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <motion.span
                        animate={{ scale: stage.completed ? [1, 1.18, 1] : 1 }}
                        transition={{ duration: 0.26, ease: PRECISION_EASE }}
                        className={`grid h-4 w-4 shrink-0 place-items-center border transition-colors ${
                          stage.completed
                            ? 'border-[#10B981] bg-[#10B981]/20 text-[#34D399]'
                            : 'border-white/[0.2] bg-transparent'
                        }`}
                      >
                        {stage.completed && (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        )}
                      </motion.span>
                      <span
                        className={`truncate ${
                          stage.completed ? 'text-[#FAFAFA]' : 'text-[#A1A1AA]'
                        }`}
                      >
                        {stage.label}
                      </span>
                    </div>
                    {aiAssisted && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[#71717A]">
                        <Cpu className="h-3 w-3" aria-hidden="true" />
                        AI
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Plan & Acceptance Box */}
          <section className="border border-white/[0.1] bg-[#09090B]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5 text-[12.5px]">
              <span className="font-semibold text-[#FAFAFA]">
                Plan &amp; acceptance
              </span>
              <button
                type="button"
                aria-expanded={previewAuditOpen}
                onClick={() => setPreviewAuditOpen((prev) => !prev)}
                className="font-mono-tabular inline-flex items-center gap-1.5 text-[12px] text-[#D4D4D8] transition-colors hover:text-[#FAFAFA]"
              >
                <ExternalLink
                  className={`h-3 w-3 ${
                    previewAudit.isLive ? 'text-[#34D399]' : 'text-[#A1A1AA]'
                  }`}
                  aria-hidden="true"
                />
                <span className="underline decoration-white/25 underline-offset-2">
                  Staging preview
                </span>
                <ChevronDown
                  className={`h-3 w-3 text-[#71717A] transition-transform ${
                    previewAuditOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {previewAuditOpen && (
                <motion.div
                  key="preview-audit-drawer"
                  data-testid="deliverable-preview-audit"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: PRECISION_EASE }}
                  className="border-b border-white/[0.08] bg-[#0D0D10] px-4 py-3 text-[12px]"
                >
                  <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                    <span
                      className={`font-medium ${
                        previewAudit.isLive ? 'text-[#34D399]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {previewAudit.httpStatus} · {workflow.previewUrl}
                    </span>
                    <span className="text-[#A1A1AA]">
                      p95 {previewAudit.latencyMs}ms · HEAD {previewAudit.headSha}
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {previewAudit.assertions.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#E4E4E7]">
                            {item.label}
                          </div>
                          <div className="truncate text-[11px] text-[#71717A]">
                            {item.detail}
                          </div>
                        </div>
                        <span
                          className={`font-mono-tabular shrink-0 ${
                            item.passed ? 'text-[#34D399]' : 'text-[#71717A]'
                          }`}
                        >
                          {item.passed ? 'Passing' : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="space-y-4 p-4 text-[13px]">
              <div>
                <div className="text-[11.5px] font-medium text-[#71717A]">
                  Key rule
                </div>
                <p className="mt-0.5 leading-relaxed text-[#E4E4E7]">
                  {workflow.domainConstraint}
                </p>
              </div>
              <div>
                <div className="text-[11.5px] font-medium text-[#71717A]">
                  Technical approach
                </div>
                <p className="mt-0.5 leading-relaxed text-[#D4D4D8]">
                  {workflow.architecturalContract}
                </p>
              </div>
              <div>
                <div className="text-[11.5px] font-medium text-[#34D399]">
                  Done when
                </div>
                <p className="mt-0.5 leading-relaxed text-[#D4D4D8]">
                  {workflow.definitionOfDone}
                </p>
              </div>
            </div>
          </section>

          {/* 3. Commits & Collapsible Git Tools */}
          <section className="border border-white/[0.1] bg-[#09090B]">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5 text-[12.5px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FAFAFA]">
                <GitCommitHorizontal className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                Commits ({workflow.commits.length})
              </span>

              {workflow.status !== 'Verified' && (
                <button
                  type="button"
                  aria-expanded={showRepoControls}
                  onClick={() => setShowRepoControls((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#D4D4D8] hover:text-[#FAFAFA]"
                >
                  <span>Git &amp; CI actions</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      showRepoControls ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            {workflow.commits.length === 0 ? (
              <p className="px-4 py-3 text-[12.5px] text-[#71717A]">
                No commits on {workflow.branchName} yet.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {workflow.commits.map((c) => (
                  <div
                    key={c.sha}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12.5px]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5 text-[#E4E4E7]">
                      <code className="font-mono-tabular shrink-0 text-[11.5px] text-[#71717A]">
                        {c.sha}
                      </code>
                      <span className="truncate">{c.message}</span>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11.5px] text-[#34D399]">
                      {c.check} · {c.timeAgo}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <AnimatePresence initial={false}>
              {showRepoControls && workflow.status !== 'Verified' && (
                <motion.div
                  key="repo-controls-drawer"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: PRECISION_EASE }}
                  className="space-y-3 border-t border-white/[0.08] bg-[#0D0D10] p-4"
                >
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onStructuredCliEvent(workflow.id, 'ci-commit')
                      }
                      className="inline-flex h-7 items-center gap-1.5 border border-white/[0.12] bg-[#09090B] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                    >
                      <GitBranch
                        className="h-3 w-3 text-[#34D399]"
                        aria-hidden="true"
                      />
                      Push green commit
                    </button>
                    <button
                      type="button"
                      onClick={() => onStructuredCliEvent(workflow.id, 'ci-probe')}
                      className="inline-flex h-7 items-center gap-1.5 border border-white/[0.12] bg-[#09090B] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                    >
                      <Play
                        className="h-3 w-3 text-[#34D399]"
                        aria-hidden="true"
                      />
                      Run CI &amp; preview check
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStructuredCliEvent(workflow.id, 'regression')
                      }
                      className="inline-flex h-7 items-center gap-1.5 border border-[#F59E0B]/30 bg-[#F59E0B]/[0.07] px-2.5 text-[11.5px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15"
                    >
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Flag issue
                    </button>
                  </div>

                  <form onSubmit={handleCommitSubmit} className="flex gap-2">
                    <label htmlFor={`insp-commit-${workflow.id}`} className="sr-only">
                      Commit message
                    </label>
                    <input
                      id={`insp-commit-${workflow.id}`}
                      type="text"
                      value={commitMessage}
                      onChange={(e) => {
                        setCommitMessage(e.target.value);
                        if (commitError) setCommitError(null);
                      }}
                      placeholder="Add a commit message…"
                      className="h-8 min-w-0 flex-1 border border-white/[0.1] bg-[#09090B] px-2.5 text-[12px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-8 shrink-0 items-center gap-1 border border-white/[0.14] bg-white/[0.05] px-3 text-[12px] font-medium text-[#FAFAFA] hover:bg-white/[0.1]"
                    >
                      Push
                    </button>
                  </form>
                  {commitError && (
                    <p role="alert" className="text-[11.5px] text-[#F59E0B]">
                      {commitError}
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {(workflow.recoveryLog ?? []).length > 0 && (
              <div className="border-t border-white/[0.08]">
                <button
                  type="button"
                  aria-expanded={recoveryOpen}
                  onClick={() => setRecoveryOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between px-4 py-2 text-[12px] text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                    Past fixes ({(workflow.recoveryLog ?? []).length})
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      recoveryOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                <AnimatePresence initial={false}>
                  {recoveryOpen && (
                    <motion.div
                      key="recovery-log-drawer"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: PRECISION_EASE }}
                      className="divide-y divide-white/[0.06] border-t border-white/[0.06] bg-[#0D0D10]"
                    >
                      {(workflow.recoveryLog ?? []).map((rec) => (
                        <div key={rec.id} className="px-4 py-2.5 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-mono-tabular font-medium ${
                                rec.ciRestored ? 'text-[#34D399]' : 'text-[#F59E0B]'
                              }`}
                            >
                              {rec.ciRestored ? 'Resolved' : 'Open issue'}
                            </span>
                            <span className="font-mono-tabular text-[#71717A]">
                              {rec.resolvedByName} · {rec.timestamp}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-[#E4E4E7]">
                            {rec.trigger}
                          </p>
                          <p className="mt-0.5 text-[#A1A1AA]">{rec.resolution}</p>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </section>

          {/* 4. Review Notes & Comments */}
          <section className="border border-white/[0.1] bg-[#09090B]">
            <div className="border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5 text-[12.5px] font-semibold text-[#FAFAFA]">
              <span className="inline-flex items-center gap-1.5">
                <MessageSquarePlus className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                Review notes ({(workflow.reviewNotes ?? []).length})
              </span>
            </div>

            <div className="space-y-3 p-4">
              {(workflow.reviewNotes ?? []).length > 0 && (
                <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#0D0D10]">
                  {(workflow.reviewNotes ?? []).map((rn) => (
                    <div key={rn.id} className="px-3.5 py-2.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#FAFAFA]">
                          {rn.authorName} · {rn.role}
                        </span>
                        <span
                          className={`font-mono-tabular ${
                            rn.verdict === 'approved'
                              ? 'text-[#34D399]'
                              : rn.verdict === 'changes-requested'
                              ? 'text-[#F59E0B]'
                              : 'text-[#A1A1AA]'
                          }`}
                        >
                          {rn.verdict}
                        </span>
                      </div>
                      <p className="mt-1 text-[#A1A1AA]">{rn.note}</p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleReviewSubmit} className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Review verdict"
                    value={reviewVerdict}
                    onChange={(e) =>
                      setReviewVerdict(
                        e.target.value as DeliverableReviewVerdict
                      )
                    }
                    className="h-8 border border-white/[0.1] bg-[#0D0D10] px-2.5 text-[12px] text-[#FAFAFA] focus:outline-none"
                  >
                    <option value="approved">Approve</option>
                    <option value="comment">Comment</option>
                    <option value="changes-requested">Request changes</option>
                  </select>
                  <input
                    type="text"
                    value={reviewNoteText}
                    onChange={(e) => {
                      setReviewNoteText(e.target.value);
                      if (reviewError) setReviewError(null);
                    }}
                    placeholder="Leave a comment or review note…"
                    className="h-8 min-w-[160px] flex-1 border border-white/[0.1] bg-[#0D0D10] px-3 text-[12px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-8 shrink-0 border border-white/[0.14] bg-white/[0.04] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                  >
                    Comment
                  </button>
                </div>
                {reviewError && (
                  <p role="alert" className="text-[11.5px] text-[#F59E0B]">
                    {reviewError}
                  </p>
                )}
              </form>
            </div>
          </section>
        </div>

        {/* Right Sidebar: Gate Action & Studio Launchpad */}
        <aside className="space-y-4">
          {/* Primary Action Card */}
          <div className="border border-white/[0.1] bg-[#0D0D10] p-4">
            <div className="text-[11.5px] font-semibold text-[#A1A1AA]">
              Next gate
            </div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#E4E4E7]">
              {nextAction.kind === 'verify-ship'
                ? 'All verification checks passed. Ready for founder review and sign-off.'
                : nextAction.kind === 'run-ci'
                ? 'Build in progress. Run automated checks when commits are ready.'
                : nextAction.kind === 'start-execution'
                ? 'Contract scoped. Move to active build to start logging commits.'
                : nextAction.kind === 'graduate'
                ? 'Verified deliverable ready to publish into the Production Archive.'
                : 'Verified and recorded in the Production Archive.'}
            </p>

            <div className="mt-3 flex flex-col gap-2">
              {nextAction.kind === 'start-execution' && (
                <MagneticButton
                  type="button"
                  onClick={() => onAdvancePhase(workflow.id, 'ai-execution')}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3 text-[12.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {nextAction.label}
                </MagneticButton>
              )}

              {nextAction.kind === 'run-ci' && (
                <MagneticButton
                  type="button"
                  disabled={isCiRunning}
                  onClick={() => onRunCiChecks(workflow.id)}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3 text-[12.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {isCiRunning ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {nextAction.label}
                </MagneticButton>
              )}

              {nextAction.kind === 'verify-ship' && (
                <>
                  <MagneticButton
                    type="button"
                    onClick={() => setShipOpen((prev) => !prev)}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3 text-[12.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve &amp; finish
                  </MagneticButton>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRegressionForm((prev) => !prev);
                      setRegressionError(null);
                    }}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 border border-[#F59E0B]/35 bg-[#F59E0B]/[0.07] px-3 text-[12px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Flag issue
                  </button>
                </>
              )}

              {nextAction.kind === 'graduate' && (
                <button
                  type="button"
                  onClick={() => onGraduateWorkflow(workflow.id)}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 border border-white/[0.16] bg-white/[0.05] px-3 text-[12.5px] font-medium text-[#FAFAFA] hover:border-white/[0.3]"
                >
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-[#34D399]"
                    aria-hidden="true"
                  />
                  {nextAction.label}
                </button>
              )}

              {nextAction.kind === 'none' && (
                <div className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#34D399]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Verified &amp; archived
                </div>
              )}
            </div>
          </div>

          {/* Assignee & Checks Sidebar Box */}
          <div className="divide-y divide-white/[0.08] border border-white/[0.1] bg-[#0D0D10] text-[12.5px]">
            <div className="p-4">
              <label
                htmlFor={`inspector-delegate-${workflow.id}`}
                className="block text-[11.5px] font-semibold text-[#A1A1AA]"
              >
                Assignee
              </label>
              {workflow.status !== 'Verified' ? (
                <select
                  id={`inspector-delegate-${workflow.id}`}
                  aria-label={`Assign ${workflow.title} to collaborator`}
                  value={workflow.assigneePersonId}
                  onChange={(e) => onDelegateTask(workflow.id, e.target.value)}
                  className="mt-2 h-8 w-full border border-white/[0.1] bg-[#09090B] px-2.5 text-[12.5px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
                >
                  {members.map((member) => {
                    const person = people.find((p) => p.id === member.personId);
                    if (!person) return null;
                    return (
                      <option key={member.personId} value={member.personId}>
                        {person.name} ({member.role})
                      </option>
                    );
                  })}
                </select>
              ) : (
                <div className="mt-1.5 font-medium text-[#FAFAFA]">
                  {assignee?.name ?? 'Collaborator'}
                </div>
              )}
            </div>

            <div className="p-4">
              <div className="mb-2 text-[11.5px] font-semibold text-[#A1A1AA]">
                Checks
              </div>
              <VerificationStatus workflow={workflow} isRunning={isCiRunning} />
            </div>

            <div className="space-y-2 p-4">
              <div className="text-[11.5px] font-semibold text-[#A1A1AA]">
                Open in
              </div>
              {onOpenWorkGraph && (
                <button
                  type="button"
                  onClick={() => onOpenWorkGraph(workflow.id)}
                  className="flex w-full items-center justify-between border border-white/[0.1] bg-[#09090B] px-3 py-2 text-[12px] font-medium text-[#E4E4E7] transition-colors hover:border-white/[0.24] hover:text-[#FAFAFA]"
                >
                  <span className="inline-flex items-center gap-2">
                    <GitBranch className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                    Flowchart view
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                </button>
              )}
              {onOpenAiStudio && (
                <button
                  type="button"
                  onClick={() => onOpenAiStudio(workflow.id)}
                  className="flex w-full items-center justify-between border border-white/[0.1] bg-[#09090B] px-3 py-2 text-[12px] font-medium text-[#34D399] transition-colors hover:border-[#34D399]/40"
                >
                  <span className="inline-flex items-center gap-2">
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    AI Studio
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onInspectPerson(workflow.assigneePersonId)}
                className="flex w-full items-center justify-between border border-white/[0.1] bg-[#09090B] px-3 py-2 text-[12px] font-medium text-[#D4D4D8] transition-colors hover:border-white/[0.24] hover:text-[#FAFAFA]"
              >
                <span>Collaborator profile</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
