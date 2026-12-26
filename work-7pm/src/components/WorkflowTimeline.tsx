import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  GitBranch,
  Loader2,
  Play,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  PersonEntity,
  WorkflowDeliverable,
} from '../data/yardPipelineData';
import { buildDeliverableTimelineEvents } from '../utils/founderOnboardingLogic';
import { PIPELINE_PHASES, mapStatusToPhase, type PipelinePhaseId } from '../utils/yardPipelineLogic';
import {
  CaliperFrame,
  PRECISION_EASE,
  PRECISION_SPRING,
} from './PrecisionPrimitives';
import { VerificationStatus } from './VerificationStatus';

interface WorkflowTimelineProps {
  workflows: WorkflowDeliverable[];
  people?: PersonEntity[];
  ciRunningId?: string | null;
  phaseNotice?: string | null;
  compact?: boolean;
  onAdvancePhase?: (workflowId: string, targetPhase: PipelinePhaseId) => void;
  onRunCiChecks?: (workflowId: string) => void;
  onInspectWorkflow?: (workflowId: string) => void;
}

export function WorkflowTimeline({
  workflows,
  people = [],
  ciRunningId = null,
  phaseNotice = null,
  compact = false,
  onAdvancePhase,
  onRunCiChecks,
  onInspectWorkflow,
}: WorkflowTimelineProps) {
  const [selectedId, setSelectedId] = useState<string>(workflows[0]?.id ?? '');

  const activeWorkflow =
    workflows.find((w) => w.id === selectedId) ?? workflows[0] ?? null;

  if (!activeWorkflow) {
    return (
      <div className="border border-white/[0.08] bg-[#09090B] p-8 text-center text-[13.5px] text-[#A1A1AA]">
        No workflow deliverables scoped yet. Assign work to generate a live founder timeline.
      </div>
    );
  }

  const currentPhase = mapStatusToPhase(activeWorkflow.status);
  const currentPhaseIdx = PIPELINE_PHASES.findIndex((p) => p.id === currentPhase);
  const timelineEntries = buildDeliverableTimelineEvents(activeWorkflow);
  const assignee = people.find((p) => p.id === activeWorkflow.assigneePersonId);
  const isCiRunning = ciRunningId === activeWorkflow.id;

  return (
    <div data-testid="workflow-timeline" className="space-y-4">
      {/* Deliverable selector when multiple deliverables exist */}
      {workflows.length > 1 && (
        <div
          role="tablist"
          aria-label="Select deliverable timeline"
          className="flex flex-wrap gap-1 border border-white/[0.08] bg-[#09090B] p-1"
        >
          {workflows.map((wf) => {
            const isSelected = wf.id === activeWorkflow.id;
            return (
              <button
                key={wf.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedId(wf.id)}
                className={`relative inline-flex h-8 items-center gap-2 px-3 text-[12px] font-medium transition-colors ${
                  isSelected
                    ? 'text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="timeline-selector-pill"
                    transition={PRECISION_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 border border-white/[0.14] bg-[#16161B]"
                  />
                )}
                <span className="relative z-10 max-w-[220px] truncate">{wf.title}</span>
                <span
                  className={`font-mono-tabular relative z-10 text-[11px] ${
                    wf.status === 'Verified'
                      ? 'text-[#34D399]'
                      : wf.ciStatus === 'Passed'
                      ? 'text-[#E4E4E7]'
                      : 'text-[#F59E0B]'
                  }`}
                >
                  {wf.status}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {phaseNotice && (
        <p
          role="status"
          className={`text-[12.5px] font-medium ${
            phaseNotice.includes('blocked') || phaseNotice.includes('sealed')
              ? 'text-[#F59E0B]'
              : 'text-[#34D399]'
          }`}
        >
          {phaseNotice}
        </p>
      )}

      {/* Main Founder-Readable Timeline Card */}
      <div className="relative overflow-hidden border border-white/[0.08] bg-[#09090B]">
        <CaliperFrame
          tone={activeWorkflow.status === 'Verified' ? 'emerald' : 'neutral'}
        />
        {/* Header & 4-Phase Macro Track */}
        <div className="border-b border-white/[0.08] bg-[#0D0D10] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#A1A1AA]">
                <span className="font-mono-tabular text-[#D4D4D8]">
                  {activeWorkflow.branchName}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {assignee ? `${assignee.name} (${activeWorkflow.assigneeRole})` : activeWorkflow.assigneeRole}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeWorkflow.aiTool}</span>
              </div>
              <h3 className="mt-1.5 text-[17px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
                {activeWorkflow.title}
              </h3>
            </div>

            <VerificationStatus
              workflow={activeWorkflow}
              isRunning={isCiRunning}
            />
          </div>

          {/* Horizontal 4-Phase Pipeline Rail */}
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PIPELINE_PHASES.map((phase, idx) => {
              const isPast = idx < currentPhaseIdx || activeWorkflow.status === 'Verified';
              const isCurrent = idx === currentPhaseIdx && activeWorkflow.status !== 'Verified';
              return (
                <div
                  key={phase.id}
                  className={`border px-3 py-2 ${
                    isPast
                      ? 'border-[#10B981]/30 bg-[#10B981]/[0.06]'
                      : isCurrent
                      ? 'border-white/[0.26] bg-white/[0.05]'
                      : 'border-white/[0.06] bg-[#09090B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-mono-tabular text-[#71717A]">
                      {phase.step}
                    </span>
                    <span
                      className={`font-mono-tabular font-medium ${
                        isPast
                          ? 'text-[#34D399]'
                          : isCurrent
                          ? 'text-[#F59E0B]'
                          : 'text-[#71717A]'
                      }`}
                    >
                      {isPast ? 'Done' : isCurrent ? 'Active' : 'Next'}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] font-medium text-[#FAFAFA]">
                    {phase.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Chronological Step Rail */}
        <div className={compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'}>
          <div className="relative space-y-4 pl-6">
            {/* Continuous hairline spine */}
            <div
              aria-hidden="true"
              className="absolute top-2 bottom-2 left-[7px] w-[1px] bg-white/[0.12]"
            />

            {timelineEntries.map((entry, idx) => {
              const nodeBorder =
                entry.tone === 'emerald'
                  ? 'border-[#34D399] bg-[#09090B] text-[#34D399]'
                  : entry.tone === 'amber'
                  ? 'border-[#F59E0B] bg-[#09090B] text-[#F59E0B]'
                  : 'border-white/[0.24] bg-[#09090B] text-[#71717A]';

              return (
                <motion.div
                  key={`${activeWorkflow.id}-${entry.id}`}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: Math.min(idx * 0.04, 0.24),
                    ease: PRECISION_EASE,
                  }}
                  className="relative flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  {/* Square Architectural Junction Node */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-1 -left-6 grid h-4 w-4 place-items-center border ${nodeBorder}`}
                  >
                    {entry.status === 'completed' ? (
                      <Check className="h-2.5 w-2.5" />
                    ) : entry.status === 'active' ? (
                      <span className="h-1.5 w-1.5 bg-[#F59E0B]" />
                    ) : (
                      <span className="h-1 w-1 bg-white/[0.25]" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono-tabular font-medium text-[#71717A]">
                        {entry.stepNo}. {entry.phaseLabel}
                      </span>
                      {entry.aiAssisted && (
                        <span className="inline-flex items-center gap-1 text-[#D4D4D8]">
                          <Cpu className="h-3 w-3 text-[#A1A1AA]" aria-hidden="true" />
                          {entry.aiTool}
                        </span>
                      )}
                      {entry.aiAssisted === false && (
                        <span className="inline-flex items-center gap-1 text-[#A1A1AA]">
                          <UserCheck className="h-3 w-3" aria-hidden="true" />
                          Human gate
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 text-[13.5px] font-medium text-[#FAFAFA]">
                      {entry.title}
                    </div>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#A1A1AA]">
                      {entry.detail}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                    <span
                      className={`font-mono-tabular inline-flex items-center gap-1 text-[11px] font-medium ${
                        entry.tone === 'emerald'
                          ? 'text-[#34D399]'
                          : entry.tone === 'amber'
                          ? 'text-[#F59E0B]'
                          : 'text-[#71717A]'
                      }`}
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {entry.timestampLabel}
                    </span>
                    {entry.artifactBadge && (
                      <code className="font-mono-tabular inline-flex items-center gap-1 border border-white/[0.08] bg-[#111114] px-2 py-0.5 text-[11px] text-[#D4D4D8]">
                        {entry.artifactBadge.startsWith('git ') ? (
                          <GitBranch className="h-2.5 w-2.5 text-[#A1A1AA]" aria-hidden="true" />
                        ) : (
                          <ExternalLink className="h-2.5 w-2.5 text-[#34D399]" aria-hidden="true" />
                        )}
                        {entry.artifactBadge}
                      </code>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* Optional Live Pipeline Action Bar */}
        {(onAdvancePhase || onRunCiChecks || onInspectWorkflow) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#0D0D10] px-5 py-3.5">
            <span className="font-mono-tabular text-[11.5px] text-[#71717A]">
              {activeWorkflow.commits.length} branch{' '}
              {activeWorkflow.commits.length === 1 ? 'commit' : 'commits'} synced ·{' '}
              {activeWorkflow.previewUrl}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {currentPhase === 'backlog' && onAdvancePhase && (
                <button
                  type="button"
                  onClick={() => onAdvancePhase(activeWorkflow.id, 'ai-execution')}
                  className="inline-flex h-8 items-center gap-1.5 border border-white/[0.16] bg-white/[0.06] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-white/[0.28] hover:bg-white/[0.1]"
                >
                  Start AI execution
                </button>
              )}

              {currentPhase === 'ai-execution' && onRunCiChecks && (
                <button
                  type="button"
                  disabled={isCiRunning}
                  onClick={() => onRunCiChecks(activeWorkflow.id)}
                  className="inline-flex h-8 items-center gap-1.5 border border-white/[0.16] bg-white/[0.06] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-white/[0.28] hover:bg-white/[0.1] disabled:opacity-50"
                >
                  {isCiRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Run CI verification
                </button>
              )}

              {currentPhase === 'ci-review' && onAdvancePhase && (
                <button
                  type="button"
                  onClick={() => onAdvancePhase(activeWorkflow.id, 'verification')}
                  className="inline-flex h-8 items-center gap-1.5 bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify & ship
                </button>
              )}

              {currentPhase === 'verification' && (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#34D399]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified & live
                </span>
              )}

              {onInspectWorkflow && (
                <button
                  type="button"
                  onClick={() => onInspectWorkflow(activeWorkflow.id)}
                  className="inline-flex h-8 items-center border border-white/[0.1] px-2.5 text-[12px] font-medium text-[#A1A1AA] hover:border-white/[0.2] hover:text-[#FAFAFA]"
                >
                  Open full inspector
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
