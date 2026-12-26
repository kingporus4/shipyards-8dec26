import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  GitCommitHorizontal,
  MailCheck,
  ShieldCheck,
  Terminal,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type { BuilderProfile, YardProject } from '../data/shipyardsData';
import { YARD_ROLES } from '../data/yardPipelineData';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from '../utils/founderOnboardingLogic';
import {
  suggestRoleForBuilder,
  type YardRole,
} from '../utils/yardPipelineLogic';
import { MagneticButton } from './MagneticButton';

export type InspectionTarget =
  | { type: 'project'; data: YardProject }
  | { type: 'builder'; data: BuilderProfile };

interface InspectionModalProps {
  target: InspectionTarget | null;
  onClose: () => void;
  onDraftBrief: (prefill: {
    what: string;
    domain: string;
    done: string;
  }) => void;
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  activeYardName?: string;
  activeYardMemberIds?: string[];
  onAddBuilderToYard?: (builder: BuilderProfile, role: YardRole) => void;
  suspendEscape?: boolean;
}

function mapCategoryToDomain(category: YardProject['category']): string {
  switch (category) {
    case 'fintech':
      return 'Fintech';
    case 'health':
      return 'Healthcare';
    case 'commerce':
      return 'Commerce';
    default:
      return 'Other';
  }
}

export function InspectionModal({
  target,
  onClose,
  onDraftBrief,
  customTelemetry,
  activeYardName,
  activeYardMemberIds = [],
  onAddBuilderToYard,
  suspendEscape = false,
}: InspectionModalProps) {
  const [selectedRole, setSelectedRole] = useState<YardRole>('Frontend developer');
  const [addedBuilderId, setAddedBuilderId] = useState<string | null>(null);

  useEffect(() => {
    if (target?.type === 'builder') {
      setSelectedRole(suggestRoleForBuilder(target.data));
      setAddedBuilderId(null);
    }
  }, [target]);

  useEffect(() => {
    if (!target || suspendEscape) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, suspendEscape, onClose]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspection-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-[780px] overflow-y-auto border border-white/[0.12] bg-[#0D0D10] shadow-2xl"
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#09090B] px-6 py-4">
          <span className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
            {target.type === 'project'
              ? `Launch Inspection · Profile #${target.data.berthNo}`
              : `Engineering Profile #${target.data.berth} · Verified Signals`}
          </span>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspection panel"
            className="grid h-8 w-8 place-items-center border border-white/[0.1] text-[#A1A1AA] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {target.type === 'project' ? (
          <div className="space-y-5 p-6">
            <div>
              <h2
                id="inspection-modal-title"
                className="text-[24px] font-bold tracking-[-0.025em] text-[#FAFAFA]"
              >
                {target.data.title}
              </h2>
              <p className="font-mono-tabular mt-1.5 text-[12px] text-[#34D399]">
                {target.data.repoPath} · {target.data.livePreviewLabel}
              </p>
              <p className="mt-3 text-[14.5px] leading-relaxed text-[#D4D4D8]">
                {target.data.description}
              </p>
            </div>

            <div className="grid gap-4 border-y border-white/[0.08] py-4 sm:grid-cols-2">
              <div>
                <h3 className="text-[12px] font-medium text-[#D4D4D8]">
                  Domain context
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#A1A1AA]">
                  {target.data.domainNote}
                </p>
              </div>
              <div>
                <h3 className="text-[12px] font-medium text-[#D4D4D8]">
                  Direction strategy
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#A1A1AA]">
                  {target.data.directionNote}
                </p>
              </div>
            </div>

            <div>
              <h3 className="mb-2.5 text-[12px] font-medium text-[#71717A]">
                Verified commit signals
              </h3>
              <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B]">
                {target.data.commits.map((commit) => (
                  <div
                    key={commit.sha}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5 text-[#E4E4E7]">
                      <GitCommitHorizontal
                        className="h-4 w-4 shrink-0 text-[#A1A1AA]"
                        aria-hidden="true"
                      />
                      <code className="font-mono-tabular text-[11.5px] text-[#71717A]">
                        {commit.sha}
                      </code>
                      <span>{commit.message}</span>
                    </div>
                    <span className="font-mono-tabular text-[11.5px] text-[#34D399]">
                      {commit.check} · {commit.timeAgo}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[13.5px] text-[#A1A1AA]">
                Built by{' '}
                <strong className="font-medium text-[#FAFAFA]">
                  {target.data.builderName}
                </strong>{' '}
                · {target.data.stack}
              </span>
              <MagneticButton
                type="button"
                onClick={() => {
                  onDraftBrief({
                    what: `Scoped v1 similar to ${target.data.title}`,
                    domain: mapCategoryToDomain(target.data.category),
                    done: `Shipped and verified live deployment with core workflows working end-to-end.`,
                  });
                  onClose();
                }}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                Scope Similar with {target.data.builderName}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </MagneticButton>
            </div>
          </div>
        ) : (() => {
          const telemetry = getBuilderTrustTelemetry(target.data.id, customTelemetry);
          const tier = computeDeveloperTier(telemetry);
          const alreadyMember = activeYardMemberIds.includes(target.data.id);
          const justAdded = addedBuilderId === target.data.id;

          return (
          <div className="space-y-4 p-5">
            <div className="flex items-start gap-4">
              <div
                aria-hidden="true"
                className="grid h-12 w-12 shrink-0 place-items-center border border-white/[0.12] bg-[#18181B] text-[15px] font-semibold text-[#FAFAFA]"
              >
                {target.data.initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="inspection-modal-title"
                    className="text-[22px] font-bold tracking-[-0.02em] text-[#FAFAFA]"
                  >
                    {target.data.name}
                  </h2>
                  <span className="font-mono-tabular border border-white/[0.15] bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold text-[#FAFAFA]">
                    {tier.label}
                  </span>
                </div>
                <p className="mt-1 text-[14px] text-[#A1A1AA]">
                  {target.data.domain} · {target.data.location}
                </p>
                <p className="font-mono-tabular mt-1 text-[12px] text-[#71717A]">
                  {target.data.tools}
                </p>
              </div>
              <div className="text-right">
                <div className="tabular-nums text-[22px] leading-none font-semibold text-[#FAFAFA]">
                  ${target.data.rate}
                </div>
                <div className="mt-1 text-[11.5px] text-[#71717A]">
                  per hour
                </div>
              </div>
            </div>

            <div className="grid gap-3 border-y border-white/[0.08] py-4 sm:grid-cols-3">
              <div className="border border-white/[0.07] bg-[#09090B] p-3.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[12px] font-medium text-[#D4D4D8]">
                    Domain
                  </span>
                  <strong className="font-mono-tabular text-[17px] text-[#FAFAFA]">
                    {target.data.scores.domain}
                  </strong>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-[#A1A1AA]">
                  {target.data.evidenceNotes.domain}
                </p>
              </div>

              <div className="border border-white/[0.07] bg-[#09090B] p-3.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[12px] font-medium text-[#A1A1AA]">
                    Direction
                  </span>
                  <strong className="font-mono-tabular text-[17px] text-[#FAFAFA]">
                    {target.data.scores.direction}
                  </strong>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-[#A1A1AA]">
                  {target.data.evidenceNotes.direction}
                </p>
              </div>

              <div className="border border-white/[0.07] bg-[#09090B] p-3.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[12px] font-medium text-[#34D399]">
                    Verification
                  </span>
                  <strong className="font-mono-tabular text-[17px] text-[#FAFAFA]">
                    {target.data.scores.verification}
                  </strong>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-[#A1A1AA]">
                  {target.data.evidenceNotes.verification}
                </p>
              </div>
            </div>

            {/* Developer Hierarchy & Objective Trust Metrics */}
            <div
              data-testid="builder-trust-hierarchy"
              className="border border-white/[0.08] bg-[#09090B]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#FAFAFA]">
                  <ShieldCheck className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
                  Developer Hierarchy &amp; Reliability Metrics
                </div>
                <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                  {tier.nextTierHint} · Trust {tier.compositeTrustScore}/100
                </span>
              </div>

              <div className="grid grid-cols-2 divide-y divide-white/[0.06] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">Launches</div>
                  <div className="font-mono-tabular mt-0.5 text-[15px] font-semibold text-[#FAFAFA]">
                    {telemetry.rawMetrics.completedSandboxes}
                  </div>
                  <div className="text-[10.5px] text-[#A1A1AA]">
                    {telemetry.rawMetrics.codeReviewsAccepted} reviews accepted
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">CI &amp; Uptime</div>
                  <div className="font-mono-tabular mt-0.5 text-[15px] font-semibold text-[#34D399]">
                    {telemetry.rawMetrics.ciPassRatePct}% CI
                  </div>
                  <div className="text-[10.5px] text-[#A1A1AA]">
                    {telemetry.rawMetrics.uptimePct}% delivered uptime
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">Reliability</div>
                  <div className="font-mono-tabular mt-0.5 text-[15px] font-semibold text-[#FAFAFA]">
                    {telemetry.reliabilityPct}% on-time
                  </div>
                  <div className="text-[10.5px] text-[#A1A1AA]">
                    {telemetry.scalabilityTrust.maxConcurrentFeatures} parallel features
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">Satisfaction</div>
                  <div className="font-mono-tabular mt-0.5 text-[15px] font-semibold text-[#FAFAFA]">
                    {telemetry.customerSatisfaction.rating.toFixed(1)} / 5.0
                  </div>
                  <div className="text-[10.5px] text-[#A1A1AA]">
                    {telemetry.customerSatisfaction.reviewCount} founder reviews
                  </div>
                </div>
              </div>

              <p className="border-t border-white/[0.06] px-4 py-2.5 text-[12px] italic text-[#A1A1AA]">
                “{telemetry.customerSatisfaction.latestQuote}” —{' '}
                <span className="not-italic text-[#D4D4D8]">
                  {telemetry.customerSatisfaction.latestFounder}
                </span>
              </p>
            </div>

            {/* CLI Workflow Tracker Telemetry */}
            <div
              data-testid="builder-cli-telemetry"
              className="border border-white/[0.08] bg-[#09090B]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#FAFAFA]">
                  <Terminal className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
                  CLI Workflow Tracker Telemetry
                </div>
                <span className="font-mono-tabular text-[11px] text-[#34D399]">
                  {telemetry.cliTracker.aiIntegrationDepth.primaryTools}
                </span>
              </div>

              <div className="grid grid-cols-2 divide-y divide-white/[0.06] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">Active Concurrency</div>
                  <div className="font-mono-tabular mt-0.5 text-[14px] font-semibold text-[#FAFAFA]">
                    {telemetry.cliTracker.activeConcurrency}/{telemetry.cliTracker.maxSafeConcurrency} live URLs
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">Code Rate</div>
                  <div className="font-mono-tabular mt-0.5 text-[14px] font-semibold text-[#FAFAFA]">
                    {telemetry.cliTracker.commitsPerHour} commits/hr
                  </div>
                  <div className="text-[10px] text-[#71717A]">
                    {telemetry.cliTracker.focusedHours7d}h focused / wk
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">AI Depth</div>
                  <div className="font-mono-tabular mt-0.5 text-[14px] font-semibold text-[#FAFAFA]">
                    {telemetry.cliTracker.aiIntegrationDepth.promptsPerDeliverable} prompts/feat
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] text-[#71717A]">Error Handling</div>
                  <div className="font-mono-tabular mt-0.5 text-[13px] font-semibold text-[#FAFAFA]">
                    {telemetry.cliTracker.errorHandling.primaryMode}
                  </div>
                  <div className="text-[10px] text-[#34D399]">
                    Avg recovery {telemetry.cliTracker.errorHandling.avgRecoveryMinutes}m
                  </div>
                </div>
              </div>
            </div>

            {/* Professional Identity Stamp & Troubleshooting Timeline */}
            <div
              data-testid="builder-identity-stamp"
              className="border border-white/[0.08] bg-[#09090B]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0D0D10] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <MailCheck className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
                  <strong className="font-mono-tabular font-medium text-[#FAFAFA]">
                    {telemetry.identityStamp.verifiedEmail}
                  </strong>
                  <span className="text-[#71717A]">
                    ({telemetry.identityStamp.domainAuthority})
                  </span>
                </div>
                {telemetry.identityStamp.aiAssistedBadge && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#34D399]">
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    {telemetry.identityStamp.aiAssistedBadge}
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-center gap-1.5 border-b border-white/[0.06] px-4 py-2 text-[11.5px] font-medium text-[#A1A1AA]">
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  Incident &amp; Recovery History
                </div>
                <div className="divide-y divide-white/[0.06]">
                  {telemetry.identityStamp.troubleshootingTimeline.map((inc) => (
                    <div key={inc.id} className="px-4 py-3 text-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#FAFAFA]">{inc.symptom}</span>
                        <span className="font-mono-tabular text-[11px] text-[#34D399]">
                          {inc.when} · git {inc.fixSha} · {inc.recoveryMinutes}m fix
                        </span>
                      </div>
                      <p className="mt-1 text-[#A1A1AA]">
                        <strong className="font-medium text-[#D4D4D8]">Root cause:</strong>{' '}
                        {inc.rootCause}
                      </p>
                      <p className="mt-0.5 text-[#A1A1AA]">
                        <strong className="font-medium text-[#D4D4D8]">Resolution:</strong>{' '}
                        {inc.resolution}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="border border-white/[0.08] bg-[#09090B] p-4">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#FAFAFA]">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#34D399]"
                  aria-hidden="true"
                />
                Latest launch: {target.data.latestLaunch.name}
              </div>
              <p className="mt-1.5 text-[13.5px] text-[#A1A1AA]">
                {target.data.latestLaunch.summary}
              </p>
              <code className="font-mono-tabular mt-2 block text-[12px] text-[#34D399]">
                {target.data.latestLaunch.repo}
              </code>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <span
                className={`text-[13px] font-medium ${
                  target.data.waitlist ? 'text-[#F59E0B]' : 'text-[#34D399]'
                }`}
              >
                {target.data.availability}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {onAddBuilderToYard && (
                  <div className="flex items-center border border-white/[0.12] bg-[#09090B]">
                    <select
                      aria-label="Role in active Yard"
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value as YardRole)}
                      className="h-10 bg-transparent px-2.5 text-[12.5px] text-[#D4D4D8] focus:outline-none"
                    >
                      {YARD_ROLES.map((r) => (
                        <option key={r.role} value={r.role} className="bg-[#09090B]">
                          {r.role}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="modal-add-to-yard-btn"
                      onClick={() => {
                        onAddBuilderToYard(target.data, selectedRole);
                        setAddedBuilderId(target.data.id);
                      }}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-l border-white/[0.12] bg-[#141418] px-3 text-[12.5px] font-medium text-[#FAFAFA] transition-colors hover:bg-white/[0.08]"
                    >
                      {justAdded || alreadyMember ? (
                        <Check
                          className="h-3.5 w-3.5 text-[#34D399]"
                          aria-hidden="true"
                        />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      )}
                      {justAdded
                        ? `Added to ${activeYardName ?? 'Yard'}`
                        : alreadyMember
                        ? `Update in ${activeYardName ?? 'Yard'}`
                        : `Add to ${activeYardName ?? 'Yard'}`}
                    </button>
                  </div>
                )}

                <MagneticButton
                  type="button"
                  onClick={() => {
                    onDraftBrief({
                      what: `First scoped launch in ${target.data.domainKey.toLowerCase()} with ${target.data.name}`,
                      domain: target.data.domainKey,
                      done: `Live deployment verified on ${target.data.stackSummary} with automated core workflow checks.`,
                    });
                    onClose();
                  }}
                  className="inline-flex h-10 items-center gap-2 whitespace-nowrap bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                >
                  Scope Project with {target.data.name}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </MagneticButton>
              </div>
            </div>
          </div>
          );
        })()}
      </div>
    </div>
  );
}
