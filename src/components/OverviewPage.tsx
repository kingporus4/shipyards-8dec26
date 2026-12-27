import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  BUILDERS,
  type BuilderProfile,
  type ViewId,
  type YardProject,
} from '../data/shipyardsData';
import type { YardWorkspace } from '../data/yardPipelineData';
import {
  computeDeveloperTier,
  getBuilderTrustTelemetry,
} from '../utils/founderOnboardingLogic';
import { MagneticButton } from './MagneticButton';
import { PageRouteSpine } from './PageRouteSpine';
import { CaliperFrame } from './PrecisionPrimitives';
import {
  BuildersSectionPreview,
  ForFoundersSectionPreview,
  HowItWorksSectionPreview,
  YardSectionPreview,
} from './LandingShowcaseSections';

interface OverviewPageProps {
  builders: BuilderProfile[];
  yards: YardWorkspace[];
  projects: YardProject[];
  isAuthenticated: boolean;
  onEnterPlatform: (targetView: ViewId) => void;
  onScrollToSection: (sectionId: string) => void;
  onInspectProject: (project: YardProject) => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onSelectStarterBrief: (brief: {
    what: string;
    domain: string;
    done: string;
  }) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function OverviewPage({
  builders,
  yards,
  projects,
  isAuthenticated,
  onEnterPlatform,
  onScrollToSection,
  onInspectProject,
  onInspectBuilder,
  onSelectStarterBrief,
}: OverviewPageProps) {
  const overviewRootRef = useRef<HTMLDivElement | null>(null);
  const featuredBuilders = (builders.length > 0 ? builders : BUILDERS).slice(0, 3);
  const [selectedBerthId, setSelectedBerthId] = useState<string>(
    featuredBuilders[0].id
  );

  const activeBuilder =
    featuredBuilders.find((b) => b.id === selectedBerthId) ?? featuredBuilders[0];
  const activeTelemetry = getBuilderTrustTelemetry(activeBuilder.id);
  const activeTier = computeDeveloperTier(activeTelemetry);

  const proofMetrics = [
    {
      label: 'Industry fit',
      score: activeBuilder.scores.domain,
      note: activeBuilder.domain.split('·')[1]?.trim() ?? activeBuilder.domain,
      accent: 'bg-[#FAFAFA]',
      valueClass: 'text-[#FAFAFA]',
    },
    {
      label: 'Architecture',
      score: activeBuilder.scores.direction,
      note: 'Structured milestones',
      accent: 'bg-[#A1A1AA]',
      valueClass: 'text-[#FAFAFA]',
    },
    {
      label: 'Verification',
      score: activeBuilder.scores.verification,
      note: `${activeTelemetry.rawMetrics.ciPassRatePct}% checks passing`,
      accent: 'bg-[#34D399]',
      valueClass: 'text-[#34D399]',
    },
  ];

  const ledgerRows = [
    {
      label: 'Delivery history',
      value: `${activeTelemetry.rawMetrics.completedSandboxes} launched products · ${activeTelemetry.reliabilityPct}% on schedule`,
      status: `${activeTelemetry.customerSatisfaction.rating.toFixed(1)}★ (${activeTelemetry.customerSatisfaction.reviewCount})`,
      statusTone: 'text-[#FAFAFA]',
    },
    {
      label: 'Live builds',
      value: `${activeTelemetry.cliTracker.activeConcurrency} active staging environments`,
      status: `${activeTelemetry.rawMetrics.uptimePct}% uptime`,
      statusTone: 'text-[#D4D4D8]',
    },
    {
      label: 'Latest launch',
      value: activeBuilder.latestLaunch.name,
      subValue: activeBuilder.latestLaunch.repo.split('·')[0]?.trim(),
      status: 'In production',
      statusTone: 'text-[#34D399]',
    },
    {
      label: 'Source custody',
      value: 'Remains in owner GitHub organization',
      status: 'Read-only check sync',
      statusTone: 'text-[#34D399]',
    },
  ];

  const overviewStats = [
    {
      kicker: 'Shared workspaces',
      value: String(yards.length),
      unit: 'active',
      body: 'Structured project boards with clear milestones, role assignments, and sign-off gates.',
    },
    {
      kicker: 'Verified builders',
      value: String(builders.length),
      unit: 'available',
      body: 'Engineers evaluated by production software they have shipped rather than unverified claims.',
    },
    {
      kicker: 'Shipped products',
      value: String(projects.length),
      unit: 'launched',
      body: 'Real applications across fintech, healthcare, commerce, and logistics ready for inspection.',
    },
    {
      kicker: 'Code custody',
      value: '100%',
      unit: 'on GitHub',
      body: 'Repositories stay in your GitHub account. ShipYards verifies commit and test progress only.',
    },
  ];

  return (
    <div ref={overviewRootRef} className="relative">
      <PageRouteSpine containerRef={overviewRootRef} />

      {/* 01 · Overview Hero */}
      <section
        id="section-overview"
        aria-label="ShipYards overview"
        className="relative scroll-mt-20 overflow-hidden border-b border-white/[0.08] pt-14 pb-16 lg:pt-20 lg:pb-24"
      >
        <div aria-hidden="true" className="hero-grid-bg pointer-events-none absolute inset-0" />

        <div
          data-route-anchor="hero-content"
          className="relative mx-auto grid max-w-[1200px] items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.03fr_0.97fr] lg:gap-14"
        >
          {/* Left Hero Copy */}
          <div className="min-w-0">
            <p className="font-mono-tabular text-[13px] font-medium tracking-[0.01em] text-[#A1A1AA]">
              01 · Overview — Verified builders &amp; milestone workspaces
            </p>

            <h1
              className="mt-4 text-[40px] leading-[1.06] font-bold tracking-[-0.035em] text-[#FAFAFA] sm:text-[52px] lg:text-[60px]"
              style={{ textWrap: 'balance' }}
            >
              AI doesn’t build products.{' '}
              <span
                data-route-anchor="hero-word"
                className="relative mt-1 inline-block text-[#34D399]"
              >
                Builders do.
                <span
                  aria-hidden="true"
                  className="absolute right-0 bottom-0.5 left-0 h-[2px] bg-[#34D399]/70"
                />
              </span>
            </h1>

            <p className="mt-5 max-w-[36em] text-[16.5px] leading-[1.65] text-[#A1A1AA]">
              ShipYards connects founders with engineers who have already
              shipped production software in their industry. Preview verified
              track records here, then sign in to scope{' '}
              <strong className="font-medium text-[#FAFAFA]">
                milestone-backed builds
              </strong>{' '}
              while every line of code remains in your GitHub account.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <MagneticButton
                type="button"
                onClick={() => onEnterPlatform('yard')}
                className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-5 text-[14px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                <span>{isAuthenticated ? 'Enter The Yard' : 'Sign in to workspace'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </MagneticButton>
              <button
                type="button"
                onClick={() => onScrollToSection('section-yard')}
                className="inline-flex h-11 items-center justify-center whitespace-nowrap border border-white/[0.14] bg-[#0D0D10] px-5 text-[14px] font-medium text-[#E4E4E7] transition-colors hover:border-white/[0.28] hover:bg-[#141418]"
              >
                Explore platform preview
              </button>
            </div>

            {/* Build custody & verification strip */}
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-white/[0.08] pt-5 text-[12.5px] text-[#A1A1AA]">
              <span>Public glance here</span>
              <span aria-hidden="true" className="hidden text-[#52525B] sm:inline">·</span>
              <span>Full workspace after sign-in</span>
              <span aria-hidden="true" className="hidden text-[#52525B] sm:inline">·</span>
              <span>GitHub repositories stay yours</span>
            </div>
          </div>

          {/* Right Builder Proof Card */}
          <div className="relative min-w-0">
            <div
              data-route-anchor="hero-card"
              className="surface-card relative border border-white/[0.1] bg-[#0B0B0E]"
            >
              <CaliperFrame />
              {/* Header with Profile Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#111114] px-3.5 py-3 sm:gap-3 sm:px-5">
                <div className="font-mono-tabular flex min-w-0 items-center gap-2 text-[12px] text-[#A1A1AA]">
                  <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0 text-[#34D399]"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[#FAFAFA]">
                    Builder #{activeBuilder.berth}
                  </span>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span className="truncate">Verified Profile</span>
                  <span aria-hidden="true" className="hidden text-[#52525B] sm:inline">·</span>
                  <span className="hidden text-[#71717A] sm:inline">
                    Score {activeTier.compositeTrustScore}/100
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Preview featured builder profiles"
                  className="flex shrink-0 items-center divide-x divide-white/[0.08] border border-white/[0.1] bg-[#09090B]"
                >
                  {featuredBuilders.map((builder) => {
                    const selected = builder.id === activeBuilder.id;
                    return (
                      <button
                        key={builder.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setSelectedBerthId(builder.id)}
                        className={`font-mono-tabular min-h-[28px] whitespace-nowrap px-3 text-[11.5px] font-medium transition-colors ${
                          selected
                            ? 'bg-[#FAFAFA] text-[#09090B]'
                            : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#FAFAFA]'
                        }`}
                      >
                        #{builder.berth}
                      </button>
                    );
                  })}
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeBuilder.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  className="divide-y divide-white/[0.08]"
                >
                  {/* Identity & Rate Row */}
                  <div className="flex items-start justify-between gap-3 px-3.5 py-4 sm:gap-4 sm:px-5">
                    <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
                      <div
                        aria-hidden="true"
                        className="grid h-10 w-10 shrink-0 place-items-center border border-white/[0.12] bg-[#141418] text-[13px] font-semibold text-[#FAFAFA] sm:h-11 sm:w-11 sm:text-[14px]"
                      >
                        {activeBuilder.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#FAFAFA] sm:text-[18px]">
                            {activeBuilder.name}
                          </h2>
                          <span className="font-mono-tabular max-w-full truncate text-[11.5px] text-[#71717A]">
                            {activeTelemetry.identityStamp.verifiedEmail}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[13px] text-[#A1A1AA]">
                          {activeBuilder.domain} · {activeBuilder.location}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="tabular-nums text-[20px] leading-none font-semibold tracking-[-0.02em] text-[#FAFAFA] sm:text-[22px]">
                        ${activeBuilder.rate}
                        <span className="text-[12px] font-normal text-[#71717A]">/hr</span>
                      </div>
                      <div className="font-mono-tabular mt-1 text-[11px] text-[#71717A]">
                        Verified rate
                      </div>
                    </div>
                  </div>

                  {/* 3-Column Proof Matrix */}
                  <div className="grid grid-cols-1 divide-y divide-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    {proofMetrics.map((metric, idx) => (
                      <div key={metric.label} className="min-w-0 px-3.5 py-3.5 sm:px-5 sm:py-4">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-[11.5px] font-medium text-[#A1A1AA]">
                            {metric.label}
                          </span>
                          <span className="font-mono-tabular text-[10.5px] text-[#71717A]">
                            /100
                          </span>
                        </div>
                        <div
                          className={`font-mono-tabular mt-1 text-[22px] leading-none font-semibold tracking-[-0.03em] sm:text-[24px] ${metric.valueClass}`}
                        >
                          {metric.score}
                        </div>
                        <div className="mt-2.5 h-[2px] w-full overflow-hidden bg-white/[0.08]">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: metric.score / 100 }}
                            transition={{
                              duration: 0.4,
                              delay: idx * 0.04,
                              ease: EASE_OUT,
                            }}
                            className={`h-full w-full origin-left ${metric.accent}`}
                          />
                        </div>
                        <p className="mt-2 truncate text-[11px] text-[#71717A]">
                          {metric.note}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Plain-Language Verification Table */}
                  <div className="divide-y divide-white/[0.06] bg-[#0B0B0E]/70 text-[12px]">
                    {ledgerRows.map((row) => (
                      <div
                        key={row.label}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 px-3.5 py-2.5 sm:grid-cols-[118px_minmax(0,1fr)_auto] sm:items-start sm:px-5"
                      >
                        <div className="text-[#71717A]">{row.label}</div>
                        <div className="col-span-2 min-w-0 text-[#E4E4E7] sm:col-span-1">
                          <div className="font-medium break-words">{row.value}</div>
                          {row.subValue && (
                            <code className="font-mono-tabular mt-0.5 block break-all text-[11px] text-[#71717A]">
                              {row.subValue}
                            </code>
                          )}
                        </div>
                        <div
                          className={`font-mono-tabular col-start-2 row-start-1 text-right font-medium sm:col-start-3 ${row.statusTone}`}
                        >
                          {row.status}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Action Footer */}
                  <div className="flex items-center justify-between gap-4 px-3.5 py-3.5 sm:px-5">
                    <div className="min-w-0 space-y-0.5 text-[12px] text-[#A1A1AA]">
                      <div className="font-mono-tabular truncate text-[#D4D4D8]">
                        {activeBuilder.stackSummary}
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-medium text-[#34D399]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{activeBuilder.availability}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectBuilder(activeBuilder)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border border-white/[0.14] bg-white/[0.04] px-3 text-[12.5px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.28] hover:bg-white/[0.09]"
                    >
                      <span>{isAuthenticated ? 'View full profile' : 'Sign in for dossier'}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* 01 · Platform at a glance */}
      <section
        id="overview-glance"
        data-route-section="01 · At a glance"
        aria-label="Platform highlights at a glance"
        className="scroll-mt-24 border-b border-white/[0.08] bg-[#0B0B0E]"
      >
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 divide-y divide-white/[0.06] px-5 sm:grid-cols-2 sm:divide-y-0 sm:px-8 lg:grid-cols-4 lg:divide-x">
          {overviewStats.map((stat, idx) => (
            <div
              key={stat.kicker}
              className={`py-7 ${
                idx > 0 ? 'lg:pl-7' : ''
              } ${idx < 3 ? 'lg:pr-7' : ''} ${
                idx % 2 === 1 ? 'sm:border-l sm:border-white/[0.06] sm:pl-7 lg:border-l-0' : ''
              } ${idx >= 2 ? 'sm:border-t sm:border-white/[0.06] lg:border-t-0' : ''}`}
            >
              <span className="block text-[12px] font-medium text-[#71717A]">
                {stat.kicker}
              </span>
              <div className="tabular-nums mt-2 flex items-baseline gap-2 text-[32px] leading-none font-bold tracking-[-0.03em] text-[#FAFAFA]">
                <span>{stat.value}</span>
                <span className="text-[15px] font-medium tracking-normal text-[#8B8B94]">
                  {stat.unit}
                </span>
              </div>
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#A1A1AA]">
                {stat.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 02 · The Yard Preview (includes scroll-triggered PlatformWindowShowcase) */}
      <YardSectionPreview
        yards={yards}
        projects={projects}
        isAuthenticated={isAuthenticated}
        onEnterPlatform={onEnterPlatform}
        onInspectProject={onInspectProject}
      />

      {/* 03 · Builders Preview */}
      <BuildersSectionPreview
        builders={builders}
        isAuthenticated={isAuthenticated}
        onEnterBuilders={() => onEnterPlatform('builders')}
        onInspectBuilder={onInspectBuilder}
      />

      {/* 04 · How It Works */}
      <HowItWorksSectionPreview
        isAuthenticated={isAuthenticated}
        onEnterHowItWorks={() => onEnterPlatform('how')}
      />

      {/* 05 · For Founders, FAQ & Closing CTA */}
      <ForFoundersSectionPreview
        isAuthenticated={isAuthenticated}
        onEnterFounders={() => onEnterPlatform('hire')}
        onEnterYard={() => onEnterPlatform('yard')}
        onSelectStarterBrief={onSelectStarterBrief}
      />
    </div>
  );
}
