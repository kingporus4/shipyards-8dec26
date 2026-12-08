import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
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
import { VerificationStatus } from './VerificationStatus';

function statusAccentClass(status: WorkflowStatus): string {
  switch (status) {
    case 'Verified':
      return 'text-[#34D399]';
    case 'Checks Passing':
      return 'text-[#E4E4E7]';
    case 'Executing':
      return 'text-[#F59E0B]';
    default:
      return 'text-[#A1A1AA]';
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
    <div
      data-testid="workflow-inspector"
      className="flex flex-col border border-white/[0.08] bg-[#09090B]"
    >
      {/* Inspector Header */}
      <div className="border-b border-white/[0.08] bg-[#0D0D10] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-mono-tabular flex flex-wrap items-center gap-2 text-[11.5px]">
              <span
                className={`font-semibold ${statusAccentClass(workflow.status)}`}
              >
                {workflow.status}
              </span>
              <span aria-hidden="true" className="text-[#52525B]">
                ·
              </span>
              <code className="truncate text-[#A1A1AA]">
                {workflow.branchName}
              </code>
              {workflow.sandboxProbeStatus && (
                <>
                  <span aria-hidden="true" className="text-[#52525B]">
                    ·
                  </span>
                  <span
                    className={
                      workflow.sandboxProbeStatus === 'Live 200 OK'
                        ? 'text-[#34D399]'
                        : 'text-[#F59E0B]'
                    }
                  >
                    {workflow.sandboxProbeStatus}
                  </span>
                </>
              )}
            </div>
            <h3 className="mt-1.5 text-[18px] leading-snug font-bold tracking-[-0.02em] text-[#FAFAFA]">
              {workflow.title}
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <VerificationStatus workflow={workflow} isRunning={isCiRunning} />
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close deliverable details"
                className="grid h-7 w-7 place-items-center border border-white/[0.1] text-[#A1A1AA] transition-colors hover:border-white/[0.2] hover:text-[#FAFAFA]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Row A: Owner & Profile */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {workflow.status !== 'Verified' ? (
              <div className="flex min-w-0 items-center gap-2">
                <label
                  htmlFor={`inspector-delegate-${workflow.id}`}
                  className="shrink-0 text-[11.5px] text-[#71717A]"
                >
                  Owner
                </label>
                <select
                  id={`inspector-delegate-${workflow.id}`}
                  aria-label={`Assign ${workflow.title} to collaborator`}
                  value={workflow.assigneePersonId}
                  onChange={(e) => onDelegateTask(workflow.id, e.target.value)}
                  className="h-7 max-w-[230px] truncate border border-white/[0.1] bg-[#09090B] px-2 text-[12px] text-[#FAFAFA] focus:border-[hsl(var(--ring))] focus:outline-none"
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
              </div>
            ) : (
              <span className="text-[12px] text-[#A1A1AA]">
                Shipped by{' '}
                <strong className="font-medium text-[#FAFAFA]">
                  {assignee?.name ?? 'Collaborator'}
                </strong>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onInspectPerson(workflow.assigneePersonId)}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11.5px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:underline"
          >
            Profile
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {/* Row B: Next Decision / Action Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.05] pt-3">
          <span className="text-[11.5px] text-[#71717A]">
            {nextAction.kind === 'verify-ship'
              ? 'CI passed · Ready for final sign-off'
              : nextAction.kind === 'run-ci'
              ? 'Implementation in progress'
              : nextAction.kind === 'start-execution'
              ? 'Spec locked · Start build phase'
              : nextAction.kind === 'graduate'
              ? 'Verified release ready to publish'
              : 'Release archived in Showcase'}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {nextAction.kind === 'start-execution' && (
              <button
                type="button"
                onClick={() => onAdvancePhase(workflow.id, 'ai-execution')}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {nextAction.label}
              </button>
            )}

            {nextAction.kind === 'run-ci' && (
              <button
                type="button"
                disabled={isCiRunning}
                onClick={() => onRunCiChecks(workflow.id)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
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
              </button>
            )}

            {nextAction.kind === 'verify-ship' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowRegressionForm((prev) => !prev);
                    setRegressionError(null);
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-[#F59E0B]/35 bg-[#F59E0B]/[0.08] px-2.5 text-[12px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15"
                >
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Flag regression
                </button>
                <button
                  type="button"
                  onClick={() => setShipOpen((prev) => !prev)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify &amp; ship
                </button>
              </>
            )}

            {nextAction.kind === 'graduate' && (
              <button
                type="button"
                onClick={() => onGraduateWorkflow(workflow.id)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-white/[0.16] bg-white/[0.05] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-white/[0.3]"
              >
                <CheckCircle2
                  className="h-3.5 w-3.5 text-[#34D399]"
                  aria-hidden="true"
                />
                {nextAction.label}
              </button>
            )}

            {nextAction.kind === 'none' && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-[#34D399]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Verified &amp; in Showcase
              </span>
            )}
          </div>
        </div>

        {/* Inline Founder Sign-off Form */}
        {shipOpen && workflow.status === 'Checks Passing' && (
          <div className="mt-3 space-y-2.5 border border-[#10B981]/30 bg-[#09090B] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="inspector-ship-quote"
                className="text-[11.5px] font-medium text-[#34D399]"
              >
                Owner Sign-Off · Ships to {yardName} Archive &amp; Updates Builder Tier
              </label>
              <div
                role="group"
                aria-label="Founder satisfaction rating"
                className="inline-flex border border-white/[0.1] bg-[#111114]"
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
                      className={`font-mono-tabular h-6 px-2 text-[11px] font-medium transition-colors ${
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
                placeholder="Optional sign-off note for Showcase & Directory…"
                className="h-8 min-w-[180px] flex-1 border border-white/[0.12] bg-[#111114] px-2.5 text-[12px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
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
                className="h-8 shrink-0 bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
              >
                Confirm Ship
              </button>
            </div>
          </div>
        )}

        {/* Inline Regression Form */}
        {showRegressionForm && workflow.status === 'Checks Passing' && (
          <form
            onSubmit={handleRegressionSubmit}
            className="mt-3 space-y-2 border border-[#F59E0B]/30 bg-[#09090B] p-3.5"
          >
            <label
              htmlFor={`insp-reg-${workflow.id}`}
              className="block text-[11.5px] font-medium text-[#F59E0B]"
            >
              Describe failing requirement to return deliverable to Execution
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
                placeholder="e.g. Multi-year CPI cap boundary mismatch"
                className="h-8 min-w-[180px] flex-1 border border-white/[0.12] bg-[#111114] px-2.5 text-[12px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
              />
              <button
                type="submit"
                className="h-8 shrink-0 bg-[#F59E0B] px-3 text-[12px] font-semibold text-[#09090B] hover:bg-[#FBBF24]"
              >
                Return to Execution
              </button>
            </div>
            {regressionError && (
              <p role="alert" className="text-[11px] text-[#F59E0B]">
                {regressionError}
              </p>
            )}
          </form>
        )}

        {notice && (
          <p
            role="status"
            className={`mt-3 text-[12px] font-medium ${
              notice.includes('blocked') ||
              notice.includes('Dispute') ||
              notice.includes('Regression')
                ? 'text-[#F59E0B]'
                : 'text-[#34D399]'
            }`}
          >
            {notice}
          </p>
        )}
      </div>

      {/* Inspector Body */}
      <div className="divide-y divide-white/[0.06]">
        {/* 1. Spec Contract + Interactive Staging Audit */}
        <section className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#71717A]">
            <span className="font-medium text-[#A1A1AA]">
              Specification &amp; Acceptance Contract
            </span>
            <button
              type="button"
              aria-expanded={previewAuditOpen}
              onClick={() => setPreviewAuditOpen((prev) => !prev)}
              className="font-mono-tabular inline-flex items-center gap-1.5 text-[#D4D4D8] transition-colors hover:text-[#FAFAFA]"
            >
              <ExternalLink
                className={`h-3 w-3 ${
                  previewAudit.isLive ? 'text-[#34D399]' : 'text-[#A1A1AA]'
                }`}
                aria-hidden="true"
              />
              <span className="underline decoration-white/25 underline-offset-2">
                {workflow.previewUrl}
              </span>
              <ChevronDown
                className={`h-3 w-3 text-[#71717A] transition-transform ${
                  previewAuditOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          {previewAuditOpen && (
            <div
              data-testid="deliverable-preview-audit"
              className="mb-4 border border-white/[0.08] bg-[#0D0D10] p-3.5 text-[11.5px]"
            >
              <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                <span
                  className={`font-medium ${
                    previewAudit.isLive ? 'text-[#34D399]' : 'text-[#F59E0B]'
                  }`}
                >
                  {previewAudit.httpStatus}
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
                      {item.passed ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3 text-[12.5px]">
            <div>
              <div className="text-[11px] font-medium text-[#71717A]">
                01. Domain constraint
              </div>
              <p className="mt-0.5 leading-relaxed text-[#E4E4E7]">
                {workflow.domainConstraint}
              </p>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#71717A]">
                02. Architectural boundary
              </div>
              <p className="mt-0.5 leading-relaxed text-[#D4D4D8]">
                {workflow.architecturalContract}
              </p>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#34D399]">
                03. Definition of Done
              </div>
              <p className="mt-0.5 leading-relaxed text-[#D4D4D8]">
                {workflow.definitionOfDone}
              </p>
            </div>
          </div>
        </section>

        {/* 2. Interactive Execution Stages */}
        <section className="p-5">
          <div className="mb-3 flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#A1A1AA]">
              Execution checklist
            </span>
            <span className="font-mono-tabular text-[#71717A]">
              {completedStages}/{workflow.stages.length} steps · {workflow.aiTool}
            </span>
          </div>

          <div className="divide-y divide-white/[0.06] border border-white/[0.08]">
            {workflow.stages.map((stage) => {
              const aiAssisted = isStageAiAssisted(stage);
              return (
                <button
                  key={stage.id}
                  type="button"
                  disabled={workflow.status === 'Verified'}
                  onClick={() => onToggleStage(workflow.id, stage.id)}
                  className="flex w-full items-center justify-between gap-3 bg-[#0D0D10] px-3.5 py-2.5 text-left text-[12.5px] transition-colors hover:bg-white/[0.03] disabled:cursor-default"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`grid h-4 w-4 shrink-0 place-items-center border ${
                        stage.completed
                          ? 'border-[#10B981] bg-[#10B981]/20 text-[#34D399]'
                          : 'border-white/[0.2] bg-transparent'
                      }`}
                    >
                      {stage.completed && (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      )}
                    </span>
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

        {/* 3. Commits & Secondary Git Controls */}
        <section className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#A1A1AA]">
              <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Branch commits ({workflow.commits.length})
            </span>

            {workflow.status !== 'Verified' && (
              <button
                type="button"
                aria-expanded={showRepoControls}
                onClick={() => setShowRepoControls((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#D4D4D8] hover:text-[#FAFAFA]"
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
            <p className="text-[12px] text-[#71717A]">
              No commits synced on {workflow.branchName} yet.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] border border-white/[0.07] bg-[#0D0D10]">
              {workflow.commits.map((c) => (
                <div
                  key={c.sha}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]"
                >
                  <div className="flex min-w-0 items-center gap-2 text-[#E4E4E7]">
                    <code className="font-mono-tabular shrink-0 text-[11px] text-[#71717A]">
                      {c.sha}
                    </code>
                    <span className="truncate">{c.message}</span>
                  </div>
                  <span className="font-mono-tabular shrink-0 text-[11px] text-[#34D399]">
                    {c.check} · {c.timeAgo}
                  </span>
                </div>
              ))}
            </div>
          )}

          {showRepoControls && workflow.status !== 'Verified' && (
            <div className="mt-3 space-y-2.5 border border-white/[0.08] bg-[#111114] p-3.5">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onStructuredCliEvent(workflow.id, 'ci-commit')
                  }
                  className="inline-flex h-7 items-center gap-1 border border-white/[0.12] bg-[#09090B] px-2.5 text-[11px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                >
                  <GitBranch
                    className="h-3 w-3 text-[#34D399]"
                    aria-hidden="true"
                  />
                  Push CI-green commit
                </button>
                <button
                  type="button"
                  onClick={() => onStructuredCliEvent(workflow.id, 'ci-probe')}
                  className="inline-flex h-7 items-center gap-1 border border-white/[0.12] bg-[#09090B] px-2.5 text-[11px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                >
                  <Play
                    className="h-3 w-3 text-[#34D399]"
                    aria-hidden="true"
                  />
                  Run CI &amp; 200 OK probe
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStructuredCliEvent(workflow.id, 'regression')
                  }
                  className="inline-flex h-7 items-center gap-1 border border-[#F59E0B]/30 bg-[#F59E0B]/[0.07] px-2.5 text-[11px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15"
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Flag regression
                </button>
              </div>

              <form onSubmit={handleCommitSubmit} className="flex gap-2">
                <label htmlFor={`insp-commit-${workflow.id}`} className="sr-only">
                  Commit summary
                </label>
                <input
                  id={`insp-commit-${workflow.id}`}
                  type="text"
                  value={commitMessage}
                  onChange={(e) => {
                    setCommitMessage(e.target.value);
                    if (commitError) setCommitError(null);
                  }}
                  placeholder="Log branch commit summary…"
                  className="h-8 min-w-0 flex-1 border border-white/[0.1] bg-[#09090B] px-2.5 text-[12px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex h-8 shrink-0 items-center gap-1 border border-white/[0.14] bg-white/[0.05] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:bg-white/[0.1]"
                >
                  Push
                </button>
              </form>
              {commitError && (
                <p role="alert" className="text-[11px] text-[#F59E0B]">
                  {commitError}
                </p>
              )}
            </div>
          )}
        </section>

        {/* 4. Review Notes & Recovery Log */}
        <section className="space-y-4 p-5">
          <div>
            <div className="mb-2 flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#A1A1AA]">
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                Review sign-off notes ({(workflow.reviewNotes ?? []).length})
              </span>
            </div>

            {(workflow.reviewNotes ?? []).length > 0 && (
              <div className="mb-3 divide-y divide-white/[0.06] border border-white/[0.07] bg-[#0D0D10]">
                {(workflow.reviewNotes ?? []).map((rn) => (
                  <div key={rn.id} className="px-3 py-2 text-[11.5px]">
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
                    <p className="mt-0.5 text-[#A1A1AA]">{rn.note}</p>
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
                  className="h-8 border border-white/[0.1] bg-[#0D0D10] px-2 text-[11.5px] text-[#FAFAFA] focus:outline-none"
                >
                  <option value="approved">Approve Spec / PR</option>
                  <option value="comment">Review note</option>
                  <option value="changes-requested">Request fix</option>
                </select>
                <input
                  type="text"
                  value={reviewNoteText}
                  onChange={(e) => {
                    setReviewNoteText(e.target.value);
                    if (reviewError) setReviewError(null);
                  }}
                  placeholder="Add review note or sign-off…"
                  className="h-8 min-w-[160px] flex-1 border border-white/[0.1] bg-[#0D0D10] px-2.5 text-[11.5px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-8 shrink-0 border border-white/[0.14] bg-white/[0.04] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                >
                  Post
                </button>
              </div>
              {reviewError && (
                <p role="alert" className="text-[11px] text-[#F59E0B]">
                  {reviewError}
                </p>
              )}
            </form>
          </div>

          {(workflow.recoveryLog ?? []).length > 0 && (
            <div className="border-t border-white/[0.06] pt-3.5">
              <div className="mb-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#A1A1AA]">
                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                Recovery history ({(workflow.recoveryLog ?? []).length})
              </div>
              <div className="divide-y divide-white/[0.06] border border-white/[0.07] bg-[#0D0D10]">
                {(workflow.recoveryLog ?? []).map((rec) => (
                  <div key={rec.id} className="px-3 py-2 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono-tabular font-medium ${
                          rec.ciRestored ? 'text-[#34D399]' : 'text-[#F59E0B]'
                        }`}
                      >
                        {rec.ciRestored ? 'Recovered · CI green' : 'Open regression'}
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
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
