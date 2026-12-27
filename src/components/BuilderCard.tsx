import { ArrowUpRight, Check, MailCheck, Plus } from 'lucide-react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type { BuilderProfile } from '../data/shipyardsData';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from '../utils/founderOnboardingLogic';

interface BuilderCardProps {
  builder: BuilderProfile;
  onInspect: (builder: BuilderProfile) => void;
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  isClaimed?: boolean;
  isCompared?: boolean;
  onToggleCompare?: (builder: BuilderProfile) => void;
}

export function BuilderCard({
  builder,
  onInspect,
  customTelemetry,
  isClaimed = false,
  isCompared = false,
  onToggleCompare,
}: BuilderCardProps) {
  const telemetry = getBuilderTrustTelemetry(builder.id, customTelemetry);
  const tier = computeDeveloperTier(telemetry);

  return (
    <article
      data-testid={`builder-card-${builder.id}`}
      className={`flex flex-col border bg-[#0D0D10] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition-colors duration-150 hover:bg-[#111114] ${
        isCompared
          ? 'border-white/[0.3]'
          : 'border-white/[0.08] hover:border-white/[0.18]'
      }`}
    >
      <div className="flex items-start gap-3.5">
        <div
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center border border-white/[0.12] bg-[#18181B] text-[13px] font-semibold tracking-tight text-[#FAFAFA]"
        >
          {builder.initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="truncate text-[16px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
              {builder.name}
            </h3>
            <span className="font-mono-tabular shrink-0 text-[11.5px] text-[#71717A]">
              #{builder.berth}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[13px] text-[#A1A1AA]">
            {builder.domain}
          </p>
        </div>
      </div>

      <p className="font-mono-tabular mt-3.5 truncate text-[12px] text-[#71717A]">
        {builder.tools}
      </p>

      {/* Architectural 1px-hairline Tier & CLI Workflow Telemetry strip */}
      <div className="font-mono-tabular mt-3 space-y-1.5 border-t border-white/[0.06] pt-2.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#D4D4D8]">
            <strong
              className={`font-semibold ${
                tier.tier === 4 ? 'text-[#34D399]' : 'text-[#FAFAFA]'
              }`}
            >
              {tier.shortTag}
            </strong>
            <span className="text-[#71717A]">
              {' '}
              · {telemetry.rawMetrics.completedSandboxes} launches · Trust{' '}
              {tier.compositeTrustScore}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[#34D399]">
            <MailCheck className="h-3 w-3" aria-hidden="true" />
            {telemetry.reliabilityPct}% on-time
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[#8B8B94]">
          <span className="truncate">
            {telemetry.cliTracker.activeConcurrency}/
            {telemetry.cliTracker.maxSafeConcurrency} live URLs ·{' '}
            {telemetry.cliTracker.commitsPerHour}/hr
          </span>
          <span className="shrink-0 text-[#71717A]">
            {isClaimed ? 'Verified live' : telemetry.cliTracker.errorHandling.primaryMode}
          </span>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-3 border-y border-white/[0.06] py-3.5">
        <div>
          <div className="font-mono-tabular text-[19px] leading-none font-semibold text-[#FAFAFA]">
            {builder.scores.domain}
          </div>
          <div className="mt-2 h-[2px] w-full bg-white/[0.06]">
            <div
              className="h-full bg-[#FAFAFA]"
              style={{ width: `${builder.scores.domain}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-[#71717A]">
            Domain
          </div>
        </div>
        <div>
          <div className="font-mono-tabular text-[19px] leading-none font-semibold text-[#FAFAFA]">
            {builder.scores.direction}
          </div>
          <div className="mt-2 h-[2px] w-full bg-white/[0.06]">
            <div
              className="h-full bg-[#A1A1AA]"
              style={{ width: `${builder.scores.direction}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-[#71717A]">
            Direction
          </div>
        </div>
        <div>
          <div className="font-mono-tabular text-[19px] leading-none font-semibold text-[#34D399]">
            {builder.scores.verification}
          </div>
          <div className="mt-2 h-[2px] w-full bg-white/[0.06]">
            <div
              className="h-full bg-[#34D399]"
              style={{ width: `${builder.scores.verification}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-[#71717A]">
            Verification
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="tabular-nums text-[16px] font-semibold text-[#FAFAFA]">
            ${builder.rate}
            <span className="text-[12.5px] font-normal text-[#71717A]">
              /hr
            </span>
          </div>
          <div
            className={`mt-0.5 truncate text-[12px] font-medium ${
              builder.waitlist ? 'text-[#F59E0B]' : 'text-[#34D399]'
            }`}
          >
            {builder.availability}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onToggleCompare && (
            <button
              type="button"
              aria-pressed={isCompared}
              aria-label={
                isCompared
                  ? `Remove ${builder.name} from comparison`
                  : `Compare ${builder.name}`
              }
              data-testid={`compare-toggle-${builder.id}`}
              onClick={() => onToggleCompare(builder)}
              className={`inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap border px-2.5 text-[12px] font-medium transition-colors ${
                isCompared
                  ? 'border-[#FAFAFA]/40 bg-white/[0.09] text-[#FAFAFA]'
                  : 'border-white/[0.1] bg-[#09090B] text-[#A1A1AA] hover:border-white/[0.22] hover:text-[#FAFAFA]'
              }`}
            >
              {isCompared ? (
                <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isCompared ? 'Pinned' : 'Compare'}
            </button>
          )}

          <button
            type="button"
            onClick={() => onInspect(builder)}
            aria-label={`View profile #${builder.berth} ${builder.name}`}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.24] hover:bg-white/[0.08]"
          >
            Profile
            <ArrowUpRight className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
