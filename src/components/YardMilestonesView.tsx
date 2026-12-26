import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Flag,
  GitCommitHorizontal,
  Plus,
} from 'lucide-react';
import {
  YARD_ROLES,
  type MilestoneStatus,
  type PersonEntity,
  type YardWorkspace,
} from '../data/yardPipelineData';
import {
  buildYardDashboardSummary,
  type CreateMilestoneInput,
  type YardRole,
} from '../utils/yardPipelineLogic';
import {
  PRECISION_EASE,
  PrecisionProgressBar,
} from './PrecisionPrimitives';
import { YardEscrowPanel } from './YardEscrowPanel';

interface YardMilestonesViewProps {
  yard: YardWorkspace;
  actingPerson: PersonEntity;
  actingRole: YardRole | null;
  onCreateMilestone: (input: CreateMilestoneInput) => { error?: string };
  onToggleMilestone: (milestoneId: string) => void;
  onReleaseEscrowPhase: (phase: 1 | 2 | 3) => void;
  onRaiseDisputeHold: (reason: string) => void;
  onClearDisputeHold: () => void;
  onInspectWorkflow: (workflowId: string) => void;
}

function milestoneStatusColor(status: MilestoneStatus): string {
  switch (status) {
    case 'Completed':
      return 'text-[#34D399]';
    case 'In Progress':
      return 'text-[#E4E4E7]';
    default:
      return 'text-[#A1A1AA]';
  }
}

function formatMilestoneWindow(
  targetWindow: string,
  effectiveStatus: MilestoneStatus
): string {
  const normalizedStatus = effectiveStatus.trim().toLowerCase();
  const segments = targetWindow
    .split('·')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg.toLowerCase() !== normalizedStatus);
  return segments.join(' · ');
}

export function YardMilestonesView({
  yard,
  actingPerson,
  actingRole,
  onCreateMilestone,
  onToggleMilestone,
  onReleaseEscrowPhase,
  onRaiseDisputeHold,
  onClearDisputeHold,
  onInspectWorkflow,
}: YardMilestonesViewProps) {
  const [showMilestoneForm, setShowMilestoneForm] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msWindow, setMsWindow] = useState('Week 3 · Target');
  const [msRole, setMsRole] = useState<YardRole>(
    actingRole ?? 'Founder / Product owner'
  );
  const [msLinkedWorkflowId, setMsLinkedWorkflowId] = useState('');
  const [msSummary, setMsSummary] = useState('');
  const [msError, setMsError] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<string>('all');

  const summary = useMemo(
    () => buildYardDashboardSummary(yard, actingPerson.id),
    [yard, actingPerson.id]
  );

  const filteredCommits = useMemo(() => {
    if (branchFilter === 'all') return summary.recentCommits;
    return summary.recentCommits.filter((c) => c.branchName === branchFilter);
  }, [summary.recentCommits, branchFilter]);

  function handleMilestoneSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = onCreateMilestone({
      title: msTitle,
      targetWindow: msWindow,
      ownerRole: msRole,
      summary: msSummary,
      linkedWorkflowId: msLinkedWorkflowId || undefined,
    });
    if (res.error) {
      setMsError(res.error);
      return;
    }
    setMsTitle('');
    setMsSummary('');
    setMsLinkedWorkflowId('');
    setMsError(null);
    setShowMilestoneForm(false);
  }

  return (
    <div className="space-y-6">
      {/* 1. 3-Phase Escrow & Staging Verification Gate */}
      {yard.escrow && (
        <YardEscrowPanel
          escrow={yard.escrow}
          onReleasePhase={onReleaseEscrowPhase}
          onRaiseDispute={onRaiseDisputeHold}
          onClearDispute={onClearDisputeHold}
        />
      )}

      {/* 2. Delivery Milestones + Recent Commits 2-Column Balance */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.85fr)]">
        {/* Project Milestones */}
        <section
          aria-label="Project milestones"
          className="border border-white/[0.08] bg-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Flag className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
              <div>
                <h3 className="text-[14.5px] font-semibold text-[#FAFAFA]">
                  Project milestones ({summary.completedMilestones}/
                  {summary.milestones.length})
                </h3>
                <p className="text-[11.5px] text-[#71717A]">
                  Linked directly to verified workspace deliverables
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-expanded={showMilestoneForm}
              onClick={() => {
                setShowMilestoneForm((prev) => !prev);
                setMsError(null);
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-white/[0.12] bg-white/[0.04] px-3 text-[12px] font-medium text-[#FAFAFA] hover:border-white/[0.22] hover:bg-white/[0.08]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add milestone
            </button>
          </div>

          <AnimatePresence initial={false}>
            {showMilestoneForm && (
              <motion.form
                key="milestone-create-form"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: PRECISION_EASE }}
                onSubmit={handleMilestoneSubmit}
                className="space-y-3 border-b border-white/[0.08] bg-[#111114] p-5"
              >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ms-title"
                    className="block text-[12px] font-medium text-[#D4D4D8]"
                  >
                    Milestone title
                  </label>
                  <input
                    id="ms-title"
                    type="text"
                    value={msTitle}
                    onChange={(e) => {
                      setMsTitle(e.target.value);
                      if (msError) setMsError(null);
                    }}
                    placeholder="e.g. M4 · Broker beta launch readiness"
                    className="mt-1 h-8 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ms-window"
                    className="block text-[12px] font-medium text-[#D4D4D8]"
                  >
                    Target window
                  </label>
                  <input
                    id="ms-window"
                    type="text"
                    value={msWindow}
                    onChange={(e) => setMsWindow(e.target.value)}
                    placeholder="e.g. Week 4 · Target"
                    className="mt-1 h-8 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ms-role"
                    className="block text-[12px] font-medium text-[#D4D4D8]"
                  >
                    Owner role
                  </label>
                  <select
                    id="ms-role"
                    value={msRole}
                    onChange={(e) => setMsRole(e.target.value as YardRole)}
                    className="mt-1 h-8 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:outline-none"
                  >
                    {YARD_ROLES.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.role}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="ms-linked-wf"
                    className="block text-[12px] font-medium text-[#D4D4D8]"
                  >
                    Linked deliverable (optional)
                  </label>
                  <select
                    id="ms-linked-wf"
                    value={msLinkedWorkflowId}
                    onChange={(e) => setMsLinkedWorkflowId(e.target.value)}
                    className="mt-1 h-8 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:outline-none"
                  >
                    <option value="">Standalone milestone</option>
                    {yard.workflows.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ms-summary"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Milestone summary
                </label>
                <input
                  id="ms-summary"
                  type="text"
                  value={msSummary}
                  onChange={(e) => {
                    setMsSummary(e.target.value);
                    if (msError) setMsError(null);
                  }}
                  placeholder="e.g. All tenant isolation checks and PDF tearsheets verified."
                  className="mt-1 h-8 w-full border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none"
                />
              </div>

              {msError && (
                <p role="alert" className="text-[12px] text-[#F59E0B]">
                  {msError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMilestoneForm(false)}
                  className="inline-flex h-8 items-center border border-white/[0.12] px-3 text-[12px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex h-8 items-center bg-[#FAFAFA] px-3.5 text-[12px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                >
                  Save milestone
                </button>
              </div>
              </motion.form>
            )}
          </AnimatePresence>

          {summary.milestones.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-[#71717A]">
              No milestones added yet for {yard.name}.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {summary.milestones.map((item, idx) => {
                const {
                  milestone,
                  effectiveStatus,
                  linkedTotal,
                  linkedVerified,
                  progressPct,
                } = item;
                const isDone = effectiveStatus === 'Completed';

                return (
                  <motion.div
                    key={milestone.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.24,
                      delay: Math.min(idx * 0.04, 0.2),
                      ease: PRECISION_EASE,
                    }}
                    data-testid={`milestone-row-${milestone.id}`}
                    className="px-5 py-4 transition-colors hover:bg-[#0D0D10]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono-tabular flex flex-wrap items-center gap-2 text-[11px] text-[#71717A]">
                          <span
                            className={`font-semibold ${milestoneStatusColor(
                              effectiveStatus
                            )}`}
                          >
                            {effectiveStatus}
                          </span>
                          {formatMilestoneWindow(
                            milestone.targetWindow,
                            effectiveStatus
                          ) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {formatMilestoneWindow(
                                  milestone.targetWindow,
                                  effectiveStatus
                                )}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{milestone.ownerRole}</span>
                        </div>
                        <h4 className="mt-1 text-[14px] font-semibold text-[#FAFAFA]">
                          {milestone.title}
                        </h4>
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#A1A1AA]">
                          {milestone.summary}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleMilestone(milestone.id)}
                        aria-label={
                          isDone
                            ? `Reopen ${milestone.title}`
                            : `Mark ${milestone.title} complete`
                        }
                        className={`inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap border px-2.5 text-[11.5px] font-medium transition-colors ${
                          isDone
                            ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#34D399]'
                            : 'border-white/[0.12] bg-white/[0.04] text-[#D4D4D8] hover:border-white/[0.22] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        ) : (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        )}
                        {isDone ? 'Completed' : 'Mark complete'}
                      </button>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <PrecisionProgressBar
                        pct={progressPct}
                        tone={isDone ? 'emerald' : 'pearl'}
                        heightClass="h-[2px]"
                        className="flex-1"
                      />
                      <span className="font-mono-tabular shrink-0 text-[11px] text-[#71717A]">
                        {linkedTotal > 0
                          ? `${linkedVerified}/${linkedTotal} verified · ${progressPct}%`
                          : `${progressPct}%`}
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Branch Commits */}
        <section
          aria-label="Recent repository commits"
          className="border border-white/[0.08] bg-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <GitCommitHorizontal
                className="h-4 w-4 shrink-0 text-[#A1A1AA]"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-[14.5px] font-semibold text-[#FAFAFA]">
                  Repository commits
                </h3>
                <p className="text-[11.5px] text-[#71717A]">
                  Read-only GitHub branch sync
                </p>
              </div>
            </div>

            <select
              aria-label="Filter commits by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-7 max-w-[180px] truncate border border-white/[0.1] bg-[#111114] px-2 text-[11.5px] text-[#FAFAFA] focus:outline-none"
            >
              <option value="all">All branches</option>
              {yard.workflows.map((w) => (
                <option key={w.id} value={w.branchName}>
                  {w.branchName}
                </option>
              ))}
            </select>
          </div>

          {filteredCommits.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-[#71717A]">
              No commits synced on this branch yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredCommits.map((commit) => (
                <div
                  key={`${commit.workflowId}-${commit.sha}`}
                  className="px-5 py-3"
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <code className="font-mono-tabular shrink-0 text-[#D4D4D8]">
                        {commit.sha}
                      </code>
                      <span className="font-mono-tabular truncate text-[#71717A]">
                        {commit.branchName}
                      </span>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[#34D399]">
                      {commit.check}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] font-medium text-[#E4E4E7]">
                    {commit.message}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
                    <span>
                      {commit.authorName} · {commit.timeAgo}
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectWorkflow(commit.workflowId)}
                      className="truncate text-[#A1A1AA] hover:text-[#FAFAFA] hover:underline"
                    >
                      {commit.workflowTitle}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
