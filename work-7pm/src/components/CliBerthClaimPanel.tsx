import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MailCheck,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type { BuilderProfile, ViewId } from '../data/shipyardsData';
import {
  assembleClaimedBuilderBerth,
  computeDeveloperTier,
  validateVerifiedDomainEmail,
} from '../utils/founderOnboardingLogic';
import type { SimulatedBerthPreview } from '../utils/shipyardsLogic';
import { MagneticButton } from './MagneticButton';

interface CliBerthClaimPanelProps {
  preview: SimulatedBerthPreview;
  onClaimBerth: (
    builder: BuilderProfile,
    telemetry: BuilderTrustTelemetry
  ) => void;
  onNavigate: (view: ViewId) => void;
  onInspectBuilder?: (builder: BuilderProfile) => void;
}

const DOMAIN_OPTIONS: Array<
  'Fintech' | 'Healthcare' | 'Commerce' | 'Education' | 'Logistics'
> = ['Fintech', 'Healthcare', 'Commerce', 'Education', 'Logistics'];

const AI_TOOL_PRESETS = [
  'Claude Code + Cursor',
  'Cursor + Next.js',
  'Copilot + Cursor',
  'v0 + Cursor',
];

const ERROR_MODES: Array<
  'Root-cause bisect' | 'Schema-first isolate' | 'Fixture replay'
> = ['Root-cause bisect', 'Schema-first isolate', 'Fixture replay'];

export function CliBerthClaimPanel({
  preview,
  onClaimBerth,
  onNavigate,
  onInspectBuilder,
}: CliBerthClaimPanelProps) {
  const defaultTitleName = preview.handle
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const [displayName, setDisplayName] = useState(
    preview.handle === 'aaravm' ? 'Aarav Mehta' : defaultTitleName
  );
  const [domainKey, setDomainKey] = useState<
    'Fintech' | 'Healthcare' | 'Commerce' | 'Education' | 'Logistics'
  >('Fintech');
  const [verifiedEmail, setVerifiedEmail] = useState(
    `${preview.handle.toLowerCase()}@shipyards.dev`
  );
  const [location, setLocation] = useState('Remote · CLI Linked');
  const [hourlyRate, setHourlyRate] = useState(48);

  const [primaryTools, setPrimaryTools] = useState(AI_TOOL_PRESETS[0]);
  const [activeConcurrency, setActiveConcurrency] = useState<1 | 2 | 3>(2);
  const [commitsPerHour, setCommitsPerHour] = useState(3.8);
  const [promptsPerDeliverable, setPromptsPerDeliverable] = useState(15);
  const [errorRecoveryMode, setErrorRecoveryMode] = useState<
    'Root-cause bisect' | 'Schema-first isolate' | 'Fixture replay'
  >('Root-cause bisect');

  const [completedSandboxes, setCompletedSandboxes] = useState(10);
  const [ciPassRatePct, setCiPassRatePct] = useState(96);
  const [reliabilityPct, setReliabilityPct] = useState(95);

  const [symptom, setSymptom] = useState(
    'Concurrent webhook retries duplicated invoice reconciliation row'
  );
  const [rootCause, setRootCause] = useState(
    'Missing deterministic idempotency hash across ISO timestamp offsets'
  );
  const [resolution, setResolution] = useState(
    'Normalized UTC day key + SHA-256 unique constraint with replay spec'
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [publishedResult, setPublishedResult] = useState<{
    builder: BuilderProfile;
    telemetry: BuilderTrustTelemetry;
  } | null>(null);

  const emailStatus = useMemo(
    () => validateVerifiedDomainEmail(verifiedEmail),
    [verifiedEmail]
  );

  const liveProjection = useMemo(() => {
    const mockTelemetry: BuilderTrustTelemetry = {
      builderId: `preview-${preview.handle}`,
      rawMetrics: {
        completedSandboxes,
        ciPassRatePct,
        codeReviewsAccepted: completedSandboxes * 3,
        uptimePct: Number((99.4 + (ciPassRatePct - 85) * 0.036).toFixed(2)),
      },
      scalabilityTrust: {
        maxConcurrentFeatures: Math.max(2, activeConcurrency + 1),
        verifiedLocK: 18,
        label: 'Preview projection',
      },
      reliabilityPct,
      customerSatisfaction: {
        rating: Number(Math.min(5.0, 4.5 + (reliabilityPct - 85) * 0.03).toFixed(1)),
        reviewCount: Math.max(1, Math.round(completedSandboxes * 0.8)),
        latestQuote: '',
        latestFounder: '',
      },
      cliTracker: {
        activeConcurrency,
        maxSafeConcurrency: Math.max(2, activeConcurrency + 1),
        liveSandboxUrls: [],
        commitsPerHour,
        focusedHours7d: commitsPerHour * 4.8,
        aiIntegrationDepth: {
          primaryTools,
          promptsPerDeliverable,
          specRefinedPct: 92,
        },
        errorHandling: {
          primaryMode: errorRecoveryMode,
          bisectPct: 86,
          quickRestartPct: 14,
          avgRecoveryMinutes: 9,
        },
      },
      identityStamp: {
        verifiedEmail: emailStatus.email,
        domainAuthority: emailStatus.domain ?? 'unverified',
        aiAssistedBadge: primaryTools,
        troubleshootingTimeline: [],
      },
    };
    return computeDeveloperTier(mockTelemetry);
  }, [
    preview.handle,
    completedSandboxes,
    ciPassRatePct,
    activeConcurrency,
    reliabilityPct,
    commitsPerHour,
    primaryTools,
    promptsPerDeliverable,
    errorRecoveryMode,
    emailStatus,
  ]);

  function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    const res = assembleClaimedBuilderBerth({
      handle: preview.handle,
      berthNo: preview.berthNo,
      repoSlug: preview.repoSlug,
      verifiedCommits: preview.verifiedCommits,
      detectedStack: preview.detectedStack,
      scores: preview.scores,
      displayName,
      domainKey,
      verifiedEmail,
      location,
      hourlyRate: Number(hourlyRate),
      primaryTools,
      activeConcurrency,
      commitsPerHour: Number(commitsPerHour),
      promptsPerDeliverable: Number(promptsPerDeliverable),
      errorRecoveryMode,
      completedSandboxes: Number(completedSandboxes),
      ciPassRatePct: Number(ciPassRatePct),
      reliabilityPct: Number(reliabilityPct),
      troubleshootingSymptom: symptom,
      troubleshootingRootCause: rootCause,
      troubleshootingResolution: resolution,
    });

    if (res.error || !res.builder || !res.telemetry) {
      setFormError(res.error ?? 'Could not publish engineering profile.');
      return;
    }

    setFormError(null);
    onClaimBerth(res.builder, res.telemetry);
    setPublishedResult({ builder: res.builder, telemetry: res.telemetry });
  }

  return (
    <section
      data-testid="cli-berth-claim-panel"
      aria-label="CLI handshake and claim live berth"
      className="surface-card mt-6 overflow-hidden rounded-xl border border-white/[0.1]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] bg-[#0D0D10] px-6 py-4">
        <div>
          <div className="font-mono-tabular flex items-center gap-2 text-[11.5px] font-medium text-[#34D399]">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            shipyards-cli link · Profile #{preview.berthNo} · @{preview.handle}
          </div>
          <h2 className="mt-1 text-[20px] font-bold tracking-[-0.02em] text-[#FAFAFA]">
            Verify domain identity, wire CLI telemetry &amp; publish engineering profile
          </h2>
        </div>

        <div className="font-mono-tabular flex items-center gap-5 border-l border-white/[0.08] pl-5 text-right text-[12px]">
          <div>
            <div className="text-[10.5px] text-[#71717A]">Projected Tier</div>
            <div className="font-semibold text-[#FAFAFA]">
              {liveProjection.shortTag} · Trust {liveProjection.compositeTrustScore}/100
            </div>
          </div>
          <div>
            <div className="text-[10.5px] text-[#71717A]">Qualification</div>
            <div className="text-[11px] text-[#34D399]">
              {liveProjection.nextTierHint}
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handlePublish} className="divide-y divide-white/[0.08]">
        {/* Row 1: Identity Stamp + CLI Workflow Telemetry */}
        <div className="grid divide-y divide-white/[0.08] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* Identity & Domain Email Stamp */}
          <div className="space-y-4 p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#FAFAFA]">
                <MailCheck className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
                01 · Professional Identity Stamp
              </div>
              <span
                className={`font-mono-tabular text-[11px] ${
                  emailStatus.valid ? 'text-[#34D399]' : 'text-[#F59E0B]'
                }`}
              >
                {emailStatus.valid
                  ? `DNS/MX · ${emailStatus.domain}`
                  : 'Email verification required'}
              </span>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="claim-display-name"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Builder display name
                </label>
                <input
                  id="claim-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-verified-email"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Verified work domain email
                </label>
                <input
                  id="claim-verified-email"
                  type="email"
                  value={verifiedEmail}
                  onChange={(e) => setVerifiedEmail(e.target.value)}
                  placeholder="name@studio.dev"
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="claim-domain-key"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Primary domain
                </label>
                <select
                  id="claim-domain-key"
                  value={domainKey}
                  onChange={(e) =>
                    setDomainKey(
                      e.target.value as
                        | 'Fintech'
                        | 'Healthcare'
                        | 'Commerce'
                        | 'Education'
                        | 'Logistics'
                    )
                  }
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                >
                  {DOMAIN_OPTIONS.map((dom) => (
                    <option key={dom} value={dom}>
                      {dom}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="claim-location"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Base location
                </label>
                <input
                  id="claim-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-hourly-rate"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Hourly rate ($ USD)
                </label>
                <input
                  id="claim-hourly-rate"
                  type="number"
                  min={15}
                  max={350}
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-3">
              <div className="font-mono-tabular text-[11px] text-[#71717A]">
                CLI Handshake Command (read-only telemetry)
              </div>
              <pre className="font-mono-tabular mt-1.5 rounded border border-white/[0.08] bg-[#09090B] px-3 py-2 text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-[#D4D4D8]">
                {`$ npx shipyards-cli link --berth #${preview.berthNo} --email ${
                  emailStatus.email || 'builder@domain.dev'
                } --mode "${errorRecoveryMode}"`}
              </pre>
            </div>
          </div>

          {/* CLI Tracker & Tier Metrics */}
          <div className="space-y-4 p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#FAFAFA]">
                <ShieldCheck className="h-4 w-4 text-[#FAFAFA]" aria-hidden="true" />
                02 · CLI Workflow Telemetry & Tier Proof
              </div>
              <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                {activeConcurrency} active environments · {commitsPerHour}/hr
              </span>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="claim-ai-tools"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  AI integration toolchain
                </label>
                <select
                  id="claim-ai-tools"
                  value={primaryTools}
                  onChange={(e) => setPrimaryTools(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                >
                  {AI_TOOL_PRESETS.map((tool) => (
                    <option key={tool} value={tool}>
                      {tool}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="claim-error-mode"
                  className="block text-[12px] font-medium text-[#D4D4D8]"
                >
                  Error recovery discipline
                </label>
                <select
                  id="claim-error-mode"
                  value={errorRecoveryMode}
                  onChange={(e) =>
                    setErrorRecoveryMode(
                      e.target.value as
                        | 'Root-cause bisect'
                        | 'Schema-first isolate'
                        | 'Fixture replay'
                    )
                  }
                  className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13.5px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                >
                  {ERROR_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-4">
              <div>
                <label
                  htmlFor="claim-concurrency"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  Active previews
                </label>
                <select
                  id="claim-concurrency"
                  value={activeConcurrency}
                  onChange={(e) =>
                    setActiveConcurrency(Number(e.target.value) as 1 | 2 | 3)
                  }
                  className="font-mono-tabular mt-1.5 h-9 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                >
                  <option value={1}>1 URL</option>
                  <option value={2}>2 URLs</option>
                  <option value={3}>3 URLs</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="claim-commits-hr"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  Commits / hr
                </label>
                <input
                  id="claim-commits-hr"
                  type="number"
                  step="0.1"
                  min={0.5}
                  max={10}
                  value={commitsPerHour}
                  onChange={(e) => setCommitsPerHour(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 h-9 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-sandboxes-count"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  Shipped launches
                </label>
                <input
                  id="claim-sandboxes-count"
                  type="number"
                  min={1}
                  max={30}
                  value={completedSandboxes}
                  onChange={(e) => setCompletedSandboxes(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 h-9 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-ci-rate"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  CI pass %
                </label>
                <input
                  id="claim-ci-rate"
                  type="number"
                  min={75}
                  max={100}
                  value={ciPassRatePct}
                  onChange={(e) => setCiPassRatePct(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 h-9 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="claim-reliability-pct"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  On-time delivery reliability %
                </label>
                <input
                  id="claim-reliability-pct"
                  type="number"
                  min={75}
                  max={100}
                  value={reliabilityPct}
                  onChange={(e) => setReliabilityPct(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 h-9 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-prompts-feat"
                  className="block text-[11.5px] font-medium text-[#A1A1AA]"
                >
                  Avg prompts per feature
                </label>
                <input
                  id="claim-prompts-feat"
                  type="number"
                  min={4}
                  max={60}
                  value={promptsPerDeliverable}
                  onChange={(e) => setPromptsPerDeliverable(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 h-9 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-2.5 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Troubleshooting Recovery Timeline Entry + Publish Action */}
        <div className="space-y-4 p-6">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#FAFAFA]">
            <Wrench className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
            03 · Verified Troubleshooting Recovery Timeline Entry
          </div>

          <div className="grid gap-3.5 lg:grid-cols-3">
            <div>
              <label
                htmlFor="claim-tr-symptom"
                className="block text-[12px] font-medium text-[#D4D4D8]"
              >
                Failure / regression symptom
              </label>
              <input
                id="claim-tr-symptom"
                type="text"
                value={symptom}
                onChange={(e) => setSymptom(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="claim-tr-cause"
                className="block text-[12px] font-medium text-[#D4D4D8]"
              >
                Root cause isolated
              </label>
              <input
                id="claim-tr-cause"
                type="text"
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="claim-tr-resolution"
                className="block text-[12px] font-medium text-[#D4D4D8]"
              >
                Commit fix & regression guard
              </label>
              <input
                id="claim-tr-resolution"
                type="text"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[13px] text-[#FAFAFA] focus:border-white/35 focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-[13px] font-medium text-[#F59E0B]">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-4">
            <div className="font-mono-tabular text-[12px] text-[#A1A1AA]">
              Publishes as{' '}
              <strong className="font-semibold text-[#FAFAFA]">
                {liveProjection.label}
              </strong>{' '}
              · Composite Trust {liveProjection.compositeTrustScore}/100
            </div>

            <MagneticButton
              type="submit"
              data-testid="publish-claimed-berth-btn"
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[#FAFAFA] px-5 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
            >
              Publish Profile to Directory
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </MagneticButton>
          </div>

          {publishedResult && (
            <div
              role="status"
              data-testid="claimed-berth-confirmation"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#10B981]/30 bg-[#10B981]/[0.06] px-4 py-3"
            >
              <div className="flex items-center gap-2 text-[13px] font-medium text-[#34D399]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Published{' '}
                  <strong className="text-[#FAFAFA]">
                    {publishedResult.builder.name}
                  </strong>{' '}
                  (#{publishedResult.builder.berth}) with verified domain stamp{' '}
                  <code className="font-mono-tabular text-[12px]">
                    {publishedResult.telemetry.identityStamp.verifiedEmail}
                  </code>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onInspectBuilder && (
                  <button
                    type="button"
                    onClick={() => onInspectBuilder(publishedResult.builder)}
                    className="inline-flex h-8 items-center rounded-md border border-white/[0.14] bg-[#09090B] px-3 text-[12px] font-medium text-[#FAFAFA] hover:bg-white/[0.06]"
                  >
                    View Published Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('builders')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
                >
                  Open Builders Directory
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </form>
    </section>
  );
}
