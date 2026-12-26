import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, GitBranch, Lock, Mail, UserCheck } from 'lucide-react';
import type { ViewId } from '../data/shipyardsData';
import {
  createDemoSession,
  describePendingDestination,
  validatePlatformSignIn,
  type PlatformPersona,
  type PlatformSession,
} from '../utils/authLogic';
import { MagneticButton } from './MagneticButton';

interface LoginPageProps {
  pendingDestination?: ViewId | null;
  onAuthenticated: (session: PlatformSession) => void;
  onBackToLanding: () => void;
}

export function LoginPage({
  pendingDestination,
  onAuthenticated,
  onBackToLanding,
}: LoginPageProps) {
  const [authMode, setAuthMode] = useState<'email' | 'github'>('email');
  const [persona, setPersona] = useState<PlatformPersona>('founder');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [githubHandle, setGithubHandle] = useState('');
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    githubHandle?: string;
  }>({});

  const destinationLabel = describePendingDestination(pendingDestination);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const result = validatePlatformSignIn({
      mode: authMode,
      email,
      password,
      githubHandle,
      persona,
    });

    if (!result.valid || !result.session) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    onAuthenticated(result.session);
  }

  function handleQuickDemo(targetPersona: PlatformPersona) {
    setErrors({});
    onAuthenticated(createDemoSession(targetPersona));
  }

  return (
    <section
      aria-label="Sign in to ShipYards platform"
      className="relative min-h-[calc(100vh-4rem)] border-b border-white/[0.08] py-12 sm:py-16 lg:py-20"
    >
      <div
        aria-hidden="true"
        className="hero-grid-bg pointer-events-none absolute inset-0 opacity-70"
      />

      <div className="relative mx-auto max-w-[1040px] px-5 sm:px-8">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex h-9 items-center gap-2 border border-white/[0.12] bg-[#0D0D10] px-3 text-[13px] font-medium text-[#D4D4D8] transition-colors hover:border-white/[0.26] hover:text-[#FAFAFA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to landing page</span>
          </button>

          {pendingDestination &&
            pendingDestination !== 'home' &&
            pendingDestination !== 'login' && (
              <div className="inline-flex items-center gap-2 border border-white/[0.12] bg-[#111114] px-3 py-1.5 text-[12.5px] text-[#E4E4E7]">
                <Lock className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                <span>
                  Sign in to open{' '}
                  <strong className="font-semibold text-[#FAFAFA]">
                    {destinationLabel}
                  </strong>
                </span>
              </div>
            )}
        </div>

        <div className="grid items-stretch gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          {/* Primary Sign-In Form */}
          <div className="border border-white/[0.12] bg-[#0D0D10]">
            <div className="border-b border-white/[0.08] bg-[#111114] px-6 py-5">
              <p className="font-mono-tabular text-[12px] font-medium text-[#8B8B94]">
                Platform access
              </p>
              <h1 className="mt-1.5 text-[28px] leading-[1.12] font-bold tracking-[-0.03em] text-[#FAFAFA] sm:text-[32px]">
                Sign in to ShipYards
              </h1>
              <p className="mt-2 text-[14px] leading-relaxed text-[#A1A1AA]">
                Enter the shared workspace to manage projects, scope briefs, or
                connect your builder profile.
              </p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-6">
              {/* Role Selection */}
              <div className="mb-5">
                <span className="block text-[12.5px] font-medium text-[#E4E4E7]">
                  How are you using ShipYards today?
                </span>
                <div
                  role="radiogroup"
                  aria-label="Workspace role"
                  className="mt-2 grid grid-cols-2 divide-x divide-white/[0.08] border border-white/[0.1] bg-[#09090B]"
                >
                  {(
                    [
                      ['founder', 'Founder', 'Plan projects & hire'],
                      ['builder', 'Builder', 'Ship work & track profile'],
                    ] as const
                  ).map(([value, label, sub]) => {
                    const active = persona === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPersona(value)}
                        className={`px-4 py-3 text-left transition-colors ${
                          active
                            ? 'bg-[#FAFAFA] text-[#09090B]'
                            : 'text-[#D4D4D8] hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="text-[13.5px] font-semibold">{label}</div>
                        <div
                          className={`mt-0.5 text-[11.5px] ${
                            active ? 'text-[#52525B]' : 'text-[#8B8B94]'
                          }`}
                        >
                          {sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auth Method Toggle */}
              <div
                role="tablist"
                aria-label="Sign-in method"
                className="mb-5 grid grid-cols-2 divide-x divide-white/[0.08] border border-white/[0.1] bg-[#09090B]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'email'}
                  onClick={() => {
                    setAuthMode('email');
                    setErrors({});
                  }}
                  className={`flex h-10 items-center justify-center gap-2 text-[13px] font-medium transition-colors ${
                    authMode === 'email'
                      ? 'bg-[#18181B] text-[#FAFAFA]'
                      : 'text-[#8B8B94] hover:text-[#FAFAFA]'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Email &amp; password</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'github'}
                  onClick={() => {
                    setAuthMode('github');
                    setErrors({});
                  }}
                  className={`flex h-10 items-center justify-center gap-2 text-[13px] font-medium transition-colors ${
                    authMode === 'github'
                      ? 'bg-[#18181B] text-[#FAFAFA]'
                      : 'text-[#8B8B94] hover:text-[#FAFAFA]'
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>GitHub handle</span>
                </button>
              </div>

              {authMode === 'email' ? (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-[12.5px] font-medium text-[#E4E4E7]"
                    >
                      Work or personal email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
                      }}
                      placeholder="you@company.com"
                      aria-invalid={errors.email ? 'true' : undefined}
                      className="mt-1.5 h-11 w-full border border-white/[0.14] bg-[#09090B] px-3.5 text-[14px] text-[#FAFAFA] placeholder-[#71717A] focus:border-white/[0.4] focus:outline-none"
                    />
                    {errors.email && (
                      <p role="alert" className="mt-1.5 text-[12px] text-[#F59E0B]">
                        {errors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-[12.5px] font-medium text-[#E4E4E7]"
                    >
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
                      }}
                      placeholder="At least 6 characters"
                      aria-invalid={errors.password ? 'true' : undefined}
                      className="mt-1.5 h-11 w-full border border-white/[0.14] bg-[#09090B] px-3.5 text-[14px] text-[#FAFAFA] placeholder-[#71717A] focus:border-white/[0.4] focus:outline-none"
                    />
                    {errors.password && (
                      <p role="alert" className="mt-1.5 text-[12px] text-[#F59E0B]">
                        {errors.password}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="login-github"
                    className="block text-[12.5px] font-medium text-[#E4E4E7]"
                  >
                    GitHub username or profile link
                  </label>
                  <input
                    id="login-github"
                    type="text"
                    value={githubHandle}
                    onChange={(e) => {
                      setGithubHandle(e.target.value);
                      if (errors.githubHandle) {
                        setErrors((p) => ({ ...p, githubHandle: undefined }));
                      }
                    }}
                    placeholder="e.g. mayachen or https://github.com/mayachen"
                    aria-invalid={errors.githubHandle ? 'true' : undefined}
                    className="mt-1.5 h-11 w-full border border-white/[0.14] bg-[#09090B] px-3.5 text-[14px] text-[#FAFAFA] placeholder-[#71717A] focus:border-white/[0.4] focus:outline-none"
                  />
                  {errors.githubHandle && (
                    <p role="alert" className="mt-1.5 text-[12px] text-[#F59E0B]">
                      {errors.githubHandle}
                    </p>
                  )}
                  <p className="mt-2 text-[12px] text-[#8B8B94]">
                    Your repositories remain in your own GitHub account — ShipYards never stores your source code.
                  </p>
                </div>
              )}

              <div className="mt-6">
                <MagneticButton
                  type="submit"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 border border-[#FAFAFA] bg-[#FAFAFA] px-5 text-[14px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                >
                  <span>Enter ShipYards Platform</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </MagneticButton>
              </div>
            </form>
          </div>

          {/* Instant Workspace Access Column */}
          <div className="flex flex-col justify-between border border-white/[0.12] bg-[#0D0D10]">
            <div>
              <div className="border-b border-white/[0.08] bg-[#111114] px-6 py-5">
                <p className="font-mono-tabular text-[12px] font-medium text-[#34D399]">
                  Workspace preview access
                </p>
                <h2 className="mt-1.5 text-[22px] leading-[1.2] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  Instant role-based entry
                </h2>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[#A1A1AA]">
                  Sign in directly as a Founder or Verified Builder to inspect
                  active workspaces, milestone escrow, and scoping tools.
                </p>
              </div>

              <div className="divide-y divide-white/[0.08]">
                <div className="p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[15px] font-semibold text-[#FAFAFA]">
                        Maya Chen · Founder
                      </div>
                      <p className="mt-1 text-[13px] leading-relaxed text-[#A1A1AA]">
                        Scope new product briefs, review milestone previews, and
                        manage deliverables across active workspaces.
                      </p>
                    </div>
                    <span className="font-mono-tabular shrink-0 border border-white/[0.1] bg-[#111114] px-2 py-0.5 text-[11px] text-[#D4D4D8]">
                      Founder
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleQuickDemo('founder')}
                    className="mt-4 inline-flex h-10 w-full items-center justify-between border border-white/[0.16] bg-[#111114] px-4 text-[13px] font-semibold text-[#FAFAFA] transition-colors hover:border-white/[0.34] hover:bg-white/[0.06]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <UserCheck className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                      Continue as Maya Chen · Founder
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[15px] font-semibold text-[#FAFAFA]">
                        Aarav Mehta · Builder
                      </div>
                      <p className="mt-1 text-[13px] leading-relaxed text-[#A1A1AA]">
                        Access the engineering workspace, connect GitHub release
                        signals, update deliverables, and view shipped launches.
                      </p>
                    </div>
                    <span className="font-mono-tabular shrink-0 border border-white/[0.1] bg-[#111114] px-2 py-0.5 text-[11px] text-[#34D399]">
                      Profile #014
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleQuickDemo('builder')}
                    className="mt-4 inline-flex h-10 w-full items-center justify-between border border-white/[0.16] bg-[#111114] px-4 text-[13px] font-semibold text-[#FAFAFA] transition-colors hover:border-white/[0.34] hover:bg-white/[0.06]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <UserCheck className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                      Continue as Aarav Mehta · Builder
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-white/[0.08] bg-[#09090B] px-6 py-4 text-[12px] text-[#8B8B94]">
              Return to the public overview or switch accounts at any time from
              the top navigation bar.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
