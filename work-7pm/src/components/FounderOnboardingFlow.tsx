import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  SANDBOX_TEMPLATES,
  type BuilderTrustTelemetry,
} from '../data/founderOnboardingData';
import { BUILDERS, type BuilderProfile } from '../data/shipyardsData';
import {
  approveDealPhase,
  completeSandboxCiAndDemo,
  computeDeveloperTier,
  createFounderSandboxDeal,
  getBuilderTrustTelemetry,
  parseAndValidateFounderIdea,
  raiseSandboxDisputeHold,
  resolveSandboxDisputeWithGate,
  type DealMilestonePhaseNumber,
  type FounderSandboxDeal,
} from '../utils/founderOnboardingLogic';
import { type FounderBriefInput } from '../utils/shipyardsLogic';
import { MagneticButton } from './MagneticButton';
import { CaliperFrame } from './PrecisionPrimitives';
import { WorkflowTimeline } from './WorkflowTimeline';

interface FounderOnboardingFlowProps {
  builders?: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  onApplyValidatedBrief?: (brief: FounderBriefInput) => void;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onSyncSandboxDealToYard?: (deal: FounderSandboxDeal) => void;
  onPromoteSandboxToYard?: (deal: FounderSandboxDeal) => void;
}

const IDEA_PRESETS = [
  { label: 'Build me a SaaS', idea: 'build me a SaaS' },
  {
    label: 'Rent-roll cap calculator',
    idea: 'Rent-roll cap calculator with PDF tearsheet export',
  },
  {
    label: 'Clinic walk-in queue',
    idea: 'Clinic walk-in queue with WhatsApp and SMS fallback',
  },
  {
    label: 'Bank CSV reconciliation',
    idea: 'Multi-bank CSV ledger reconciliation without duplicates',
  },
];

export function FounderOnboardingFlow({
  builders = BUILDERS,
  customTelemetry,
  onApplyValidatedBrief,
  onInspectBuilder,
  onSyncSandboxDealToYard,
  onPromoteSandboxToYard,
}: FounderOnboardingFlowProps) {
  const [rawIdea, setRawIdea] = useState(
    'build me a SaaS for commercial rent-roll cap calculations'
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [founderEmail, setFounderEmail] = useState('founder@acmerealty.com');
  const [selectedBuilderId, setSelectedBuilderId] = useState<string>(
    builders[0]?.id ?? BUILDERS[0].id
  );
  const [formError, setFormError] = useState<string | null>(null);

  const [activeDeal, setActiveDeal] = useState<FounderSandboxDeal | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: 'emerald' | 'amber';
    text: string;
  } | null>(null);
  const [disputeInput, setDisputeInput] = useState('');
  const [showDisputeForm, setShowDisputeForm] = useState(false);

  const validatedSpec = useMemo(
    () =>
      parseAndValidateFounderIdea(
        rawIdea,
        selectedTemplateId || undefined
      ),
    [rawIdea, selectedTemplateId]
  );

  const effectiveTemplate =
    SANDBOX_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
    validatedSpec.matchedTemplate;

  const candidateBuilders = useMemo(() => {
    const scored = builders.map((builder) => {
      const telemetry = getBuilderTrustTelemetry(builder.id, customTelemetry);
      const tier = computeDeveloperTier(telemetry);
      const matchesDomain =
        builder.domainKey.toLowerCase() ===
        effectiveTemplate.domainKey.toLowerCase();
      return { builder, telemetry, tier, matchesDomain };
    });

    return scored.sort((a, b) => {
      if (a.builder.id === effectiveTemplate.suggestedBuilderId) return -1;
      if (b.builder.id === effectiveTemplate.suggestedBuilderId) return 1;
      if (a.matchesDomain !== b.matchesDomain) return a.matchesDomain ? -1 : 1;
      return b.tier.compositeTrustScore - a.tier.compositeTrustScore;
    });
  }, [builders, customTelemetry, effectiveTemplate]);

  const activeBuilderEntry =
    candidateBuilders.find((c) => c.builder.id === selectedBuilderId) ??
    candidateBuilders[0];

  function handleSyncBriefToForm() {
    onApplyValidatedBrief?.({
      what: validatedSpec.concreteDomain,
      domain: validatedSpec.domainKey === 'Real Estate' ? 'Other' : validatedSpec.domainKey,
      budget: `Scoped milestone ~$${validatedSpec.estimatedBudgetUsd} (${validatedSpec.timelineWeeks}w)`,
      done: `${validatedSpec.failureModes[0]}; ${validatedSpec.failureModes[1]}. Live URL verified.`,
    });
    setActionNotice({
      tone: 'emerald',
      text: 'Structured spec synced to milestone brief builder below.',
    });
  }

  function handleRequestSandbox(e: React.FormEvent) {
    e.preventDefault();
    const res = createFounderSandboxDeal({
      founderEmail,
      spec: validatedSpec,
      builder: activeBuilderEntry.builder,
      template: effectiveTemplate,
    });
    if (res.error || !res.deal) {
      setFormError(res.error ?? 'Could not initialize sandbox request.');
      return;
    }
    setFormError(null);
    setActiveDeal(res.deal);
    onSyncSandboxDealToYard?.(res.deal);
    setActionNotice({
      tone: 'emerald',
      text: `Staging workspace provisioned with ${res.deal.builderName} (#${res.deal.builderBerth}) and synced to The Yard. Phase 1 ready for sign-off.`,
    });
    onApplyValidatedBrief?.({
      what: validatedSpec.concreteDomain,
      domain: validatedSpec.domainKey === 'Real Estate' ? 'Other' : validatedSpec.domainKey,
      budget: `3-phase escrow · $${validatedSpec.estimatedBudgetUsd}`,
      done: validatedSpec.failureModes.join(' · '),
    });
  }

  function handleSimulateBuilderCiAndDemo() {
    if (!activeDeal) return;
    const updated = completeSandboxCiAndDemo(activeDeal);
    setActiveDeal(updated);
    onSyncSandboxDealToYard?.(updated);
    setActionNotice({
      tone: 'emerald',
      text: `CI passed, demo screenshot captured, and ${updated.sandboxUrl} verified 200 OK.`,
    });
  }

  function handleApprovePhase(phase: DealMilestonePhaseNumber) {
    if (!activeDeal) return;
    const res = approveDealPhase(activeDeal, phase);
    if (res.error || !res.deal) {
      setActionNotice({
        tone: 'amber',
        text: res.error ?? 'Phase approval blocked.',
      });
      return;
    }
    setActiveDeal(res.deal);
    onSyncSandboxDealToYard?.(res.deal);
    setActionNotice({
      tone: 'emerald',
      text: `Phase ${phase} approved & released from escrow.`,
    });
  }

  function handleRaiseDispute(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDeal) return;
    const res = raiseSandboxDisputeHold(activeDeal, disputeInput);
    if (res.deal) {
      setActiveDeal(res.deal);
      onSyncSandboxDealToYard?.(res.deal);
      setShowDisputeForm(false);
      setDisputeInput('');
      setActionNotice({
        tone: 'amber',
        text: 'Dispute Hold activated — unreleased milestone funds are protected until verification gates pass.',
      });
    }
  }

  function handleResolveDispute() {
    if (!activeDeal) return;
    const res = resolveSandboxDisputeWithGate(activeDeal);
    if (res.error || !res.deal) {
      setActionNotice({
        tone: 'amber',
        text: res.error ?? 'Verification gates have not passed yet.',
      });
      return;
    }
    setActiveDeal(res.deal);
    onSyncSandboxDealToYard?.(res.deal);
    setActionNotice({
      tone: 'emerald',
      text: 'Automated CI & Live 200 OK gate verified — Dispute Hold cleared.',
    });
  }

  return (
    <section
      aria-label="2-minute founder onboarding and sandbox flow"
      data-testid="founder-onboarding-flow"
      className="mt-8 space-y-6"
    >
      {/* Flow Header Strip */}
      <div className="surface-card relative border border-white/[0.1] bg-[#0B0B0E]">
        <CaliperFrame />
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] bg-[#0D0D10] px-6 py-4">
          <div>
            <div className="font-mono-tabular text-[11.5px] font-medium text-[#A1A1AA]">
              Project Scoper · Staged Environment Provisioning
            </div>
            <h2 className="mt-1 text-[20px] font-bold tracking-[-0.02em] text-[#FAFAFA]">
              Turn a product goal into a scoped, milestone-backed build
            </h2>
          </div>

          <div className="font-mono-tabular flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[#71717A]">
            <span className="font-medium text-[#FAFAFA]">01. Scope Spec</span>
            <span aria-hidden="true">→</span>
            <span className="text-[#D4D4D8]">02. Select Stack &amp; Engineer</span>
            <span aria-hidden="true">→</span>
            <span className="text-[#34D399]">03. Provision Staging &amp; Escrow</span>
          </div>
        </div>

        {/* Step 1 + Step 2 Grid (always visible until sandbox is requested, or toggle back) */}
        {!activeDeal ? (
          <div className="grid divide-y divide-white/[0.08] lg:grid-cols-[1.05fr_0.95fr] lg:divide-x lg:divide-y-0">
            {/* Column A: 2-Minute Project Validator */}
            <div className="space-y-5 p-6">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="validator-idea-input"
                    className="text-[13px] font-semibold text-[#FAFAFA]"
                  >
                    1. Product Scope — Describe what you need
                  </label>
                  <span className="font-mono-tabular text-[11px] text-[#34D399]">
                    Structured domain spec
                  </span>
                </div>

                <textarea
                  id="validator-idea-input"
                  rows={2}
                  value={rawIdea}
                  onChange={(e) => {
                    setRawIdea(e.target.value);
                    setSelectedTemplateId('');
                  }}
                  placeholder="e.g. build me a SaaS for commercial property rent-roll cap calculations"
                  className="mt-2 w-full border border-white/[0.12] bg-[#09090B] px-3.5 py-2.5 text-[14px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/[0.35] focus:outline-none"
                />

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#71717A]">Presets:</span>
                  {IDEA_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setRawIdea(preset.idea);
                        setSelectedTemplateId('');
                      }}
                      className="border border-white/[0.08] bg-white/[0.02] px-2 py-0.5 text-[11px] text-[#D4D4D8] transition-colors hover:border-white/[0.22] hover:bg-white/[0.05] hover:text-[#FAFAFA]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Structured Validator Readout */}
              <div
                data-testid="project-validator-output"
                className="border border-white/[0.08] bg-[#09090B] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                  <div>
                    <div className="text-[11px] font-medium text-[#71717A]">
                      Concrete domain &amp; deliverable
                    </div>
                    <div className="mt-0.5 text-[15px] font-semibold text-[#FAFAFA]">
                      {validatedSpec.concreteDomain}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSyncBriefToForm}
                    className="inline-flex h-7 items-center border border-white/[0.14] px-2.5 text-[11.5px] font-medium text-[#D4D4D8] transition-colors hover:border-white/[0.28] hover:text-[#FAFAFA]"
                  >
                    Sync to brief below
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-3 border-b border-white/[0.06] pb-3">
                  <div>
                    <div className="text-[11px] text-[#71717A]">Scoped budget</div>
                    <div className="font-mono-tabular mt-0.5 text-[17px] font-semibold text-[#FAFAFA]">
                      ${validatedSpec.estimatedBudgetUsd}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#71717A]">Full v1 timeline</div>
                    <div className="font-mono-tabular mt-0.5 text-[17px] font-semibold text-[#FAFAFA]">
                      {validatedSpec.timelineWeeks} weeks
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#71717A]">Staging setup</div>
                    <div className="font-mono-tabular mt-0.5 text-[17px] font-semibold text-[#34D399]">
                      ~{validatedSpec.sandboxEtaMinutes} min
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-[12px]">
                  <div className="font-medium text-[#D4D4D8]">
                    Verified invariants locked into spec:
                  </div>
                  {validatedSpec.failureModes.map((mode) => (
                    <div
                      key={mode}
                      className="flex items-start gap-2 text-[#A1A1AA]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#34D399]"
                        aria-hidden="true"
                      />
                      <span>{mode}</span>
                    </div>
                  ))}
                </div>

                {/* 3-Phase Deal Milestone Preview */}
                <div className="mt-4 border-t border-white/[0.06] pt-3">
                  <div className="mb-2 text-[11.5px] font-medium text-[#A1A1AA]">
                    3-Phase Deal Milestone Escrow (Dispute-Protected)
                  </div>
                  <div className="grid divide-y divide-white/[0.06] border border-white/[0.07] bg-[#0D0D10] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    {validatedSpec.milestoneSplit.map((m) => (
                      <div key={m.phase} className="p-2.5">
                        <div className="font-mono-tabular flex items-center justify-between text-[11px]">
                          <span className="text-[#71717A]">Phase {m.phase}</span>
                          <span className="font-semibold text-[#FAFAFA]">
                            {m.pct}% · ${m.amountUsd}
                          </span>
                        </div>
                        <div className="mt-1 text-[12px] font-medium text-[#FAFAFA]">
                          {m.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Column B: Pick Template, Developer & Request Sandbox */}
            <form onSubmit={handleRequestSandbox} className="space-y-4 p-6">
              <div>
                <label
                  htmlFor="sandbox-template-select"
                  className="block text-[13px] font-semibold text-[#FAFAFA]"
                >
                  2. Select Starter Stack Template
                </label>
                <select
                  id="sandbox-template-select"
                  value={effectiveTemplate.id}
                  onChange={(e) => {
                    const nextTpl = SANDBOX_TEMPLATES.find(
                      (t) => t.id === e.target.value
                    );
                    setSelectedTemplateId(e.target.value);
                    if (nextTpl) {
                      setSelectedBuilderId(nextTpl.suggestedBuilderId);
                    }
                  }}
                  className="mt-2 h-10 w-full border border-white/[0.12] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] transition-colors focus:border-white/[0.35] focus:outline-none"
                >
                  {SANDBOX_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} — {tpl.domainKey} (${tpl.estimatedBudgetUsd} · {tpl.sandboxEtaMinutes}m setup)
                    </option>
                  ))}
                </select>
                <p className="font-mono-tabular mt-1.5 text-[11.5px] text-[#71717A]">
                  Stack: {effectiveTemplate.stackLabel} · Preview target: {effectiveTemplate.starterPreviewSlug}
                </p>
              </div>

              {/* Select Verified Tier Developer */}
              <div>
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-[#FAFAFA]">
                    Assign Verified Engineer
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectBuilder(activeBuilderEntry.builder)}
                    className="text-[11.5px] font-medium text-[#D4D4D8] hover:text-[#FAFAFA] hover:underline"
                  >
                    Inspect Trust &amp; CI Metrics →
                  </button>
                </div>

                <div className="mt-2 divide-y divide-white/[0.06] border border-white/[0.08]">
                  {candidateBuilders.slice(0, 3).map(({ builder, telemetry, tier }) => {
                    const isSelected = builder.id === activeBuilderEntry.builder.id;
                    return (
                      <button
                        key={builder.id}
                        type="button"
                        onClick={() => setSelectedBuilderId(builder.id)}
                        className={`flex w-full items-start justify-between gap-3 p-3 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#141418]'
                            : 'bg-[#09090B] hover:bg-[#101014]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className={`text-[13.5px] font-semibold ${
                                isSelected ? 'text-[#FAFAFA]' : 'text-[#D4D4D8]'
                              }`}
                            >
                              {builder.name}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[#71717A]">
                              · {tier.shortTag}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[#34D399]">
                              · {telemetry.reliabilityPct}% on-time
                            </span>
                          </div>
                          <div className="font-mono-tabular mt-1 text-[11px] text-[#8B8B94]">
                            {telemetry.rawMetrics.completedSandboxes} launches ·{' '}
                            {telemetry.rawMetrics.ciPassRatePct}% CI ·{' '}
                            {telemetry.customerSatisfaction.rating.toFixed(1)}★ ({telemetry.customerSatisfaction.reviewCount}) ·{' '}
                            {telemetry.cliTracker.activeConcurrency}/{telemetry.cliTracker.maxSafeConcurrency} live URLs
                          </div>
                        </div>

                        <div className="font-mono-tabular shrink-0 text-right">
                          <div className="text-[13.5px] font-semibold text-[#FAFAFA]">
                            ${builder.rate}/hr
                          </div>
                          <div className="text-[10.5px] text-[#71717A]">
                            {isSelected ? 'Selected' : `Profile #${builder.berth}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="founder-sandbox-email"
                  className="block text-[12.5px] font-medium text-[#D4D4D8]"
                >
                  Founder sign-up email (for sandbox URL &amp; escrow receipt)
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2.5">
                  <input
                    id="founder-sandbox-email"
                    type="email"
                    value={founderEmail}
                    onChange={(e) => {
                      setFounderEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="you@company.com"
                    className="h-10 min-w-[200px] flex-1 border border-white/[0.12] bg-[#09090B] px-3 text-[13.5px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/[0.35] focus:outline-none"
                  />
                  <MagneticButton
                    type="submit"
                    className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                  >
                    Provision Staging Workspace
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </MagneticButton>
                </div>
                {formError && (
                  <p role="alert" className="mt-1.5 text-[12px] text-[#F59E0B]">
                    {formError}
                  </p>
                )}
              </div>
            </form>
          </div>
        ) : (
          /* Step 3: Live Sandbox Timeline + 3-Phase Deal Escrow + Dispute Resolution */
          <div data-testid="active-sandbox-deal" className="space-y-6 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div>
                <div className="font-mono-tabular flex flex-wrap items-center gap-2 text-[11.5px]">
                  <span className="text-[#A1A1AA]">
                    Founder: <strong className="text-[#FAFAFA]">{activeDeal.founderEmail}</strong>
                  </span>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span className="text-[#D4D4D8]">
                    Developer: {activeDeal.builderName} (#{activeDeal.builderBerth})
                  </span>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span
                    className={
                      activeDeal.sandboxHealth === 'Live 200 OK'
                        ? 'font-medium text-[#34D399]'
                        : 'font-medium text-[#F59E0B]'
                    }
                  >
                    {activeDeal.sandboxHealth}
                  </span>
                </div>
                <h3 className="mt-1 text-[18px] font-semibold text-[#FAFAFA]">
                  {activeDeal.spec.concreteDomain}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeDeal.sandboxHealth !== 'Live 200 OK' && (
                  <button
                    type="button"
                    onClick={handleSimulateBuilderCiAndDemo}
                    className="inline-flex h-9 items-center gap-1.5 bg-[#FAFAFA] px-3.5 text-[12.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Run CI &amp; Verify Preview
                  </button>
                )}
                {onPromoteSandboxToYard && (
                  <button
                    type="button"
                    onClick={() => onPromoteSandboxToYard(activeDeal)}
                    className="inline-flex h-9 items-center gap-1.5 border border-[#10B981]/40 bg-[#10B981]/10 px-3.5 text-[12.5px] font-semibold text-[#34D399] transition-colors hover:bg-[#10B981]/20"
                  >
                    Open in The Yard
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveDeal(null);
                    setActionNotice(null);
                    setShowDisputeForm(false);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 border border-white/[0.12] px-3 text-[12.5px] font-medium text-[#A1A1AA] transition-colors hover:border-white/[0.22] hover:text-[#FAFAFA]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Scope Another Project
                </button>
              </div>
            </div>

            {actionNotice && (
              <p
                role="status"
                className={`text-[12.5px] font-medium ${
                  actionNotice.tone === 'amber'
                    ? 'text-[#F59E0B]'
                    : 'text-[#34D399]'
                }`}
              >
                {actionNotice.text}
              </p>
            )}

            <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
              {/* Left: Live Sandbox Timeline Visualization & Build Screenshot Proof */}
              <div className="space-y-4">
                <WorkflowTimeline
                  workflows={[activeDeal.workflow]}
                  compact
                />

                {/* Sandbox Demo Screenshot & Live URL Card */}
                <div className="border border-white/[0.08] bg-[#09090B] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA]">
                      <Camera className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
                      Sandbox Build Verification & Live URL
                    </div>
                    <span
                      className={`font-mono-tabular text-[11.5px] font-medium ${
                        activeDeal.screenshotCaptured
                          ? 'text-[#34D399]'
                          : 'text-[#F59E0B]'
                      }`}
                    >
                      {activeDeal.screenshotCaptured
                        ? 'Screenshot & 200 OK verified'
                        : 'Awaiting CI & screenshot'}
                    </span>
                  </div>

                  <div className="mt-3 border border-white/[0.06] bg-[#111114] p-3.5">
                    <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <span className="inline-flex items-center gap-1.5 text-[#D4D4D8]">
                        <ExternalLink className="h-3 w-3 text-[#34D399]" aria-hidden="true" />
                        {activeDeal.sandboxUrl}
                      </span>
                      <span className="text-[#71717A]">
                        {activeDeal.templateName}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-px border border-white/[0.06] bg-white/[0.06] text-[11px] text-[#A1A1AA]">
                      <div className="bg-[#09090B] p-2.5">
                        <div className="text-[#71717A]">CLI Concurrency</div>
                        <div className="font-mono-tabular mt-0.5 text-[#FAFAFA]">
                          {activeBuilderEntry.telemetry.cliTracker.activeConcurrency} live sandboxes
                        </div>
                      </div>
                      <div className="bg-[#09090B] p-2.5">
                        <div className="text-[#71717A]">Code Velocity</div>
                        <div className="font-mono-tabular mt-0.5 text-[#FAFAFA]">
                          {activeBuilderEntry.telemetry.cliTracker.commitsPerHour} commits/hr
                        </div>
                      </div>
                      <div className="bg-[#09090B] p-2.5">
                        <div className="text-[#71717A]">Recovery Mode</div>
                        <div className="font-mono-tabular mt-0.5 text-[#FAFAFA]">
                          {activeBuilderEntry.telemetry.cliTracker.errorHandling.primaryMode}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: 3-Phase Deal Milestone Escrow & Dispute Resolution */}
              <div className="space-y-4">
                <div className="border border-white/[0.08] bg-[#09090B] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                    <div>
                      <h4 className="text-[14.5px] font-semibold text-[#FAFAFA]">
                        3-Phase Escrow Milestones
                      </h4>
                      <p className="font-mono-tabular text-[11.5px] text-[#71717A]">
                        Total scoped: ${activeDeal.spec.estimatedBudgetUsd} · {activeDeal.spec.timelineWeeks} weeks
                      </p>
                    </div>
                    <span
                      data-testid="escrow-status-label"
                      className={`font-mono-tabular text-[11.5px] font-medium ${
                        activeDeal.escrowState === 'Dispute Hold · Funds Protected'
                          ? 'text-[#F59E0B]'
                          : 'text-[#34D399]'
                      }`}
                    >
                      {activeDeal.escrowState}
                    </span>
                  </div>

                  <div className="mt-3.5 divide-y divide-white/[0.06] border border-white/[0.08]">
                    {activeDeal.milestones.map((m) => {
                      const isReleased = m.state === 'Released';
                      const isFrozen = m.state === 'Frozen · Dispute Hold';
                      return (
                        <div
                          key={m.phase}
                          data-testid={`deal-milestone-${m.phase}`}
                          className={`p-3.5 ${
                            isReleased
                              ? 'bg-[#10B981]/[0.04]'
                              : isFrozen
                              ? 'bg-[#F59E0B]/[0.04]'
                              : 'bg-[#111114]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-mono-tabular flex items-center gap-2 text-[11px]">
                                <span className="text-[#71717A]">
                                  Phase {m.phase} ({m.pct}%)
                                </span>
                                <span
                                  className={
                                    isReleased
                                      ? 'font-medium text-[#34D399]'
                                      : isFrozen
                                      ? 'font-medium text-[#F59E0B]'
                                      : 'text-[#D4D4D8]'
                                  }
                                >
                                  {m.state}
                                </span>
                              </div>
                              <div className="mt-1 text-[13.5px] font-semibold text-[#FAFAFA]">
                                {m.title} — ${m.amountUsd}
                              </div>
                              <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
                                {m.deliverableProof}
                              </p>
                            </div>

                            {!isReleased && (
                              <button
                                type="button"
                                onClick={() => handleApprovePhase(m.phase)}
                                className="inline-flex h-8 shrink-0 items-center border border-white/[0.14] bg-white/[0.05] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.28] hover:bg-white/[0.1]"
                              >
                                Approve & release
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Dispute Resolution & Verification Hold Box */}
                <div className="border border-white/[0.08] bg-[#09090B] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {activeDeal.escrowState === 'Dispute Hold · Funds Protected' ? (
                        <ShieldAlert
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Lock
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#A1A1AA]"
                          aria-hidden="true"
                        />
                      )}
                      <div>
                        <h4 className="text-[13.5px] font-semibold text-[#FAFAFA]">
                          Dispute Resolution & Gate Protection
                        </h4>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-[#A1A1AA]">
                          {activeDeal.escrowState === 'Dispute Hold · Funds Protected'
                            ? `Active Hold: "${activeDeal.disputeReason}". Funds stay frozen until CI & Live 200 OK gates pass.`
                            : 'If delivery misses spec or CI fails, raise a hold to freeze all unreleased escrow immediately.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    {activeDeal.escrowState !== 'Dispute Hold · Funds Protected' ? (
                      <button
                        type="button"
                        onClick={() => setShowDisputeForm((p) => !p)}
                        className="inline-flex h-8 items-center gap-1.5 border border-[#F59E0B]/35 bg-[#F59E0B]/[0.08] px-3 text-[12px] font-medium text-[#F59E0B] transition-colors hover:bg-[#F59E0B]/15"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Raise Dispute Hold
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResolveDispute}
                        className="inline-flex h-8 items-center gap-1.5 bg-[#FAFAFA] px-3 text-[12px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Verify Gate & Clear Hold
                      </button>
                    )}
                  </div>

                  {showDisputeForm && (
                    <form onSubmit={handleRaiseDispute} className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
                      <label htmlFor="dispute-reason-input" className="sr-only">
                        Dispute verification reason
                      </label>
                      <input
                        id="dispute-reason-input"
                        type="text"
                        value={disputeInput}
                        onChange={(e) => setDisputeInput(e.target.value)}
                        placeholder="e.g. Export CSV dropped lease escalation cap column"
                        className="h-9 w-full border border-white/[0.1] bg-[#111114] px-3 text-[12.5px] text-[#FAFAFA] placeholder-[#71717A] focus:border-white/[0.35] focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowDisputeForm(false)}
                          className="h-8 border border-white/[0.1] px-2.5 text-[11.5px] text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="h-8 bg-[#F59E0B] px-3 text-[11.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#FBBF24]"
                        >
                          Freeze Escrow Funds
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Deal Audit Trail */}
                <div className="border border-white/[0.08] bg-[#09090B] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                  <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[#A1A1AA]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Verification & Escrow Ledger
                  </div>
                  <div className="divide-y divide-white/[0.04] text-[11.5px]">
                    {activeDeal.auditTrail.slice(0, 4).map((ev) => (
                      <div key={ev.id} className="flex items-start justify-between gap-2 py-1.5 text-[#D4D4D8]">
                        <span>{ev.summary}</span>
                        <span className="font-mono-tabular shrink-0 text-[#71717A]">
                          <Clock className="mr-1 inline h-2.5 w-2.5" aria-hidden="true" />
                          {ev.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {actionNotice && !activeDeal && (
        <p role="status" className="text-[12.5px] font-medium text-[#34D399]">
          {actionNotice.text}
        </p>
      )}
    </section>
  );
}
