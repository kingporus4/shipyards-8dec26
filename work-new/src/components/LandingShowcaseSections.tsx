import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  Lock,
  Plus,
  ShieldCheck,
  Terminal,
  Users,
} from 'lucide-react';
import type {
  BuilderProfile,
  ViewId,
  YardProject,
} from '../data/shipyardsData';
import {
  PEOPLE_DIRECTORY,
  type YardWorkspace,
} from '../data/yardPipelineData';
import {
  SHOWCASE_TOUR_STEPS,
  computeScrollYForShowcaseTab,
  computeShowcaseProgressFromGeometry,
  computeShowcaseStepFromProgress,
  type ShowcaseTabId,
} from '../utils/showcaseTourLogic';
import { SignalRadar } from './SignalRadar';
import { MagneticButton } from './MagneticButton';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const STARTER_PROJECT_IDEAS = [
  {
    domain: 'Real Estate',
    quote:
      '“Read commercial leases and highlight key rent changes automatically, without missing any dates.”',
    what: 'Commercial lease clause & rent change helper for property brokers',
    done: 'Uploads real lease PDFs, extracts rent timelines, and links every note to the source page.',
  },
  {
    domain: 'Fintech',
    quote:
      '“Match monthly bank CSV downloads automatically with zero duplicate entries or rounding errors.”',
    what: 'Clean bank CSV bookkeeping & quarterly tax export dashboard',
    done: 'Imports bank CSVs, spots duplicate rows, and exports clean tax summaries.',
  },
  {
    domain: 'Healthcare',
    quote:
      '“Adjust clinic appointments automatically when a doctor runs late and message patients via WhatsApp or SMS.”',
    what: 'Walk-in clinic queue & patient appointment reminder system',
    done: 'Updates waiting room queues in real time and sends automatic patient reminders.',
  },
  {
    domain: 'SaaS',
    quote:
      '“Give every business customer a private workspace so exported reports never mix client data.”',
    what: 'Multi-team client workspace with private report exports',
    done: 'Keeps every client workspace isolated and generates clean branded reports.',
  },
];

const SHOWCASE_QUOTES = [
  {
    id: 'q1',
    handle: '@maya_chen',
    context: 'Founder · PropPulse AI',
    quote:
      '“We listed three goals in one shared workspace, teamed up with Aarav, and launched our first working version in four days.”',
  },
  {
    id: 'q2',
    handle: '@diegoramos',
    context: 'Product Architect · 2 workspaces',
    quote:
      '“Being hired for real products we shipped beats rewriting another résumé every six months.”',
  },
];

const COMPARISON_ROWS = [
  {
    name: 'ShipYards Builder',
    sub: 'Direct builder · Proven shipped apps',
    amount: '$25–45/hr · Starts in days',
    pct: 20,
    accent: true,
  },
  {
    name: 'Freelance Marketplace',
    sub: 'Agency fees · Unproven profiles',
    amount: '$65–95/hr · Takes weeks',
    pct: 46,
    accent: false,
  },
  {
    name: 'Boutique Agency',
    sub: 'High retainers · Junior handoffs',
    amount: '$180k/yr · 8-week ramp',
    pct: 76,
    accent: false,
  },
  {
    name: 'Full-Time Team',
    sub: 'Months of recruiting before first launch',
    amount: '$320k+/yr · 14-week ramp',
    pct: 100,
    accent: false,
  },
];

const YARD_ROLE_CARDS = [
  {
    role: 'Founder / Owner',
    summary: 'Sets product goals, reviews finished steps, and approves payouts.',
  },
  {
    role: 'Product Architect',
    summary: 'Plans clean structure and makes sure AI-generated code stays maintainable.',
  },
  {
    role: 'Frontend Builder',
    summary: 'Crafts clear interfaces that work cleanly on desktop and mobile.',
  },
  {
    role: 'Backend Builder',
    summary: 'Handles databases, logins, payments, and external API connections.',
  },
  {
    role: 'Designer',
    summary: 'Shapes layouts, spacing, and user flows before features are built.',
  },
];

const LANDING_HOW_STEPS = {
  founder: [
    {
      no: '01',
      title: 'Describe what you want to build',
      body: 'Write your idea in plain English — no technical specs required. Pick a budget range and what "finished" looks like.',
    },
    {
      no: '02',
      title: 'Pick a builder with real proof',
      body: 'See builders who have already built products in your industry, review their live apps, and start inside one shared workspace.',
    },
    {
      no: '03',
      title: 'Pay fairly as steps go live',
      body: 'Work is broken into simple milestones. You check the working product at each step while your code stays in your own GitHub.',
    },
  ],
  builder: [
    {
      no: '01',
      title: 'Connect your GitHub once',
      body: 'Link your GitHub profile in seconds without uploading code or moving files anywhere else.',
    },
    {
      no: '02',
      title: 'Stand out for real shipped work',
      body: 'Let your live launches, clean planning, and automated test results speak louder than buzzwords on a résumé.',
    },
    {
      no: '03',
      title: 'Team up & build what matters',
      body: 'Join scoped projects alongside founders and architects, track progress in one place, and build your public track record.',
    },
  ],
};

const FAQ_ITEMS = [
  {
    q: 'Does my source code stay private on GitHub?',
    a: 'Yes. Your code never moves onto ShipYards. Teams keep their repositories in their own GitHub account, and ShipYards only reads lightweight progress updates like commit summaries and live checks.',
  },
  {
    q: 'Do I need to be technical to start a project?',
    a: 'No. When you sign in as a Founder, you describe what your business needs in plain language. The platform turns your idea into clear milestones and pairs you with builders who know your industry.',
  },
  {
    q: 'How are payments and milestones handled?',
    a: 'Instead of paying huge retainers up front, projects move through clear milestone gates — plan approval, tested preview, and live launch — so you always see working software before releasing the next stage.',
  },
  {
    q: 'Can one person be a Founder on one project and a Builder on another?',
    a: 'Yes. People hold roles per project, not rigid account boxes. You might run your own startup workspace while collaborating as a designer or engineer in another team.',
  },
  {
    q: 'How can I explore the workspace before hiring anyone?',
    a: 'Click Sign in in the top bar and use the one-click Founder or Builder preview accounts to step inside the interactive workspace right away.',
  },
];

const SHOWCASE_TABS: Array<{
  id: ShowcaseTabId;
  label: string;
  sidebarLabel: string;
  headline: string;
  bodyPrimary: string;
  bodySecondary: string;
  auditLabel: string;
  syncLabel: string;
  rowsByYard: Record<
    'proppulse-ai' | 'ledgerlite' | 'clinicqueue',
    Array<{ title: string; meta: string; badge: string; tone: 'emerald' | 'neutral' }>
  >;
}> = [
  {
    id: 'workspace',
    label: 'Yard Workspace',
    sidebarLabel: 'Dashboard',
    headline: 'Every deliverable and team role in one shared dock.',
    bodyPrimary:
      'Founders, architects, frontend, backend, and design work off one single board—keeping domain goals locked while tasks move toward release.',
    bodySecondary:
      'Switch workspaces in one click and track milestone completion without scattered threads or hidden status.',
    auditLabel: 'Workspace · live sync',
    syncLabel: 'GitHub linked',
    rowsByYard: {
      'proppulse-ai': [
        { title: 'Gate 1 · Concept & domain spec lock (20%)', meta: 'Signed by Maya Chen · $480 released', badge: 'Released', tone: 'emerald' },
        { title: 'Lease escalation schedule extractor', meta: 'Aarav Mehta · Backend · feat/lease-cpi', badge: 'Ready for review', tone: 'emerald' },
        { title: 'Interactive property cap-rate grid', meta: 'Sara Iqbal · Frontend · feat/cap-rate', badge: 'Live 200 OK', tone: 'emerald' },
      ],
      ledgerlite: [
        { title: 'CSV idempotency parser contract', meta: 'Aarav Mehta · Backend · fix/dup-rows', badge: 'Verified', tone: 'emerald' },
        { title: 'Balanced debit/credit invariant guard', meta: 'Diego Ramos · Architect · spec/ledger', badge: 'Verified', tone: 'emerald' },
        { title: 'Quarterly GST summary PDF export', meta: 'Priya Nair · Frontend · feat/tax-export', badge: '200 OK', tone: 'emerald' },
      ],
      clinicqueue: [
        { title: 'Walk-in buffer slot scheduler', meta: 'Sara Iqbal · Fullstack · feat/wait-slots', badge: 'Live in 3 clinics', tone: 'emerald' },
        { title: 'WhatsApp & SMS fallback queue', meta: 'Aarav Mehta · Backend · feat/sms-retry', badge: 'Verified', tone: 'emerald' },
        { title: 'Reception tablet check-in screen', meta: 'Priya Nair · Design · ui/portrait-mode', badge: 'Verified', tone: 'emerald' },
      ],
    },
  },
  {
    id: 'pipeline',
    label: 'AI Pipeline',
    sidebarLabel: 'Pipeline',
    headline: 'Staged AI execution without prompt drift.',
    bodyPrimary:
      'Instead of letting AI assistants rewrite half a codebase blindly, tasks move through constrained architectural stages locked by the project lead.',
    bodySecondary:
      'Code-review redlines, branch targets, and schema invariants stay attached to every single deliverable card.',
    auditLabel: 'Pipeline · stage guard',
    syncLabel: 'GitHub linked',
    rowsByYard: {
      'proppulse-ai': [
        { title: '01 · Domain Architecture Lock', meta: 'Multi-tenant broker boundary enforced · 4 checks', badge: 'Verified', tone: 'emerald' },
        { title: '02 · Lease CPI Schedule Parser', meta: 'Cursor + Claude Code · 14 commits · 0 regressions', badge: 'Checks Passing', tone: 'emerald' },
        { title: '03 · Tearsheet PDF Export', meta: 'Waiting on Gate 2 NOI rounding sign-off', badge: 'Executing', tone: 'neutral' },
      ],
      ledgerlite: [
        { title: '01 · Immutable Ledger Schema', meta: 'Double-entry constraints locked before UI', badge: 'Verified', tone: 'emerald' },
        { title: '02 · Bank CSV Normalization', meta: '40 edge-case fixtures green · SHA 9c4e12a', badge: 'Verified', tone: 'emerald' },
        { title: '03 · Audit Trail Exporter', meta: 'Round-off delta check active', badge: 'Checks Passing', tone: 'emerald' },
      ],
      clinicqueue: [
        { title: '01 · Triage State Machine', meta: 'Pure TS model tested before screen generation', badge: 'Verified', tone: 'emerald' },
        { title: '02 · Doctor Delay Cascade', meta: 'Handles 15-min shifts across walk-ins cleanly', badge: 'Verified', tone: 'emerald' },
        { title: '03 · Bilingual Reminder Worker', meta: 'Hindi/English SMS template suite passing', badge: 'Checks Passing', tone: 'emerald' },
      ],
    },
  },
  {
    id: 'ci',
    label: 'CI Gate',
    sidebarLabel: 'CI Gate',
    headline: 'Evidence from the repository, not claims.',
    bodyPrimary:
      'Deliverables cannot ship until automated tests and build checks pass. Every verification event updates builder expertise.',
    bodySecondary:
      'Founders sign off on working previews backed by real commit SHAs and passing regression fixtures.',
    auditLabel: 'CI Gate · audit checks',
    syncLabel: 'GitHub linked',
    rowsByYard: {
      'proppulse-ai': [
        { title: 'unit-lease-cpi-escalation.test.ts', meta: 'SHA 8f31c09 · 24/24 assertions passed in 1.2s', badge: 'Passed', tone: 'emerald' },
        { title: 'tsc --noEmit & vite production bundle', meta: '0 type errors · 0 console errors on preview', badge: 'Passed', tone: 'emerald' },
        { title: 'Staging HTTP probe · proppulse-staging.shipyards.app', meta: '200 OK · 84ms latency · Screenshot attached', badge: '200 OK', tone: 'emerald' },
      ],
      ledgerlite: [
        { title: 'double-entry-invariant.test.ts', meta: 'SHA 9c4e12a · 18/18 balance checks passed', badge: 'Passed', tone: 'emerald' },
        { title: 'duplicate-csv-idempotency.test.ts', meta: 'SHA 3b80f7d · 0 duplicate postings detected', badge: 'Passed', tone: 'emerald' },
        { title: 'Production preview health probe', meta: '200 OK · 62ms latency · Sign-off unlocked', badge: '200 OK', tone: 'emerald' },
      ],
      clinicqueue: [
        { title: 'triage-slot-cascade.test.ts', meta: 'SHA 5f18d40 · 22/22 walk-in delay tests green', badge: 'Passed', tone: 'emerald' },
        { title: 'whatsapp-sms-fallback.test.ts', meta: 'SHA a2c901b · Fallback timeout verified', badge: 'Passed', tone: 'emerald' },
        { title: 'Clinic reception live endpoint', meta: '200 OK · 99.98% uptime across 3 clinics', badge: '200 OK', tone: 'emerald' },
      ],
    },
  },
  {
    id: 'github',
    label: 'GitHub Signal',
    sidebarLabel: 'GitHub Hook',
    headline: 'Repositories stay on GitHub. Zero source stored.',
    bodyPrimary:
      'ShipYards reads signed commit SHAs, CI test outcomes, and staging telemetry over a read-only GitHub webhook—never copying your source files.',
    bodySecondary:
      'Builders earn verified tier ratings directly from shipped launches while founders retain 100% repository ownership.',
    auditLabel: 'GitHub Hook · read-only',
    syncLabel: 'GitHub linked',
    rowsByYard: {
      'proppulse-ai': [
        { title: 'Webhook: commits:read & checks:read', meta: 'github.com/mayachen/proppulse-ai · 0 source lines stored', badge: 'Connected', tone: 'emerald' },
        { title: 'IDE cadence · Cursor + Claude Code', meta: '4.2 commits/hr · 2/3 safe build slots active', badge: 'Synced', tone: 'emerald' },
        { title: 'Proof ledger sync -> Profiles #014 & #021', meta: 'CI recovery & verification telemetry updated', badge: 'Verified', tone: 'emerald' },
      ],
      ledgerlite: [
        { title: 'Webhook: read-only repository hook', meta: 'github.com/aaravm/ledgerlite · 41 verified commits', badge: 'Connected', tone: 'emerald' },
        { title: 'IDE cadence · Claude Code + Cursor', meta: '3.9 commits/hr · Zero raw source persisted', badge: 'Synced', tone: 'emerald' },
        { title: 'Profile #014 score recalculation', meta: '98% CI pass rate · Tier 4 status confirmed', badge: 'Verified', tone: 'emerald' },
      ],
      clinicqueue: [
        { title: 'Webhook: read-only repository hook', meta: 'github.com/saraiqbal/clinicqueue · 64 verified commits', badge: 'Connected', tone: 'emerald' },
        { title: 'IDE cadence · Claude + React', meta: 'Live clinic telemetry · 0 lines retained', badge: 'Synced', tone: 'emerald' },
        { title: 'Profile #021 score recalculation', meta: '95 Domain · 91 Verification confirmed', badge: 'Verified', tone: 'emerald' },
      ],
    },
  },
];

const STICKY_TOP_PX = 80;

export function PlatformWindowShowcase({
  onNavigate,
}: {
  onNavigate: (view: ViewId) => void;
}) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const activeBarRef = useRef<HTMLSpanElement | null>(null);
  const lastIndexRef = useRef<number>(0);

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [selectedYardSlug, setSelectedYardSlug] = useState<
    'proppulse-ai' | 'ledgerlite' | 'clinicqueue'
  >('proppulse-ai');

  const syncFromScroll = useCallback(() => {
    const runwayEl = runwayRef.current;
    const stickyEl = stickyRef.current;
    if (!runwayEl || !stickyEl) return;

    const runwayRect = runwayEl.getBoundingClientRect();
    const progress = computeShowcaseProgressFromGeometry({
      runwayTop: runwayRect.top,
      runwayHeight: runwayEl.offsetHeight,
      cardHeight: stickyEl.offsetHeight,
      viewportHeight: window.innerHeight,
      stickyTopPx: STICKY_TOP_PX,
    });
    const next = computeShowcaseStepFromProgress(progress);

    stickyEl.dataset.scrollProgress = next.progress.toFixed(3);
    if (activeBarRef.current) {
      activeBarRef.current.style.transform = `scaleX(${next.stepProgress.toFixed(4)})`;
    }

    if (next.activeIndex !== lastIndexRef.current) {
      lastIndexRef.current = next.activeIndex;
      setActiveIndex(next.activeIndex);
    }
  }, []);

  useEffect(() => {
    let rafId = 0;
    const onScrollOrResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncFromScroll);
    };

    syncFromScroll();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && stickyRef.current
        ? new ResizeObserver(onScrollOrResize)
        : null;
    if (resizeObserver && runwayRef.current && stickyRef.current) {
      resizeObserver.observe(runwayRef.current);
      resizeObserver.observe(stickyRef.current);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      resizeObserver?.disconnect();
    };
  }, [syncFromScroll]);

  const activeTab: ShowcaseTabId =
    SHOWCASE_TOUR_STEPS[activeIndex] ?? SHOWCASE_TOUR_STEPS[0];
  const activeConfig =
    SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];
  const activeRows = activeConfig.rowsByYard[selectedYardSlug];

  function handleTabClick(tabId: ShowcaseTabId) {
    const targetIdx = Math.max(0, SHOWCASE_TOUR_STEPS.indexOf(tabId));
    lastIndexRef.current = targetIdx;
    setActiveIndex(targetIdx);

    const runwayEl = runwayRef.current;
    const stickyEl = stickyRef.current;
    if (!runwayEl || !stickyEl) return;

    const runwayRect = runwayEl.getBoundingClientRect();
    const runwayDocumentTop = runwayRect.top + window.scrollY;
    const targetScrollY = computeScrollYForShowcaseTab({
      runwayDocumentTop,
      runwayHeight: runwayEl.offsetHeight,
      cardHeight: stickyEl.offsetHeight,
      viewportHeight: window.innerHeight,
      stickyTopPx: STICKY_TOP_PX,
      tabId,
    });

    window.scrollTo({
      top: targetScrollY,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }

  return (
    <div
      ref={runwayRef}
      data-testid="showcase-scroll-runway"
      className="relative md:min-h-[210vh]"
    >
      <div
        ref={stickyRef}
        data-testid="platform-window-showcase"
        data-active-tab={activeTab}
        data-active-index={activeIndex}
        data-scroll-progress="0.000"
        className="border border-white/[0.1] bg-[#0B0B0E] md:sticky md:top-20"
      >
        {/* 4 Working Showcase Buttons + Quiet Scroll Step Counter */}
        <div className="flex flex-col border-b border-white/[0.08] bg-[#09090B] lg:flex-row lg:items-stretch lg:justify-between">
          <div
            role="tablist"
            aria-label="ShipYards workflow walkthrough"
            className="grid flex-1 grid-cols-2 divide-x divide-y divide-white/[0.08] sm:grid-cols-4 sm:divide-y-0"
          >
            {SHOWCASE_TABS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              const isPassed = idx < activeIndex;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleTabClick(tab.id)}
                  className={`relative flex min-h-[48px] items-center justify-between gap-2 overflow-hidden px-4 py-3 text-left text-[13px] font-medium transition-colors ${
                    isSelected
                      ? 'bg-[#FAFAFA] text-[#09090B]'
                      : 'bg-[#0D0D10] text-[#A1A1AA] hover:bg-[#141418] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className={`font-mono-tabular text-[11px] ${
                        isSelected ? 'text-[#52525B]' : 'text-[#71717A]'
                      }`}
                    >
                      0{idx + 1}
                    </span>
                    <span className="truncate">{tab.label}</span>
                  </span>

                  {isSelected ? (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 bg-[#059669]"
                    />
                  ) : isPassed ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-[#34D399]/75"
                      aria-hidden="true"
                    />
                  ) : null}

                  {/* Live scroll-scrubbed progress beam inside active tab */}
                  {isSelected && (
                    <span
                      ref={activeBarRef}
                      aria-hidden="true"
                      style={{ transform: 'scaleX(0)' }}
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-[#10B981]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-2.5 lg:border-t-0 lg:border-l">
            <span className="font-mono-tabular text-[11px] text-[#8B8B94]">
              0{activeIndex + 1} / 04 · Scroll
            </span>
          </div>
        </div>

        {/* Main Split: Editorial Context Left + Live shipyards.dev Terminal Right */}
        <div className="grid lg:grid-cols-[0.88fr_1.12fr] lg:divide-x lg:divide-white/[0.08]">
          {/* Left Narrative Column */}
          <div className="flex min-w-0 flex-col justify-between p-6 sm:p-8">
            <motion.div
              key={activeConfig.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
            >
              <div className="font-mono-tabular flex items-center gap-2 text-[11.5px] font-medium text-[#34D399]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{activeConfig.label}</span>
              </div>

              <h3
                className="mt-3 text-[24px] leading-[1.15] font-bold tracking-[-0.025em] text-[#FAFAFA] sm:text-[28px]"
                style={{ textWrap: 'balance' }}
              >
                {activeConfig.headline}
              </h3>

              <p className="mt-4 text-[14.5px] leading-[1.65] text-[#D4D4D8]">
                {activeConfig.bodyPrimary}
              </p>

              <p className="mt-3 text-[13.5px] leading-[1.65] text-[#A1A1AA]">
                {activeConfig.bodySecondary}
              </p>
            </motion.div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5">
              <button
                type="button"
                onClick={() => onNavigate('yard')}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-4 text-[13px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                <span>Open live in The Yard</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span className="font-mono-tabular text-[11.5px] text-[#71717A]">
                {activeConfig.auditLabel}
              </span>
            </div>
          </div>

          {/* Right Architectural App / Terminal Frame (zero macOS 3-dot traffic lights) */}
          <div className="min-w-0 bg-[#09090B] p-4 sm:p-6">
            <div className="min-w-0 overflow-hidden border border-white/[0.12] bg-[#0D0D10]">
              {/* App Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#111114] px-4 py-2.5">
                <div className="font-mono-tabular flex items-center gap-2 text-[11.5px] text-[#D4D4D8]">
                  <Terminal className="h-3.5 w-3.5 shrink-0 text-[#34D399]" aria-hidden="true" />
                  <span className="truncate">{activeConfig.auditLabel}</span>
                </div>

                <div className="font-mono-tabular flex items-center gap-1.5 border border-white/[0.1] bg-[#09090B] px-3 py-1 text-[11.5px] text-[#A1A1AA]">
                  <Lock className="h-3 w-3 shrink-0 text-[#71717A]" aria-hidden="true" />
                  <span>app.shipyards.dev</span>
                </div>

                <span className="font-mono-tabular inline-flex items-center gap-1.5 text-[11px] text-[#34D399]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 bg-[#34D399]" />
                  {activeConfig.syncLabel}
                </span>
              </div>

              {/* App Body: Sidebar + Active Pane */}
              <div className="grid sm:grid-cols-[175px_1fr] sm:divide-x sm:divide-white/[0.08]">
                {/* Left Sidebar */}
                <div className="flex min-w-0 flex-col justify-between border-b border-white/[0.08] bg-[#0B0B0E] p-3 sm:border-b-0">
                  <div>
                    <div className="px-2 pb-1.5 text-[10.5px] font-medium text-[#71717A]">
                      Workspace
                    </div>
                    <div className="space-y-0.5">
                      {(
                        [
                          ['Dashboard', 'workspace'],
                          ['Pipeline', 'pipeline'],
                          ['CI Gate', 'ci'],
                          ['GitHub Hook', 'github'],
                        ] as const
                      ).map(([label, tabTarget]) => {
                        const active = activeTab === tabTarget;
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => handleTabClick(tabTarget)}
                            className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors ${
                              active
                                ? 'bg-[#18181B] text-[#FAFAFA]'
                                : 'text-[#8B8B94] hover:bg-white/[0.03] hover:text-[#D4D4D8]'
                            }`}
                          >
                            <span>{label}</span>
                            {active && (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 bg-[#34D399]"
                              />
                            )}
                          </button>
                        );
                      })}
                      <div className="flex items-center justify-between px-2.5 py-1.5 text-[12px] text-[#8B8B94]">
                        <span>Roles (5)</span>
                        <span className="font-mono-tabular text-[10.5px] text-[#71717A]">
                          active
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-white/[0.06] pt-3">
                    <div className="px-2 pb-1.5 text-[10.5px] font-medium text-[#71717A]">
                      Active Yards
                    </div>
                    <div className="space-y-0.5">
                      {(['proppulse-ai', 'ledgerlite', 'clinicqueue'] as const).map(
                        (slug) => {
                          const isYardActive = selectedYardSlug === slug;
                          return (
                            <button
                              key={slug}
                              type="button"
                              onClick={() => setSelectedYardSlug(slug)}
                              className={`font-mono-tabular flex w-full items-center justify-between px-2.5 py-1 text-left text-[11.5px] transition-colors ${
                                isYardActive
                                  ? 'bg-white/[0.06] text-[#FAFAFA]'
                                  : 'text-[#71717A] hover:text-[#D4D4D8]'
                              }`}
                            >
                              <span className="truncate">{slug}</span>
                              {isYardActive && (
                                <span className="text-[10px] text-[#34D399]">●</span>
                              )}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Live Terminal Pane */}
                <div className="min-h-[268px] min-w-0 p-4">
                  <motion.div
                    key={`${activeConfig.id}-${selectedYardSlug}`}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14, ease: EASE_OUT }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                      <div>
                        <div className="font-mono-tabular text-[11px] text-[#8B8B94]">
                          {selectedYardSlug} · {activeConfig.sidebarLabel}
                        </div>
                        <div className="mt-0.5 text-[14px] font-semibold text-[#FAFAFA]">
                          {activeConfig.label} verification view
                        </div>
                      </div>
                      <span className="font-mono-tabular border border-[hsl(var(--emerald-500)/0.35)] bg-[#09090B] px-2 py-0.5 text-[11px] font-medium text-[#34D399]">
                        200 OK · Synced
                      </span>
                    </div>

                    <div className="mt-3 divide-y divide-white/[0.06] border border-white/[0.08] bg-[#09090B]">
                      {activeRows.map((row) => (
                        <div
                          key={row.title}
                          className="flex items-start justify-between gap-3 px-3.5 py-3"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[12.5px] font-medium text-[#FAFAFA]">
                              {row.title}
                            </div>
                            <div className="font-mono-tabular mt-0.5 truncate text-[11px] text-[#8B8B94]">
                              {row.meta}
                            </div>
                          </div>
                          <span
                            className={`font-mono-tabular shrink-0 border px-2 py-0.5 text-[10.5px] font-medium ${
                              row.tone === 'emerald'
                                ? 'border-[hsl(var(--emerald-500)/0.3)] bg-[#0D0D10] text-[#34D399]'
                                : 'border-white/[0.12] bg-[#0D0D10] text-[#D4D4D8]'
                            }`}
                          >
                            {row.badge}
                          </span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function YardSectionPreview({
  yards,
  projects,
  isAuthenticated,
  onEnterPlatform,
  onInspectProject,
}: {
  yards: YardWorkspace[];
  projects: YardProject[];
  isAuthenticated: boolean;
  onEnterPlatform: (view: ViewId) => void;
  onInspectProject: (project: YardProject) => void;
}) {
  const [activeTab, setActiveTab] = useState<'board' | 'roles' | 'shipped'>('board');
  const railRef = useRef<HTMLDivElement | null>(null);

  const sampleYard = yards[0];
  const sampleTasks = sampleYard?.workflows.slice(0, 4) ?? [];
  const featuredProjects = projects.slice(0, 4);
  const railItems: Array<
    | { kind: 'project'; project: YardProject }
    | { kind: 'quote'; quote: (typeof SHOWCASE_QUOTES)[number] }
  > = [
    ...(featuredProjects[0] ? [{ kind: 'project' as const, project: featuredProjects[0] }] : []),
    ...(featuredProjects[1] ? [{ kind: 'project' as const, project: featuredProjects[1] }] : []),
    { kind: 'quote', quote: SHOWCASE_QUOTES[0] },
    ...(featuredProjects[2] ? [{ kind: 'project' as const, project: featuredProjects[2] }] : []),
    { kind: 'quote', quote: SHOWCASE_QUOTES[1] },
    ...(featuredProjects[3] ? [{ kind: 'project' as const, project: featuredProjects[3] }] : []),
  ];

  function toPlainStatus(status: string) {
    if (status === 'Verified') return { label: 'Verified live', tone: 'text-[#34D399]' };
    if (status === 'Checks Passing') return { label: 'Ready for review', tone: 'text-[#34D399]' };
    if (status === 'Executing') return { label: 'In progress', tone: 'text-[#F59E0B]' };
    return { label: 'Planned', tone: 'text-[#A1A1AA]' };
  }

  return (
    <section
      id="section-yard"
      data-route-section="02 · The Yard"
      aria-label="The Yard shared workspace overview"
      className="scroll-mt-20 border-b border-white/[0.08] py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="mb-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-[600px]">
            <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
              02 · The Yard
            </p>
            <h2
              className="mt-2 text-[32px] leading-[1.08] font-bold tracking-[-0.03em] text-[#FAFAFA] sm:text-[42px]"
              style={{ textWrap: 'balance' }}
            >
              One shared workshop for your entire build.
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-[#A1A1AA]">
              See who is working on each part of your product, follow progress
              step by step, and review working launches — all without messy
              spreadsheets.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onEnterPlatform('yard')}
            className="inline-flex h-10 shrink-0 items-center gap-2 self-start whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] lg:self-end"
          >
            <span>{isAuthenticated ? 'Open The Yard' : 'Sign in to open The Yard'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Scroll-triggered 4-step interactive walkthrough */}
        <div className="mb-12">
          <PlatformWindowShowcase onNavigate={onEnterPlatform} />
        </div>

        {/* Clean 3-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Preview workspace features"
          className="mb-6 grid grid-cols-1 divide-y divide-white/[0.08] border border-white/[0.1] bg-[#09090B] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          {(
            [
              ['board', 'Simple project board'],
              ['roles', 'Clear team roles'],
              ['shipped', 'Built in the Yard'],
            ] as const
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`flex min-h-[44px] items-center justify-between px-5 py-2.5 text-left text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#FAFAFA] text-[#09090B]'
                    : 'bg-[#0D0D10] text-[#A1A1AA] hover:bg-[#141418] hover:text-[#FAFAFA]'
                }`}
              >
                <span>{label}</span>
                {active && (
                  <span aria-hidden="true" className="h-1.5 w-1.5 bg-[#09090B]" />
                )}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'board' && sampleYard && (
            <motion.div
              key="yard-board"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="border border-white/[0.1] bg-[#0D0D10]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#111114] px-5 py-3.5">
                <div>
                  <span className="text-[14px] font-semibold text-[#FAFAFA]">
                    {sampleYard.name}
                  </span>
                  <span className="ml-2.5 text-[12.5px] text-[#8B8B94]">
                    Example active project · {sampleYard.members.length} team members
                  </span>
                </div>
                <span className="font-mono-tabular text-[12px] text-[#34D399]">
                  3 clear milestones
                </span>
              </div>

              <div className="divide-y divide-white/[0.06]">
                {sampleTasks.map((task) => {
                  const statusInfo = toPlainStatus(task.status);
                  const assigneeName =
                    PEOPLE_DIRECTORY.find((p) => p.id === task.assigneePersonId)
                      ?.name ?? 'Team builder';
                  return (
                    <div
                      key={task.id}
                      className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-medium text-[#FAFAFA]">
                          {task.title}
                        </div>
                        <div className="mt-0.5 truncate text-[12.5px] text-[#8B8B94]">
                          {task.domainConstraint}
                        </div>
                      </div>
                      <div className="text-[13px] text-[#A1A1AA]">
                        <span className="text-[#E4E4E7]">{assigneeName}</span>{' '}
                        · {task.assigneeRole}
                      </div>
                      <span
                        className={`font-mono-tabular text-left text-[12px] font-medium sm:text-right ${statusInfo.tone}`}
                      >
                        {statusInfo.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#09090B]/60 px-5 py-3.5 text-[12.5px] text-[#8B8B94]">
                <span>
                  Assign tasks, leave feedback, and approve finished milestones inside The Yard.
                </span>
                <button
                  type="button"
                  onClick={() => onEnterPlatform('yard')}
                  className="inline-flex items-center gap-1 font-medium text-[#FAFAFA] hover:underline"
                >
                  Open full workspace
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          )}

          {activeTab === 'roles' && (
            <motion.div
              key="yard-roles"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="border border-white/[0.1] bg-[#0D0D10]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#111114] px-5 py-3.5">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#FAFAFA]">
                  <Users className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
                  <span>Every project clearly splits responsibilities</span>
                </div>
                <span className="text-[12px] text-[#8B8B94]">
                  Switch hats across different builds
                </span>
              </div>
              <div className="grid divide-y divide-white/[0.08] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-5">
                {YARD_ROLE_CARDS.map((card, idx) => (
                  <div
                    key={card.role}
                    className={`p-5 ${
                      idx >= 2 ? 'sm:border-t sm:border-white/[0.08] lg:border-t-0' : ''
                    }`}
                  >
                    <div className="text-[13.5px] font-semibold text-[#FAFAFA]">
                      {card.role}
                    </div>
                    <p className="mt-2 text-[13px] leading-relaxed text-[#A1A1AA]">
                      {card.summary}
                    </p>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {activeTab === 'shipped' && (
            <motion.div
              key="yard-shipped"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
            >
              <div className="mb-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => railRef.current?.scrollBy({ left: -340, behavior: 'smooth' })}
                  aria-label="Scroll previous shipped projects"
                  className="grid h-9 w-9 place-items-center border border-white/[0.12] bg-[#0D0D10] text-[#D4D4D8] hover:border-white/[0.28]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => railRef.current?.scrollBy({ left: 340, behavior: 'smooth' })}
                  aria-label="Scroll next shipped projects"
                  className="grid h-9 w-9 place-items-center border border-white/[0.12] bg-[#0D0D10] text-[#D4D4D8] hover:border-white/[0.28]"
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div
                ref={railRef}
                className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:thin]"
              >
                {railItems.map((entry) => {
                  if (entry.kind === 'quote') {
                    return (
                      <article
                        key={entry.quote.id}
                        className="flex w-[300px] shrink-0 snap-start flex-col justify-between border border-white/[0.1] bg-[#111114] p-6"
                      >
                        <blockquote className="text-[15px] leading-[1.55] font-medium text-[#FAFAFA]">
                          {entry.quote.quote}
                        </blockquote>
                        <div className="mt-6 flex items-center gap-3 border-t border-white/[0.08] pt-4">
                          <span className="font-mono-tabular grid h-8 w-8 shrink-0 place-items-center border border-white/[0.12] bg-[#09090B] text-[12px] font-semibold text-[#FAFAFA]">
                            {entry.quote.handle.slice(1, 3).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[12.5px] font-semibold text-[#FAFAFA]">
                              {entry.quote.handle}
                            </div>
                            <div className="truncate text-[11.5px] text-[#A1A1AA]">
                              {entry.quote.context}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  }

                  const { project } = entry;
                  return (
                    <article
                      key={project.id}
                      className="flex w-[310px] shrink-0 snap-start flex-col justify-between border border-white/[0.1] bg-[#0D0D10]"
                    >
                      <div className="p-5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-[16px] font-semibold text-[#FAFAFA]">
                            {project.title}
                          </h3>
                          <span
                            className={`font-mono-tabular text-[11px] font-medium ${
                              project.warn ? 'text-[#F59E0B]' : 'text-[#34D399]'
                            }`}
                          >
                            {project.state}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12px] text-[#8B8B94]">
                          by {project.builderName} · {project.categoryLabel}
                        </p>
                        <p className="mt-3 text-[13.5px] leading-relaxed text-[#A1A1AA]">
                          {project.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between border-t border-white/[0.08] bg-[#111114] px-5 py-3">
                        <span className="text-[12px] text-[#A1A1AA]">
                          {project.stack}
                        </span>
                        <button
                          type="button"
                          onClick={() => onInspectProject(project)}
                          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#FAFAFA] hover:underline"
                        >
                          {isAuthenticated ? 'Inspect launch' : 'Sign in to view'}
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

export function BuildersSectionPreview({
  builders,
  isAuthenticated,
  onEnterBuilders,
  onInspectBuilder,
}: {
  builders: BuilderProfile[];
  isAuthenticated: boolean;
  onEnterBuilders: () => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
}) {
  const [domainFilter, setDomainFilter] = useState<string>('All');
  const domains = ['All', 'Fintech', 'Healthcare', 'Commerce', 'Logistics'];

  const filteredBuilders = useMemo(() => {
    const base =
      domainFilter === 'All'
        ? builders
        : builders.filter((b) => b.domainKey === domainFilter);
    return base.slice(0, 3);
  }, [builders, domainFilter]);

  return (
    <section
      id="section-builders"
      data-route-section="03 · Builders"
      aria-label="Builders preview directory"
      className="scroll-mt-20 border-b border-white/[0.08] py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="mb-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-[580px]">
            <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
              03 · Builders
            </p>
            <h2
              className="mt-2 text-[32px] leading-[1.08] font-bold tracking-[-0.03em] text-[#FAFAFA] sm:text-[42px]"
              style={{ textWrap: 'balance' }}
            >
              Real track records, not résumés.
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-[#A1A1AA]">
              Browse builders by the industries they actually know — from clinic
              queues to financial tools — and check the real apps they launched.
            </p>
          </div>

          <button
            type="button"
            onClick={onEnterBuilders}
            className="inline-flex h-10 shrink-0 items-center gap-2 self-start whitespace-nowrap border border-white/[0.16] bg-[#0D0D10] px-4 text-[13.5px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.3] hover:bg-[#141418] lg:self-end"
          >
            <span>
              {isAuthenticated ? 'Open full directory' : 'Sign in to browse all builders'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Simple Domain Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter featured builders by industry"
          className="mb-6 flex flex-wrap divide-x divide-white/[0.08] border border-white/[0.1] bg-[#0D0D10] sm:inline-flex"
        >
          {domains.map((domain) => {
            const active = domainFilter === domain;
            return (
              <button
                key={domain}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDomainFilter(domain)}
                className={`h-9 px-4 text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'bg-[#FAFAFA] text-[#09090B]'
                    : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#FAFAFA]'
                }`}
              >
                {domain}
              </button>
            );
          })}
        </div>

        {/* Builder Cards */}
        <div className="grid grid-cols-1 gap-px border border-white/[0.1] bg-white/[0.08] md:grid-cols-3">
          {filteredBuilders.map((builder) => {
            const avgScore = Math.round(
              (builder.scores.domain +
                builder.scores.direction +
                builder.scores.verification) /
                3
            );
            return (
              <article
                key={builder.id}
                className="flex flex-col justify-between bg-[#0D0D10] p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid h-10 w-10 shrink-0 place-items-center border border-white/[0.12] bg-[#141418] text-[13px] font-semibold text-[#FAFAFA]"
                      >
                        {builder.initials}
                      </span>
                      <div>
                        <h3 className="text-[16px] font-semibold text-[#FAFAFA]">
                          {builder.name}
                        </h3>
                        <p className="text-[12px] text-[#8B8B94]">
                          {builder.location}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="tabular-nums text-[17px] font-semibold text-[#FAFAFA]">
                        ${builder.rate}
                        <span className="text-[11.5px] font-normal text-[#8B8B94]">
                          /hr
                        </span>
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[#34D399]">
                        {avgScore}/100 avg
                      </div>
                    </div>
                  </div>

                  <p className="mt-4 text-[13.5px] font-medium text-[#E4E4E7]">
                    {builder.domain}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[#A1A1AA]">
                    Latest launch:{' '}
                    <span className="font-medium text-[#FAFAFA]">
                      {builder.latestLaunch.name}
                    </span>{' '}
                    — {builder.latestLaunch.summary}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-white/[0.08] pt-4">
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#34D399]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {builder.availability}
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectBuilder(builder)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#FAFAFA] hover:underline"
                  >
                    <span>{isAuthenticated ? 'View profile' : 'Sign in to view'}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Visual Signal Comparison */}
        <div className="mt-8">
          <SignalRadar builders={builders} onInspectBuilder={onInspectBuilder} />
        </div>
      </div>
    </section>
  );
}

export function HowItWorksSectionPreview({
  isAuthenticated,
  onEnterHowItWorks,
}: {
  isAuthenticated: boolean;
  onEnterHowItWorks: () => void;
}) {
  const [role, setRole] = useState<'founder' | 'builder'>('founder');
  const steps = LANDING_HOW_STEPS[role];

  return (
    <section
      id="section-how"
      data-route-section="04 · How It Works"
      aria-label="How ShipYards works"
      className="scroll-mt-20 border-b border-white/[0.08] py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="mb-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-[580px]">
            <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
              04 · How It Works
            </p>
            <h2
              className="mt-2 text-[32px] leading-[1.08] font-bold tracking-[-0.03em] text-[#FAFAFA] sm:text-[42px]"
              style={{ textWrap: 'balance' }}
            >
              Simple from day one. Built for both sides.
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-[#A1A1AA]">
              Whether you’re launching a new business idea or connecting your
              GitHub to show real products you built, getting started takes a
              few minutes.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Choose your perspective"
            className="inline-flex shrink-0 divide-x divide-white/[0.08] self-start border border-white/[0.12] bg-[#0D0D10] lg:self-end"
          >
            {(
              [
                ['founder', 'I’m a Founder'],
                ['builder', 'I’m a Builder'],
              ] as const
            ).map(([id, label]) => {
              const active = role === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRole(id)}
                  className={`h-10 px-4 text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[#FAFAFA] text-[#09090B]'
                      : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#FAFAFA]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={role}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="grid grid-cols-1 divide-y divide-white/[0.08] border border-white/[0.1] bg-[#0D0D10] lg:grid-cols-3 lg:divide-x lg:divide-y-0"
          >
            {steps.map((step) => (
              <div key={step.no} className="p-6">
                <div className="font-mono-tabular text-[12px] font-semibold text-[#34D399]">
                  Step {step.no}
                </div>
                <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.65] text-[#A1A1AA]">
                  {step.body}
                </p>
              </div>
            ))}
          </motion.div>
        </AnimatePresence>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-white/[0.08] bg-[#0D0D10] px-5 py-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-[#A1A1AA]">
            <span className="inline-flex items-center gap-2 text-[#E4E4E7]">
              <GitBranch className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
              Your source code stays in your own GitHub repository
            </span>
            <span aria-hidden="true" className="hidden text-[#52525B] sm:inline">
              ·
            </span>
            <span>Pay per finished milestone</span>
          </div>

          <button
            type="button"
            onClick={onEnterHowItWorks}
            className="inline-flex h-9 items-center gap-1.5 border border-white/[0.16] bg-[#111114] px-4 text-[13px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.3]"
          >
            <span>
              {isAuthenticated
                ? 'Open GitHub Connect'
                : 'Sign in to get started'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export function ForFoundersSectionPreview({
  isAuthenticated,
  onEnterFounders,
  onEnterYard,
  onSelectStarterBrief,
}: {
  isAuthenticated: boolean;
  onEnterFounders: () => void;
  onEnterYard: () => void;
  onSelectStarterBrief: (brief: {
    what: string;
    domain: string;
    done: string;
  }) => void;
}) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const closeFrameRef = useRef<number>(0);

  useEffect(() => {
    return () => cancelAnimationFrame(closeFrameRef.current);
  }, []);

  function scheduleCloseIfLeaving(targetIdx: number) {
    cancelAnimationFrame(closeFrameRef.current);
    closeFrameRef.current = requestAnimationFrame(() => {
      setOpenIndex((prev) => (prev === targetIdx ? null : prev));
    });
  }

  function openQuestion(targetIdx: number) {
    cancelAnimationFrame(closeFrameRef.current);
    setOpenIndex(targetIdx);
  }

  return (
    <>
      <section
        id="section-hire"
        data-route-section="05 · For Founders"
        aria-label="For founders planning and starter templates"
        className="scroll-mt-20 border-b border-white/[0.08] py-16 lg:py-24"
      >
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          {/* Economics Comparison */}
          <div className="grid items-start gap-10 lg:grid-cols-[0.95fr_1.15fr] lg:gap-14">
            <div className="min-w-0">
              <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
                05 · For Founders
              </p>
              <h2
                className="mt-2 text-[34px] leading-[1.08] font-bold tracking-[-0.035em] text-[#FAFAFA] sm:text-[42px]"
                style={{ textWrap: 'balance' }}
              >
                One proven builder over months of hiring overhead.
              </h2>
              <p className="mt-4 max-w-[38ch] text-[15.5px] leading-relaxed text-[#A1A1AA]">
                You don’t need a massive retainer or six-month recruiting cycle
                just to launch your first real product. Start small, check real
                progress, and scale as customers arrive.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <MagneticButton
                  type="button"
                  onClick={onEnterFounders}
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-5 text-[14px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                >
                  <span>
                    {isAuthenticated
                      ? 'Open Founder Studio'
                      : 'Sign in & start your project'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </MagneticButton>
              </div>
            </div>

            <div className="min-w-0 border border-white/[0.1] bg-[#09090B]">
              <div className="border-b border-white/[0.08] bg-[#111114] px-5 py-3.5 text-[12.5px] text-[#A1A1AA]">
                <strong className="font-semibold text-[#FAFAFA]">
                  Typical cost &amp; time to launch.
                </strong>{' '}
                Compare ways teams get a first version live.
              </div>

              <div className="divide-y divide-white/[0.06]">
                {COMPARISON_ROWS.map((row) => (
                  <div
                    key={row.name}
                    className="grid grid-cols-1 gap-2 px-5 py-3.5 sm:grid-cols-[1.25fr_0.9fr_auto] sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-[#FAFAFA]">
                        {row.name}
                      </div>
                      <div className="truncate text-[11.5px] text-[#8B8B94]">
                        {row.sub}
                      </div>
                    </div>

                    <div className="h-[2px] w-full bg-white/[0.08]">
                      <div
                        className={`h-full ${
                          row.accent ? 'bg-[#34D399]' : 'bg-[#52525B]'
                        }`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>

                    <span
                      className={`font-mono-tabular shrink-0 text-[12.5px] font-medium sm:text-right ${
                        row.accent ? 'text-[#34D399]' : 'text-[#D4D4D8]'
                      }`}
                    >
                      {row.amount}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 4 Plain-English Project Starters */}
          <div className="mt-14">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                Or start from a ready-made project idea
              </h3>
              <span className="text-[13px] text-[#8B8B94]">
                Pick an industry to prefill your plan inside the platform
              </span>
            </div>

            <div className="grid divide-y divide-white/[0.08] border border-white/[0.1] bg-[#0D0D10] md:grid-cols-2 md:divide-x md:divide-y-0 lg:grid-cols-4">
              {STARTER_PROJECT_IDEAS.map((item, idx) => (
                <div
                  key={item.domain}
                  className={`flex flex-col justify-between p-6 ${
                    idx >= 2 ? 'md:border-t md:border-white/[0.08] lg:border-t-0' : ''
                  }`}
                >
                  <div>
                    <div className="font-mono-tabular text-[12px] font-semibold text-[#34D399]">
                      {item.domain}
                    </div>
                    <p className="mt-3 text-[14px] leading-relaxed text-[#E4E4E7]">
                      {item.quote}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSelectStarterBrief({
                        what: item.what,
                        domain: item.domain,
                        done: item.done,
                      })
                    }
                    className="mt-6 inline-flex h-9 items-center gap-1.5 self-start text-[12.5px] font-medium text-[#FAFAFA] transition-colors hover:text-[#34D399]"
                  >
                    <span>
                      {isAuthenticated
                        ? 'Use this project idea'
                        : 'Sign in with this idea'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Simple FAQ */}
      <section
        id="section-faq"
        aria-label="Frequently asked questions"
        className="border-b border-white/[0.08] py-16 lg:py-20"
      >
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr]">
            <div>
              <h2 className="text-[32px] leading-[1.08] font-bold tracking-[-0.03em] text-[#FAFAFA] sm:text-[38px]">
                Common questions.
              </h2>
              <p className="mt-3 text-[14.5px] leading-relaxed text-[#A1A1AA]">
                Ready to see more?{' '}
                <button
                  type="button"
                  onClick={onEnterYard}
                  className="text-[#FAFAFA] underline decoration-white/30 underline-offset-4 hover:decoration-white"
                >
                  {isAuthenticated
                    ? 'Open The Yard workspace'
                    : 'Sign in with a preview account'}
                </button>{' '}
                to explore active project boards hands-on.
              </p>
            </div>

            <LayoutGroup id="faq-liquid-accordion">
              <div
                data-testid="faq-accordion"
                onPointerLeave={(e) => {
                  if (e.pointerType !== 'touch') {
                    cancelAnimationFrame(closeFrameRef.current);
                    setOpenIndex(null);
                  }
                }}
                className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]"
              >
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openIndex === idx;
                  return (
                    <div
                      key={item.q}
                      onPointerEnter={(e) => {
                        if (e.pointerType !== 'touch') {
                          openQuestion(idx);
                        }
                      }}
                      onPointerLeave={(e) => {
                        if (e.pointerType !== 'touch') {
                          scheduleCloseIfLeaving(idx);
                        }
                      }}
                      className="relative px-3 sm:px-4"
                    >
                      {isOpen && (
                        <>
                          <motion.span
                            layoutId="faq-liquid-backdrop"
                            aria-hidden="true"
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : {
                                    type: 'spring',
                                    stiffness: 300,
                                    damping: 28,
                                    mass: 0.85,
                                  }
                            }
                            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#34D399]/[0.09] via-white/[0.035] to-transparent"
                          />
                          <motion.span
                            layoutId="faq-liquid-accent"
                            aria-hidden="true"
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : {
                                    type: 'spring',
                                    stiffness: 340,
                                    damping: 26,
                                    mass: 0.75,
                                  }
                            }
                            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#34D399]"
                          />
                        </>
                      )}

                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={(e) => {
                          if (
                            e.detail === 0 ||
                            (typeof window !== 'undefined' &&
                              window.matchMedia('(hover: none)').matches)
                          ) {
                            setOpenIndex((prev) => (prev === idx ? null : idx));
                          }
                        }}
                        className="relative z-10 flex w-full items-center justify-between gap-4 py-4 text-left text-[15px] font-medium"
                      >
                        <span
                          className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isOpen
                              ? 'translate-x-1.5 text-[#FAFAFA]'
                              : 'translate-x-0 text-[#E4E4E7]'
                          }`}
                        >
                          {item.q}
                        </span>
                        <Plus
                          className={`h-4 w-4 shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isOpen
                              ? 'rotate-45 scale-110 text-[#34D399]'
                              : 'text-[#A1A1AA]'
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      <div
                        aria-hidden={!isOpen}
                        className={`relative z-10 grid transition-[grid-template-rows,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isOpen
                            ? 'grid-rows-[1fr] opacity-100'
                            : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <p
                            className={`pr-8 pb-4 text-[14px] leading-relaxed text-[#A1A1AA] transition-[transform,opacity,filter] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              isOpen
                                ? 'translate-y-0 scale-100 opacity-100 blur-0 delay-[45ms]'
                                : '-translate-y-2.5 scale-[0.985] opacity-0 blur-[5px]'
                            }`}
                          >
                            {item.a}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </LayoutGroup>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="grid items-center gap-8 border border-white/[0.1] bg-[#0D0D10] p-6 sm:p-11 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="min-w-0">
              <h2
                data-route-anchor="closing-title"
                className="text-[32px] leading-[1.1] font-bold tracking-[-0.035em] text-[#FAFAFA] sm:text-[42px]"
                style={{ textWrap: 'balance' }}
              >
                Ready to build with someone who has shipped before?
              </h2>
              <p className="mt-3 max-w-[36em] text-[15.5px] leading-relaxed text-[#A1A1AA]">
                Step inside the ShipYards platform to browse builders, plan your
                project milestones, or launch a shared workspace in minutes.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <MagneticButton
                  type="button"
                  onClick={onEnterYard}
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap border border-[hsl(var(--emerald-400))] bg-[hsl(var(--emerald-400))] px-5 text-[14px] font-semibold text-[#09090B] transition-colors hover:bg-[hsl(var(--emerald-300))]"
                >
                  <span>
                    {isAuthenticated ? 'Enter The Yard' : 'Sign in to enter ShipYards'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </MagneticButton>
                <button
                  type="button"
                  onClick={onEnterFounders}
                  className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap border border-white/[0.14] bg-[#09090B] px-5 text-[14px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.28]"
                >
                  <span>Start a Founder project</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-w-0 border border-white/[0.1] bg-[#09090B] p-5 sm:p-6">
              <div className="text-[13px] font-semibold text-[#FAFAFA]">
                What’s waiting inside the platform
              </div>
              <ul className="mt-4 divide-y divide-white/[0.06] text-[13px] text-[#A1A1AA]">
                <li className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[#E4E4E7]">The Yard</span>
                  <span>Shared boards, roles &amp; milestone tracking</span>
                </li>
                <li className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[#E4E4E7]">For Founders</span>
                  <span>Idea estimator &amp; sandbox creator</span>
                </li>
                <li className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[#E4E4E7]">Builders Directory</span>
                  <span>Verified profiles &amp; GitHub proof</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
