import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Eye,
  Loader2,
  Play,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  PersonEntity,
  WorkflowDeliverable,
} from '../data/yardPipelineData';
import {
  PIPELINE_PHASES,
  groupWorkflowsByPhase,
  isStageAiAssisted,
  type PipelinePhaseId,
} from '../utils/yardPipelineLogic';
import {
  PRECISION_EASE,
  SpotlightSurface,
} from './PrecisionPrimitives';

interface WorkflowPipelineProps {
  workflows: WorkflowDeliverable[];
  people: PersonEntity[];
  ciRunningId: string | null;
  phaseNotice: string | null;
  onToggleStage: (workflowId: string, stageId: string) => void;
  onAdvancePhase: (workflowId: string, targetPhase: PipelinePhaseId) => void;
  onRunCiChecks: (workflowId: string) => void;
  onInspectWorkflow: (workflowId: string) => void;
  onOpenAssignModal: () => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function WorkflowPipeline({
  workflows,
  people,
  ciRunningId,
  phaseNotice,
  onToggleStage,
  onAdvancePhase,
  onRunCiChecks,
  onInspectWorkflow,
  onOpenAssignModal,
}: WorkflowPipelineProps) {
  const [highlightAiSteps, setHighlightAiSteps] = useState(true);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [draggedWorkflowId, setDraggedWorkflowId] = useState<string | null>(
    null
  );
  const [dragOverPhase, setDragOverPhase] = useState<PipelinePhaseId | null>(
    null
  );

  const availableRoles = useMemo(() => {
    const unique = new Set<string>();
    for (const wf of workflows) {
      unique.add(wf.assigneeRole);
    }
    return Array.from(unique);
  }, [workflows]);

  const filteredWorkflows = useMemo(() => {
    if (roleFilter === 'all') return workflows;
    return workflows.filter((w) => w.assigneeRole === roleFilter);
  }, [workflows, roleFilter]);

  const groupedByPhase = useMemo(
    () => groupWorkflowsByPhase(filteredWorkflows),
    [filteredWorkflows]
  );

  const aiStageStats = useMemo(() => {
    let totalStages = 0;
    let aiStages = 0;
    let completedAiStages = 0;

    for (const wf of filteredWorkflows) {
      for (const stage of wf.stages) {
        totalStages += 1;
        if (isStageAiAssisted(stage)) {
          aiStages += 1;
          if (stage.completed) {
            completedAiStages += 1;
          }
        }
      }
    }

    return { totalStages, aiStages, completedAiStages };
  }, [filteredWorkflows]);

  function handleDrop(targetPhase: PipelinePhaseId) {
    if (draggedWorkflowId) {
      onAdvancePhase(draggedWorkflowId, targetPhase);
    }
    setDraggedWorkflowId(null);
    setDragOverPhase(null);
  }

  return (
    <div data-testid="workflow-pipeline-board" className="space-y-4">
      {/* Pipeline Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#E4E4E7]">
            <Cpu
              className="h-3.5 w-3.5 text-[#D4D4D8]"
              aria-hidden="true"
            />
            <span className="font-mono-tabular">
              {aiStageStats.completedAiStages}/{aiStageStats.aiStages}
            </span>{' '}
            AI-assisted steps completed
          </span>
          <span aria-hidden="true" className="text-[#52525B]">
            ·
          </span>
          <span className="font-mono-tabular text-[#71717A]">
            {filteredWorkflows.length}{' '}
            {filteredWorkflows.length === 1 ? 'deliverable' : 'deliverables'}{' '}
            across 4 phases
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-pressed={highlightAiSteps}
            onClick={() => setHighlightAiSteps((prev) => !prev)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border px-2.5 text-[12px] font-medium transition-colors ${
              highlightAiSteps
                ? 'border-white/[0.24] bg-white/[0.08] text-[#FAFAFA]'
                : 'border-white/[0.1] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            Highlight AI steps
          </button>

          <div className="flex items-center gap-1.5 border border-white/[0.08] bg-[#09090B] px-2.5 py-1">
            <label
              htmlFor="pipeline-role-filter"
              className="text-[11.5px] text-[#71717A]"
            >
              Role
            </label>
            <select
              id="pipeline-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="bg-transparent text-[12px] font-medium text-[#FAFAFA] focus:outline-none"
            >
              <option value="all" className="bg-[#111114]">
                All roles
              </option>
              {availableRoles.map((role) => (
                <option key={role} value={role} className="bg-[#111114]">
                  {role}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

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

      {/* 4-Phase Kanban Grid */}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {PIPELINE_PHASES.map((phase) => {
          const items = groupedByPhase[phase.id];
          const isDropTarget = dragOverPhase === phase.id;

          return (
            <section
              key={phase.id}
              data-testid={`pipeline-col-${phase.id}`}
              aria-label={`${phase.label} phase`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverPhase !== phase.id) {
                  setDragOverPhase(phase.id);
                }
              }}
              onDragLeave={() => {
                if (dragOverPhase === phase.id) {
                  setDragOverPhase(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(phase.id);
              }}
              className={`border p-3.5 transition-colors ${
                isDropTarget
                  ? 'border-white/[0.3] bg-[#141418]'
                  : 'border-white/[0.08] bg-[#09090B]'
              }`}
            >
              {/* Column Header */}
              <div className="mb-3 flex items-start justify-between gap-2 border-b border-white/[0.06] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] font-medium text-[#71717A]">
                      {phase.step}.
                    </span>
                    <h3 className="text-[13.5px] font-semibold text-[#FAFAFA]">
                      {phase.label}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[#71717A]">
                    {phase.description}
                  </p>
                </div>
                <span className="font-mono-tabular text-[12px] font-semibold text-[#A1A1AA]">
                  {items.length}
                </span>
              </div>

              {/* Phase Cards */}
              {items.length === 0 ? (
                <div className="border border-dashed border-white/[0.08] px-3 py-6 text-center">
                  <p className="text-[12px] text-[#71717A]">
                    No work in {phase.label}
                  </p>
                  {phase.id === 'backlog' && (
                    <button
                      type="button"
                      onClick={onOpenAssignModal}
                      className="mt-2.5 inline-flex h-7 items-center gap-1 border border-white/[0.1] px-2.5 text-[11.5px] font-medium text-[#D4D4D8] hover:border-white/[0.2] hover:text-[#FAFAFA]"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Scope task
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((wf) => {
                    const assignee = people.find(
                      (p) => p.id === wf.assigneePersonId
                    );
                    const doneCount = wf.stages.filter(
                      (s) => s.completed
                    ).length;
                    const aiStepCount = wf.stages.filter((s) =>
                      isStageAiAssisted(s)
                    ).length;
                    const isCiRunning = ciRunningId === wf.id;

                    return (
                      <motion.article
                        key={wf.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, ease: PRECISION_EASE }}
                        draggable={wf.status !== 'Verified'}
                        onDragStart={() => setDraggedWorkflowId(wf.id)}
                        onDragEnd={() => {
                          setDraggedWorkflowId(null);
                          setDragOverPhase(null);
                        }}
                        data-testid={`pipeline-card-${wf.id}`}
                        className="border border-white/[0.08] bg-[#111114] transition-colors hover:border-white/[0.2]"
                      >
                        <SpotlightSurface className="p-3.5" intensity={0.05}>
                        {/* Kicker Metadata (Zero-Pill) */}
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-[#A1A1AA]">
                            {wf.assigneeRole} · {assignee?.name ?? 'Assigned'}
                          </span>
                          <span className="font-mono-tabular shrink-0 text-[#71717A]">
                            {doneCount}/{wf.stages.length}
                          </span>
                        </div>

                        <h4 className="mt-1.5 text-[13.5px] leading-snug font-semibold text-[#FAFAFA]">
                          {wf.title}
                        </h4>

                        <div className="font-mono-tabular mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
                          <span className="truncate">{wf.branchName}</span>
                          <span className="shrink-0 text-[#D4D4D8]">
                            {aiStepCount} AI {aiStepCount === 1 ? 'step' : 'steps'}
                          </span>
                        </div>

                        {/* Interactive Stage Checklist Highlighting AI-Assisted Steps */}
                        <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-2.5">
                          {wf.stages.map((stage) => {
                            const aiAssisted = isStageAiAssisted(stage);
                            const emphasizeAi = highlightAiSteps && aiAssisted;

                            return (
                              <button
                                key={stage.id}
                                type="button"
                                disabled={wf.status === 'Verified'}
                                onClick={() => onToggleStage(wf.id, stage.id)}
                                data-ai-assisted={aiAssisted ? 'true' : 'false'}
                                className={`flex w-full items-start gap-2 border px-2 py-1.5 text-left transition-colors disabled:cursor-default ${
                                  emphasizeAi
                                    ? 'border-white/[0.16] bg-white/[0.04] hover:border-white/[0.28]'
                                    : 'border-white/[0.05] bg-[#0B0B0E] hover:border-white/[0.12]'
                                }`}
                              >
                                <motion.span
                                  animate={{ scale: stage.completed ? [1, 1.2, 1] : 1 }}
                                  transition={{ duration: 0.26, ease: PRECISION_EASE }}
                                  className={`mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center border transition-colors ${
                                    stage.completed
                                      ? 'border-[#10B981] bg-[#10B981]/20 text-[#34D399]'
                                      : emphasizeAi
                                      ? 'border-white/[0.4] bg-transparent'
                                      : 'border-white/[0.2] bg-transparent'
                                  }`}
                                >
                                  {stage.completed && (
                                    <Check
                                      className="h-2.5 w-2.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                </motion.span>

                                <div className="min-w-0 flex-1">
                                  <div
                                    className={`text-[11.5px] leading-snug ${
                                      stage.completed
                                        ? 'text-[#FAFAFA]'
                                        : 'text-[#D4D4D8]'
                                    }`}
                                  >
                                    {stage.label}
                                  </div>
                                  {aiAssisted ? (
                                    <div
                                      className={`mt-0.5 flex items-center gap-1 text-[10.5px] font-medium ${
                                        emphasizeAi
                                          ? 'text-[#E4E4E7]'
                                          : 'text-[#71717A]'
                                      }`}
                                    >
                                      <Cpu
                                        className="h-2.5 w-2.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                      <span className="truncate">
                                        AI · {stage.aiNote ?? wf.aiTool}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-[#71717A]">
                                      <UserCheck
                                        className="h-2.5 w-2.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                      <span>Human spec / sign-off</span>
                                    </div>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Card Footer: CI Status + Phase Transition + Inspect */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                          <span className="font-mono-tabular text-[11px] text-[#71717A]">
                            {wf.commits.length}{' '}
                            {wf.commits.length === 1 ? 'commit' : 'commits'} · CI{' '}
                            <span
                              className={
                                wf.ciStatus === 'Passed'
                                  ? 'text-[#34D399]'
                                  : 'text-[#F59E0B]'
                              }
                            >
                              {isCiRunning ? 'Running…' : wf.ciStatus}
                            </span>
                          </span>

                          <div className="flex items-center gap-1.5">
                            {phase.id === 'backlog' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAdvancePhase(wf.id, 'ai-execution')
                                }
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap border border-white/[0.16] bg-white/[0.06] px-2 text-[11px] font-medium text-[#FAFAFA] hover:border-white/[0.28] hover:bg-white/[0.1]"
                              >
                                Start AI step
                                <ArrowRight
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              </button>
                            )}

                            {phase.id === 'ai-execution' && (
                              <button
                                type="button"
                                disabled={isCiRunning}
                                onClick={() => onRunCiChecks(wf.id)}
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap border border-white/[0.14] bg-white/[0.04] px-2 text-[11px] font-medium text-[#FAFAFA] hover:border-white/[0.24] hover:bg-white/[0.08] disabled:opacity-50"
                              >
                                {isCiRunning ? (
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Play
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                Run CI checks
                              </button>
                            )}

                            {phase.id === 'ci-review' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAdvancePhase(wf.id, 'verification')
                                }
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap bg-[#FAFAFA] px-2 text-[11px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                              >
                                <ShieldCheck
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Verify & ship
                              </button>
                            )}

                            {phase.id === 'verification' && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#34D399]">
                                <CheckCircle2
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Verified
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => onInspectWorkflow(wf.id)}
                              aria-label={`Inspect ${wf.title}`}
                              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap border border-white/[0.1] px-2 text-[11px] font-medium text-[#A1A1AA] hover:border-white/[0.2] hover:text-[#FAFAFA]"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              Inspect
                            </button>
                          </div>
                        </div>
                        </SpotlightSurface>
                      </motion.article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
