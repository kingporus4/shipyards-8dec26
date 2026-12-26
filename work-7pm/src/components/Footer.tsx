import { useState, type FormEvent } from 'react';
import { ArrowUp, ArrowUpRight, Check, Command } from 'lucide-react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type {
  BuilderProfile,
  ViewId,
  YardProject,
} from '../data/shipyardsData';
import type { YardWorkspace } from '../data/yardPipelineData';
import {
  computeFooterPlatformMetrics,
  validateDispatchEmail,
} from '../utils/footerLogic';

const DISPATCH_STORAGE_KEY = 'shipyards_footer_dispatch_email_v1';

interface FooterProps {
  activeView: ViewId;
  yardMode?: 'workspace' | 'showcase';
  isAuthenticated: boolean;
  yards: YardWorkspace[];
  builders: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  graduatedProjects: YardProject[];
  baseProjects: YardProject[];
  onNavigate: (view: ViewId) => void;
  onScrollToSection: (sectionId: string, navKey: ViewId) => void;
  onNavigateShowcase: () => void;
  onOpenCommandPalette: () => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onInspectProject: (project: YardProject) => void;
}

function loadSavedDispatchEmail(): string | null {
  try {
    const raw = window.localStorage.getItem(DISPATCH_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function Footer({
  activeView,
  yardMode = 'workspace',
  isAuthenticated,
  yards,
  builders,
  customTelemetry,
  graduatedProjects,
  baseProjects,
  onNavigate,
  onScrollToSection,
  onNavigateShowcase,
  onOpenCommandPalette,
  onInspectBuilder,
  onInspectProject,
}: FooterProps) {
  const [savedEmail, setSavedEmail] = useState<string | null>(() =>
    loadSavedDispatchEmail()
  );
  const [emailInput, setEmailInput] = useState<string>('');
  const [emailError, setEmailError] = useState<string | null>(null);

  const metrics = computeFooterPlatformMetrics({
    yards,
    builders,
    customTelemetry,
    graduatedProjects,
    baseProjects,
  });

  const featuredBuilder = builders[0];
  const latestProject = graduatedProjects[0] ?? baseProjects[0];

  function handleSubscribe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const result = validateDispatchEmail(emailInput);
    if (!result.valid) {
      setEmailError(result.error ?? 'Enter a valid email address.');
      return;
    }

    setEmailError(null);
    setSavedEmail(result.normalized);
    setEmailInput('');
    try {
      window.localStorage.setItem(DISPATCH_STORAGE_KEY, result.normalized);
    } catch {
      // Ignore storage quota issues
    }
  }

  function handleResetDispatch() {
    setSavedEmail(null);
    setEmailError(null);
    try {
      window.localStorage.removeItem(DISPATCH_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  function handleScrollTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const ledgerCells = [
    {
      label: 'Shared Workspaces',
      value: String(metrics.activeYards),
      detail: 'Active product boards',
      onClick: () =>
        isAuthenticated
          ? onNavigate('yard')
          : onScrollToSection('section-yard', 'yard'),
      actionLabel: isAuthenticated ? 'Open The Yard' : 'Preview The Yard',
    },
    {
      label: 'Verified Builders',
      value: String(metrics.verifiedBuilders),
      detail: 'Proven shipped launches',
      onClick: () =>
        isAuthenticated
          ? onNavigate('builders')
          : onScrollToSection('section-builders', 'builders'),
      actionLabel: isAuthenticated ? 'Browse builders' : 'Preview builders',
    },
    {
      label: 'Staging Previews',
      value: String(metrics.liveSandboxUrls),
      detail: 'Active build environments',
      onClick: () =>
        isAuthenticated
          ? onNavigate('hire')
          : onScrollToSection('section-hire', 'hire'),
      actionLabel: isAuthenticated ? 'Open For Founders' : 'Preview For Founders',
    },
    {
      label: 'Shipped Products',
      value: String(metrics.shippedLaunches),
      detail: 'Production launches verified',
      onClick: isAuthenticated
        ? onNavigateShowcase
        : () => onScrollToSection('section-yard', 'yard'),
      actionLabel: 'View shipped products',
    },
  ];

  const navigationLinks: Array<{
    id: string;
    label: string;
    isCurrent: boolean;
    onClick: () => void;
  }> = isAuthenticated
    ? [
        {
          id: 'yard',
          label: 'The Yard',
          isCurrent: activeView === 'yard' && yardMode === 'workspace',
          onClick: () => onNavigate('yard'),
        },
        {
          id: 'showcase',
          label: 'Shipped Showcase',
          isCurrent: activeView === 'yard' && yardMode === 'showcase',
          onClick: onNavigateShowcase,
        },
        {
          id: 'builders',
          label: 'Builders Directory',
          isCurrent: activeView === 'builders',
          onClick: () => onNavigate('builders'),
        },
        {
          id: 'how',
          label: 'GitHub Connect',
          isCurrent: activeView === 'how',
          onClick: () => onNavigate('how'),
        },
        {
          id: 'hire',
          label: 'For Founders',
          isCurrent: activeView === 'hire',
          onClick: () => onNavigate('hire'),
        },
      ]
    : [
        {
          id: 'home',
          label: 'Overview',
          isCurrent: activeView === 'home',
          onClick: () => onScrollToSection('section-overview', 'home'),
        },
        {
          id: 'yard',
          label: 'The Yard',
          isCurrent: false,
          onClick: () => onScrollToSection('section-yard', 'yard'),
        },
        {
          id: 'builders',
          label: 'Builders',
          isCurrent: false,
          onClick: () => onScrollToSection('section-builders', 'builders'),
        },
        {
          id: 'how',
          label: 'How It Works',
          isCurrent: false,
          onClick: () => onScrollToSection('section-how', 'how'),
        },
        {
          id: 'hire',
          label: 'For Founders',
          isCurrent: false,
          onClick: () => onScrollToSection('section-hire', 'hire'),
        },
      ];

  const custodySpecs = [
    {
      key: 'Source custody',
      value: 'Remains in your GitHub',
    },
    {
      key: 'Payout schedule',
      value: 'Milestone-based releases',
    },
    {
      key: 'Builder vetting',
      value: 'Verified shipped work',
    },
    {
      key: 'Team structure',
      value: 'Scoped roles per project',
    },
  ];

  return (
    <footer
      aria-label="ShipYards architectural footer"
      className="border-t border-white/[0.08] bg-[#09090B]"
    >
      {/* Band 1: Live Architectural Ledger Strip */}
      <div className="border-b border-white/[0.08]">
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 lg:grid-cols-4">
          {ledgerCells.map((cell, index) => (
            <button
              key={cell.label}
              type="button"
              onClick={cell.onClick}
              aria-label={`${cell.label}: ${cell.value} — ${cell.actionLabel}`}
              className={`group flex flex-col items-start justify-between border-white/[0.08] px-5 py-5 text-left transition-colors duration-150 hover:bg-[#0D0D10] sm:px-6 ${
                index < 2 ? 'border-b lg:border-b-0' : ''
              } ${
                index % 2 === 0 ? 'border-r' : ''
              } lg:border-r lg:last:border-r-0`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#A1A1AA]">
                  {cell.label}
                </span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#FAFAFA]"
                  aria-hidden="true"
                />
              </div>

              <div className="font-mono-tabular mt-2.5 text-[24px] leading-none font-semibold tracking-[-0.03em] text-[#FAFAFA]">
                {cell.value}
              </div>

              <div className="mt-2 text-[12px] text-[#8B8B94]">
                {cell.detail}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Band 2: Brand Charter, Dispatch Form, Navigation & Guarantees */}
      <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="min-w-0 lg:col-span-4 lg:pr-4">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                if (isAuthenticated) {
                  onNavigate('yard');
                } else {
                  onScrollToSection('section-overview', 'home');
                }
              }}
              className="inline-flex items-center gap-2.5 text-[16px] font-semibold tracking-[-0.02em] text-[#FAFAFA] no-underline transition-opacity hover:opacity-85"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="h-5 w-5 text-[#FAFAFA]"
              >
                <path
                  d="M4 15.5L12 19L20 15.5M6.5 11.5L12 4L17.5 11.5H6.5Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>ShipYards</span>
            </a>

            <p className="mt-3 max-w-[36ch] text-[14px] leading-[1.65] text-[#A1A1AA]">
              Hire builders based on real products they shipped — and work
              together in one shared workspace while code stays on GitHub.
            </p>

            {/* Weekly Verified Digest Form */}
            <div className="mt-6 max-w-[400px]">
              <div className="text-[12.5px] font-medium text-[#E4E4E7]">
                Weekly shipped highlights
              </div>

              {savedEmail ? (
                <div
                  role="status"
                  className="mt-2.5 flex items-center justify-between gap-3 border border-[hsl(var(--emerald-500)/0.35)] bg-[#0D0D10] px-3.5 py-2.5 text-[13px]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium text-[hsl(var(--emerald-300))]">
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Subscribed to weekly updates</span>
                    </div>
                    <div className="font-mono-tabular mt-0.5 truncate text-[12px] text-[#A1A1AA]">
                      {savedEmail}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetDispatch}
                    className="inline-flex h-8 shrink-0 items-center border border-white/[0.12] px-2.5 text-[12px] font-medium text-[#D4D4D8] transition-colors hover:border-white/[0.24] hover:text-[#FAFAFA]"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubscribe}
                  noValidate
                  className="mt-2.5"
                >
                  <label htmlFor="footer-dispatch-email" className="sr-only">
                    Email address for weekly builder updates
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="footer-dispatch-email"
                      type="email"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (emailError) setEmailError(null);
                      }}
                      placeholder="founder@company.com"
                      aria-invalid={emailError ? 'true' : undefined}
                      className="h-10 min-w-0 flex-1 border border-white/[0.12] bg-[#0D0D10] px-3 text-[13.5px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/[0.3] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-4 text-[13px] font-semibold text-[#09090B] transition-colors duration-150 hover:bg-[#E4E4E7]"
                    >
                      Subscribe
                    </button>
                  </div>
                  {emailError && (
                    <p
                      role="alert"
                      className="mt-1.5 text-[12px] text-[hsl(var(--amber-400))]"
                    >
                      {emailError}
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>

          {/* Column 2: Navigation */}
          <div className="lg:col-span-2">
            <h2 className="text-[13px] font-semibold text-[#FAFAFA]">
              {isAuthenticated ? 'Platform' : 'Sections'}
            </h2>
            <nav aria-label="Footer navigation" className="mt-3.5 flex flex-col gap-1">
              {navigationLinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  aria-current={item.isCurrent ? 'page' : undefined}
                  className={`inline-flex min-h-[36px] items-center justify-between gap-2 text-left text-[13.5px] transition-colors ${
                    item.isCurrent
                      ? 'font-medium text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.isCurrent && (
                    <span className="font-mono-tabular text-[11px] text-[#8B8B94]">
                      Current
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          {/* Column 3: Entrypoints */}
          <div className="lg:col-span-2">
            <h2 className="text-[13px] font-semibold text-[#FAFAFA]">
              Platform
            </h2>
            <div className="mt-3.5 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => onNavigate('hire')}
                className="inline-flex min-h-[36px] items-center text-left text-[13.5px] text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
              >
                {isAuthenticated ? 'Founder Studio' : 'Sign in as Founder'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('how')}
                className="inline-flex min-h-[36px] items-center text-left text-[13.5px] text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
              >
                {isAuthenticated ? 'Connect GitHub' : 'Sign in as Builder'}
              </button>
              {featuredBuilder && (
                <button
                  type="button"
                  onClick={() => onInspectBuilder(featuredBuilder)}
                  className="inline-flex min-h-[36px] items-center text-left text-[13.5px] text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
                >
                  <span className="truncate">
                    Featured · {featuredBuilder.name}
                  </span>
                </button>
              )}
              {latestProject && (
                <button
                  type="button"
                  onClick={() => onInspectProject(latestProject)}
                  className="inline-flex min-h-[36px] items-center text-left text-[13.5px] text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
                >
                  <span className="truncate">
                    Project · {latestProject.title}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Column 4: Guarantees */}
          <div className="lg:col-span-4">
            <h2 className="text-[13px] font-semibold text-[#FAFAFA]">
              Platform standards
            </h2>
            <dl className="mt-3.5 divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
              {custodySpecs.map((spec) => (
                <div
                  key={spec.key}
                  className="flex items-baseline justify-between gap-4 py-2.5 text-[12.5px]"
                >
                  <dt className="shrink-0 whitespace-nowrap text-[#8B8B94]">
                    {spec.key}
                  </dt>
                  <dd className="whitespace-nowrap text-right text-[#D4D4D8]">
                    {spec.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      {/* Band 3: Colophon & Quick Controls */}
      <div className="border-t border-white/[0.08]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[#8B8B94]">
            <span className="font-medium text-[#D4D4D8]">
              © 2026 ShipYards
            </span>
            <span aria-hidden="true">·</span>
            <span>Code stays in your GitHub</span>
            <span aria-hidden="true">·</span>
            <span>Proof-backed builders</span>
          </div>

          <div className="flex items-center gap-4">
            {isAuthenticated && (
              <>
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
                >
                  <Command className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quick jump (⌘K)</span>
                </button>
                <span aria-hidden="true" className="text-[#52525B]">
                  ·
                </span>
              </>
            )}
            <button
              type="button"
              onClick={handleScrollTop}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
            >
              <span>Back to top</span>
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
