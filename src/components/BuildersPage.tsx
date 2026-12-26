import {
  ArrowRight,
  ArrowUpRight,
  Check,
  GitBranch,
  RotateCcw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import {
  BUILDERS,
  type BuilderProfile,
  type ViewId,
} from '../data/shipyardsData';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from '../utils/founderOnboardingLogic';
import {
  computeDirectoryCliSummary,
  filterAndSortBuilders,
  type BuilderSortBy,
  type BuilderTierFilter,
} from '../utils/shipyardsLogic';
import {
  suggestRoleForBuilder,
  type YardRole,
} from '../utils/yardPipelineLogic';
import { BuilderCard } from './BuilderCard';

interface BuildersPageProps {
  builders?: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  claimedBuilderIds?: string[];
  activeYardName?: string;
  activeYardMemberIds?: string[];
  onInspectBuilder: (builder: BuilderProfile) => void;
  onAddBuilderToYard?: (builder: BuilderProfile, role: YardRole) => void;
  onNavigate?: (view: ViewId) => void;
  onResetClaimedBerths?: () => void;
}

const DOMAIN_FILTERS = [
  'All',
  'Fintech',
  'Healthcare',
  'Commerce',
  'Education',
  'Logistics',
];

const TIER_FILTERS: Array<{ id: BuilderTierFilter; label: string }> = [
  { id: 'all', label: 'All Tiers' },
  { id: 4, label: 'T4 · Principal' },
  { id: 3, label: 'T3 · Senior' },
  { id: 2, label: 'T2 · Verified' },
  { id: 1, label: 'T1 · Provisional' },
];

export function BuildersPage({
  builders = BUILDERS,
  customTelemetry,
  claimedBuilderIds = [],
  activeYardName,
  activeYardMemberIds = [],
  onInspectBuilder,
  onAddBuilderToYard,
  onNavigate,
  onResetClaimedBerths,
}: BuildersPageProps) {
  const [query, setQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState('All');
  const [tierFilter, setTierFilter] = useState<BuilderTierFilter>('all');
  const [sortBy, setSortBy] = useState<BuilderSortBy>('trust');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const summary = useMemo(
    () => computeDirectoryCliSummary(builders, customTelemetry),
    [builders, customTelemetry]
  );

  const filteredBuilders = useMemo(
    () =>
      filterAndSortBuilders(builders, {
        query,
        domainFilter,
        tierFilter,
        sortBy,
        customTelemetry,
      }),
    [builders, query, domainFilter, tierFilter, sortBy, customTelemetry]
  );

  const comparedBuilders = useMemo(
    () =>
      compareIds
        .map((id) => builders.find((b) => b.id === id))
        .filter((b): b is BuilderProfile => Boolean(b)),
    [compareIds, builders]
  );

  function handleToggleCompare(builder: BuilderProfile) {
    setCompareIds((prev) => {
      if (prev.includes(builder.id)) {
        return prev.filter((id) => id !== builder.id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), builder.id];
      }
      return [...prev, builder.id];
    });
  }

  function handleQuickAddToYard(builder: BuilderProfile) {
    if (!onAddBuilderToYard) return;
    const role = suggestRoleForBuilder(builder);
    onAddBuilderToYard(builder, role);
    setJustAddedId(builder.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === builder.id ? null : curr));
    }, 2200);
  }

  return (
    <div className="mx-auto max-w-[1360px] overflow-x-hidden px-5 py-7 sm:px-8 lg:py-9">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div>
          <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
            Builders Directory — Verified Engineering Profiles
          </p>
          <h1
            className="mt-2.5 text-[28px] leading-[1.1] font-bold tracking-[-0.025em] text-[#FAFAFA] sm:text-[36px]"
            style={{ textWrap: 'balance' }}
          >
            Hire engineers by{' '}
            <span className="text-[#A1A1AA]">production software shipped.</span>
          </h1>
          <p className="mt-2.5 max-w-[48em] text-[14.5px] leading-relaxed text-[#A1A1AA]">
            Tier-ranked engineering profiles verified by{' '}
            <strong className="font-medium text-[#FAFAFA]">
              completed launches, live CI velocity, verified domain identity stamps,
              and transparent hourly rates.
            </strong>{' '}
            Pin up to 3 engineers to compare or invite straight into{' '}
            {activeYardName ?? 'your Yard'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {claimedBuilderIds.length > 0 && onResetClaimedBerths && (
            <button
              type="button"
              onClick={onResetClaimedBerths}
              className="inline-flex h-9 items-center gap-1.5 border border-white/[0.1] bg-[#111114] px-3.5 text-[12.5px] font-medium text-[#A1A1AA] transition-colors hover:border-white/25 hover:text-[#FAFAFA]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear added ({claimedBuilderIds.length})
            </button>
          )}
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('how')}
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap bg-[#FAFAFA] px-4 text-[13px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Connect GitHub Profile
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Directory CLI Telemetry Rail */}
      <div
        data-testid="directory-cli-telemetry-rail"
        className="grid grid-cols-1 border-b border-white/[0.08] sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="min-w-0 border-b border-white/[0.06] py-3.5 sm:border-r sm:pr-4 lg:border-b-0">
          <div className="text-[11px] font-medium text-[#71717A]">
            Verified Engineers
          </div>
          <div className="font-mono-tabular mt-1 flex flex-wrap items-baseline gap-x-2 text-[16px] font-semibold text-[#FAFAFA]">
            <span>{summary.totalBerths} active</span>
            <span className="text-[12px] font-normal text-[#34D399]">
              · {summary.availableBerths} open now
            </span>
          </div>
        </div>

        <div className="min-w-0 border-b border-white/[0.06] py-3.5 sm:px-4 lg:border-r lg:border-b-0">
          <div className="text-[11px] font-medium text-[#71717A]">
            Tier Hierarchy Distribution
          </div>
          <div className="font-mono-tabular mt-1 flex flex-wrap items-baseline gap-x-2 text-[13.5px] font-semibold text-[#FAFAFA]">
            <span className="whitespace-nowrap">T4: {summary.tierCounts[4]}</span>
            <span className="whitespace-nowrap text-[#A1A1AA]">
              · T3: {summary.tierCounts[3]}
            </span>
            <span className="whitespace-nowrap text-[#71717A]">
              · T2: {summary.tierCounts[2]}
            </span>
            <span className="whitespace-nowrap text-[#71717A]">
              · T1: {summary.tierCounts[1]}
            </span>
          </div>
        </div>

        <div className="min-w-0 border-b border-white/[0.06] py-3.5 sm:border-r sm:border-b-0 sm:pr-4 lg:px-4">
          <div className="text-[11px] font-medium text-[#71717A]">
            Live CLI Concurrency &amp; Pace
          </div>
          <div className="font-mono-tabular mt-1 flex flex-wrap items-baseline gap-x-2 text-[16px] font-semibold text-[#FAFAFA]">
            <span className="whitespace-nowrap">{summary.totalLiveUrls} live URLs</span>
            <span className="whitespace-nowrap text-[12px] font-normal text-[#A1A1AA]">
              · {summary.avgCommitsPerHour}/hr avg
            </span>
          </div>
        </div>

        <div className="min-w-0 py-3.5 sm:pl-4 lg:pr-0">
          <div className="text-[11px] font-medium text-[#71717A]">
            Mean Delivery Reliability
          </div>
          <div className="font-mono-tabular mt-1 text-[16px] font-semibold text-[#34D399]">
            {summary.meanReliabilityPct}% on-time SLA
          </div>
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div className="my-6 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-[240px]">
            <label htmlFor="builder-search" className="sr-only">
              Search builders by domain, stack, or tool
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#71717A]"
            />
            <input
              id="builder-search"
              type="text"
              inputMode="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by domain, stack, or tool (e.g. fintech, clinics, Cursor)…"
              className="h-10 w-full border border-white/[0.1] bg-[#111114] pr-10 pl-10 text-[13.5px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/35 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <label htmlFor="builder-sort" className="sr-only">
              Sort builders by
            </label>
            <select
              id="builder-sort"
              aria-label="Sort builders by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as BuilderSortBy)}
              className="h-10 min-w-0 flex-1 border border-white/[0.1] bg-[#111114] px-3 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none sm:flex-none"
            >
              <option value="trust">Sort: Composite Trust</option>
              <option value="velocity">Sort: CLI Velocity (/hr)</option>
              <option value="reliability">Sort: Reliability %</option>
              <option value="available">Sort: Available First</option>
              <option value="rate_asc">Sort: Rate (Low → High)</option>
            </select>

            <span
              data-testid="builder-count"
              className="font-mono-tabular shrink-0 border border-white/[0.08] bg-[#111114] px-3 py-2 text-[12px] text-[#A1A1AA]"
            >
              {filteredBuilders.length}{' '}
              {filteredBuilders.length === 1 ? 'profile' : 'profiles'} shown
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Domain Filter Strip */}
          <div
            role="group"
            aria-label="Filter builders by domain"
            className="flex max-w-full flex-wrap border border-white/[0.08] bg-[#111114] p-0.5"
          >
            {DOMAIN_FILTERS.map((domain) => {
              const isActive = domainFilter === domain;
              return (
                <button
                  key={domain}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setDomainFilter(domain)}
                  className={`relative inline-flex h-8 shrink-0 items-center whitespace-nowrap px-3 text-[12.5px] font-medium transition-colors ${
                    isActive
                      ? 'text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="builders-domain-pill"
                      transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                      className="absolute inset-0 bg-[#27272A]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">
                    {domain === 'All' ? 'All domains' : domain}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tier Hierarchy Filter Strip */}
          <div
            role="group"
            aria-label="Filter builders by tier"
            className="flex max-w-full flex-wrap border border-white/[0.08] bg-[#111114] p-0.5"
          >
            {TIER_FILTERS.map((tierOpt) => {
              const isActive = tierFilter === tierOpt.id;
              return (
                <button
                  key={String(tierOpt.id)}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setTierFilter(tierOpt.id)}
                  className={`font-mono-tabular relative inline-flex h-8 shrink-0 items-center whitespace-nowrap px-2.5 text-[11.5px] font-medium transition-colors ${
                    isActive
                      ? 'text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="builders-tier-pill"
                      transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                      className="absolute inset-0 bg-[#27272A]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tierOpt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Side-by-Side Comparison Matrix */}
      {comparedBuilders.length > 0 && (
        <section
          aria-label="Side-by-side engineer comparison"
          data-testid="builder-comparison-matrix"
          className="mb-6 border border-white/[0.14] bg-[#0D0D10]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#FAFAFA]">
              <span>Finalist Comparison ({comparedBuilders.length}/3)</span>
              <span className="font-mono-tabular text-[11px] font-normal text-[#71717A]">
                Side-by-side telemetry &amp; trust benchmark
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="inline-flex h-7 items-center gap-1 border border-white/[0.1] bg-[#09090B] px-2.5 text-[11.5px] font-medium text-[#A1A1AA] hover:border-white/[0.24] hover:text-[#FAFAFA]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Clear comparison
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#09090B]">
                  <th className="w-40 px-4 py-2.5 text-[11px] font-medium text-[#71717A]">
                    Signal
                  </th>
                  {comparedBuilders.map((b) => (
                    <th key={b.id} className="border-l border-white/[0.06] px-4 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#FAFAFA]">{b.name}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleCompare(b)}
                          aria-label={`Unpin ${b.name}`}
                          className="text-[#71717A] hover:text-[#FAFAFA]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="font-mono-tabular text-[11px] font-normal text-[#71717A]">
                        #{b.berth} · {b.domain}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] bg-[#0D0D10]">
                <tr>
                  <td className="px-4 py-2.5 text-[11.5px] font-medium text-[#A1A1AA]">
                    Tier &amp; Trust
                  </td>
                  {comparedBuilders.map((b) => {
                    const telemetry = getBuilderTrustTelemetry(b.id, customTelemetry);
                    const tier = computeDeveloperTier(telemetry);
                    return (
                      <td
                        key={b.id}
                        className="font-mono-tabular border-l border-white/[0.06] px-4 py-2.5 text-[#FAFAFA]"
                      >
                        <strong
                          className={
                            tier.tier === 4 ? 'text-[#34D399]' : 'text-[#FAFAFA]'
                          }
                        >
                          {tier.shortTag}
                        </strong>{' '}
                        · {tier.compositeTrustScore}/100 ({telemetry.rawMetrics.completedSandboxes} launches)
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-[11.5px] font-medium text-[#A1A1AA]">
                    Proof Scores
                  </td>
                  {comparedBuilders.map((b) => (
                    <td
                      key={b.id}
                      className="font-mono-tabular border-l border-white/[0.06] px-4 py-2.5 text-[#E4E4E7]"
                    >
                      Domain {b.scores.domain} · Dir {b.scores.direction} · Ver{' '}
                      {b.scores.verification}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-[11.5px] font-medium text-[#A1A1AA]">
                    SLA &amp; CLI Pace
                  </td>
                  {comparedBuilders.map((b) => {
                    const telemetry = getBuilderTrustTelemetry(b.id, customTelemetry);
                    return (
                      <td
                        key={b.id}
                        className="font-mono-tabular border-l border-white/[0.06] px-4 py-2.5"
                      >
                        <span className="text-[#34D399]">
                          {telemetry.reliabilityPct}% SLA
                        </span>{' '}
                        <span className="text-[#A1A1AA]">
                          · {telemetry.cliTracker.commitsPerHour}/hr ·{' '}
                          {telemetry.cliTracker.errorHandling.avgRecoveryMinutes}m fix
                        </span>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-[11.5px] font-medium text-[#A1A1AA]">
                    Rate &amp; Availability
                  </td>
                  {comparedBuilders.map((b) => (
                    <td
                      key={b.id}
                      className="font-mono-tabular border-l border-white/[0.06] px-4 py-2.5"
                    >
                      <strong className="text-[#FAFAFA]">${b.rate}/hr</strong>{' '}
                      <span
                        className={b.waitlist ? 'text-[#F59E0B]' : 'text-[#34D399]'}
                      >
                        · {b.availability}
                      </span>
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#09090B]">
                  <td className="px-4 py-2.5 text-[11.5px] font-medium text-[#71717A]">
                    Actions
                  </td>
                  {comparedBuilders.map((b) => {
                    const inYard = activeYardMemberIds.includes(b.id);
                    const wasAdded = justAddedId === b.id;
                    return (
                      <td
                        key={b.id}
                        className="border-l border-white/[0.06] px-4 py-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectBuilder(b)}
                            className="inline-flex h-7 items-center gap-1 border border-white/[0.12] bg-[#111114] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] hover:border-white/[0.24]"
                          >
                            Inspect
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                          {onAddBuilderToYard && (
                            <button
                              type="button"
                              onClick={() => handleQuickAddToYard(b)}
                              className="inline-flex h-7 items-center gap-1 bg-[#FAFAFA] px-2.5 text-[11.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                            >
                              {wasAdded || inYard ? (
                                <Check
                                  className="h-3 w-3 text-[#09090B]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <UserPlus className="h-3 w-3" aria-hidden="true" />
                              )}
                              {wasAdded
                                ? 'Added'
                                : inYard
                                ? `In ${activeYardName ?? 'Yard'}`
                                : `Add to ${activeYardName ?? 'Yard'}`}
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {filteredBuilders.length > 0 ? (
        <div
          data-testid="builder-grid"
          className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {filteredBuilders.map((builder, index) => (
            <motion.div
              key={`${domainFilter}-${String(tierFilter)}-${sortBy}-${builder.id}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.2,
                delay: Math.min(index * 0.035, 0.14),
                ease: [0.16, 1, 0.3, 1],
              }}
              className="flex [&>*]:w-full"
            >
              <BuilderCard
                builder={builder}
                onInspect={onInspectBuilder}
                customTelemetry={customTelemetry}
                isClaimed={claimedBuilderIds.includes(builder.id)}
                isCompared={compareIds.includes(builder.id)}
                onToggleCompare={handleToggleCompare}
              />
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="border border-white/[0.08] bg-[#0D0D10] p-10 text-center">
          <p className="text-[15px] text-[#A1A1AA]">
            No verified engineer profile matches your current filters — try clearing the
            search, switching domains, or showing all Tiers.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDomainFilter('All');
              setTierFilter('all');
            }}
            className="mt-4 inline-flex h-9 items-center border border-white/[0.12] px-4 text-[13.5px] font-medium text-[#FAFAFA] hover:bg-white/[0.06]"
          >
            Reset filters
          </button>
        </div>
      )}

      <p className="mt-8 text-[12.5px] text-[#71717A]">
        Newly verified GitHub profiles sync directly into your workspace alongside platform benchmarks.
      </p>
    </div>
  );
}
