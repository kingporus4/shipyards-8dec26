import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  BUILDERS,
  COMPARISON_ROWS,
  type BuilderProfile,
} from '../data/shipyardsData';
import {
  formatFounderBrief,
  matchBuildersForDomain,
  validateFounderBrief,
  type FounderBriefInput,
} from '../utils/shipyardsLogic';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import type { FounderSandboxDeal } from '../utils/founderOnboardingLogic';
import { BuilderCard } from './BuilderCard';
import { FounderOnboardingFlow } from './FounderOnboardingFlow';
import { MagneticButton } from './MagneticButton';

interface ForFoundersPageProps {
  initialBrief?: FounderBriefInput | null;
  builders?: BuilderProfile[];
  customTelemetry?: Record<string, BuilderTrustTelemetry>;
  onInspectBuilder: (builder: BuilderProfile) => void;
  onSyncSandboxDealToYard?: (deal: FounderSandboxDeal) => void;
  onPromoteSandboxToYard?: (deal: FounderSandboxDeal) => void;
}

const DEFAULT_BRIEF: FounderBriefInput = {
  what: 'Booking and patient intake system for dental clinics',
  domain: 'Healthcare',
  budget: 'Hourly — around $25–40 / hr',
  done: 'Patients can book, receive reminders, and reception sees a single daily schedule. Live and verified in production.',
};

const DOMAIN_OPTIONS = [
  'Healthcare',
  'Fintech',
  'Commerce',
  'Education',
  'Logistics',
  'Other',
];

const BUDGET_OPTIONS = [
  'Hourly — around $25–40 / hr',
  'Fixed price for first launch',
  'Weekly retainer',
  'Not sure yet',
];

export function ForFoundersPage({
  initialBrief,
  builders = BUILDERS,
  customTelemetry,
  onInspectBuilder,
  onSyncSandboxDealToYard,
  onPromoteSandboxToYard,
}: ForFoundersPageProps) {
  const [brief, setBrief] = useState<FounderBriefInput>(
    initialBrief ?? DEFAULT_BRIEF
  );
  const [errors, setErrors] = useState<{ what?: string; done?: string }>({});
  const [statusMessage, setStatusMessage] = useState<string>('');

  useEffect(() => {
    if (initialBrief) {
      setBrief(initialBrief);
      setErrors({});
      setStatusMessage('Brief pre-filled from selected engineering profile.');
    }
  }, [initialBrief]);

  const formattedBrief = formatFounderBrief(brief);
  const matchedBuilders = matchBuildersForDomain(builders, brief.domain);

  function updateField<K extends keyof FounderBriefInput>(
    field: K,
    value: FounderBriefInput[K]
  ) {
    setBrief((prev) => ({ ...prev, [field]: value }));
    if (field === 'what' || field === 'done') {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (statusMessage) {
      setStatusMessage('');
    }
  }

  async function handleCopy() {
    const check = validateFounderBrief(brief);
    if (!check.valid) {
      setErrors(check.errors);
      setStatusMessage('');
      return;
    }
    setErrors({});
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formattedBrief);
      }
      setStatusMessage('Brief copied to clipboard.');
    } catch {
      setStatusMessage('Brief formatted above and ready to copy.');
    }
  }

  function handleDownload() {
    const check = validateFounderBrief(brief);
    if (!check.valid) {
      setErrors(check.errors);
      setStatusMessage('');
      return;
    }
    setErrors({});
    const blob = new Blob([formattedBrief], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'shipyards-brief.txt';
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Downloaded shipyards-brief.txt.');
  }

  return (
    <div className="mx-auto max-w-[1360px] px-5 py-7 sm:px-8 lg:py-9">
      <div className="border-b border-white/[0.08] pb-6">
        <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
          For Founders — Project Scoping &amp; Economics
        </p>
        <h1
          className="mt-2.5 text-[28px] leading-[1.1] font-bold tracking-[-0.025em] text-[#FAFAFA] sm:text-[36px]"
          style={{ textWrap: 'balance' }}
        >
          Ship production software{' '}
          <span className="text-[#A1A1AA]">without six-month hiring cycles.</span>
        </h1>
        <p className="mt-2.5 max-w-[48em] text-[14.5px] leading-relaxed text-[#A1A1AA]">
          Translate any product goal into a concrete domain spec, provision a live
          staging preview from a Tier-verified engineer, and govern delivery
          through 3-phase escrow.
        </p>
      </div>

      {/* 2-Minute Project Validator + 5-Minute Live Sandbox Onboarding Flow */}
      <FounderOnboardingFlow
        builders={builders}
        customTelemetry={customTelemetry}
        onApplyValidatedBrief={(validated) => {
          setBrief(validated);
          setErrors({});
          setStatusMessage('Validated sandbox spec synced to milestone brief below.');
        }}
        onInspectBuilder={onInspectBuilder}
        onSyncSandboxDealToYard={onSyncSandboxDealToYard}
        onPromoteSandboxToYard={onPromoteSandboxToYard}
      />

      {/* Comparison Table */}
      <div className="mt-12">
        <h2 className="mb-3.5 text-[13px] font-medium text-[#A1A1AA]">
          Side-by-side comparison
        </h2>
        <div className="overflow-x-auto border border-white/[0.08] bg-[#0D0D10]">
          <table className="w-full min-w-[560px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#0D0D10]">
                <th className="px-5 py-3.5 text-[12px] font-medium text-[#71717A]">
                  Dimension
                </th>
                <th className="px-5 py-3.5 text-[12px] font-medium text-[#71717A]">
                  Traditional Hire
                </th>
                <th className="bg-white/[0.03] px-5 py-3.5 text-[12px] font-medium text-[#FAFAFA]">
                  ShipYards Builder
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.aspect} className="hover:bg-white/[0.015]">
                  <td className="px-5 py-4 font-medium whitespace-nowrap text-[#FAFAFA]">
                    {row.aspect}
                  </td>
                  <td className="px-5 py-4 leading-relaxed text-[#A1A1AA]">
                    {row.traditional}
                  </td>
                  <td className="bg-white/[0.03] px-5 py-4 leading-relaxed text-[#E4E4E7]">
                    {row.highlight ? (
                      <strong className="font-medium text-white">
                        {row.shipyards}
                      </strong>
                    ) : (
                      row.shipyards
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Brief Builder */}
      <div className="mt-12">
        <h2 className="mb-3.5 text-[13px] font-medium text-[#A1A1AA]">
          Scope brief builder — updates live as you type
        </h2>

        <div className="grid items-stretch gap-6 lg:grid-cols-2">
          <form
            onSubmit={(e) => e.preventDefault()}
            className="space-y-4 border border-white/[0.08] bg-[#0D0D10] p-6"
          >
            <div>
              <label
                htmlFor="brief-what"
                className="block text-[13px] font-medium text-[#D4D4D8]"
              >
                What are you building?
              </label>
              <input
                id="brief-what"
                type="text"
                value={brief.what}
                onChange={(e) => updateField('what', e.target.value)}
                className="mt-2 h-11 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3.5 text-[14.5px] text-[#FAFAFA] focus:border-white/[0.35] focus:outline-none"
              />
              {errors.what && (
                <p role="alert" className="mt-1.5 text-[13px] text-[#F59E0B]">
                  {errors.what}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="brief-domain"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  Your domain
                </label>
                <select
                  id="brief-domain"
                  value={brief.domain}
                  onChange={(e) => updateField('domain', e.target.value)}
                  className="mt-2 h-11 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[14.5px] text-[#FAFAFA] focus:border-white/[0.35] focus:outline-none"
                >
                  {DOMAIN_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="brief-budget"
                  className="block text-[13px] font-medium text-[#D4D4D8]"
                >
                  Budget shape
                </label>
                <select
                  id="brief-budget"
                  value={brief.budget}
                  onChange={(e) => updateField('budget', e.target.value)}
                  className="mt-2 h-11 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3 text-[14.5px] text-[#FAFAFA] focus:border-white/[0.35] focus:outline-none"
                >
                  {BUDGET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="brief-done"
                className="block text-[13px] font-medium text-[#D4D4D8]"
              >
                What does ‘done’ look like?
              </label>
              <textarea
                id="brief-done"
                rows={4}
                value={brief.done}
                onChange={(e) => updateField('done', e.target.value)}
                className="mt-2 w-full rounded-md border border-white/[0.1] bg-[#09090B] px-3.5 py-3 text-[14.5px] leading-relaxed text-[#FAFAFA] focus:border-white/[0.35] focus:outline-none"
              />
              {errors.done && (
                <p role="alert" className="mt-1.5 text-[13px] text-[#F59E0B]">
                  {errors.done}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-white/[0.12] bg-white/[0.03] px-4 text-[13.5px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.22] hover:bg-white/[0.07]"
              >
                <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                Copy Brief
              </button>
              <MagneticButton
                type="button"
                onClick={handleDownload}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download .txt
              </MagneticButton>
            </div>

            {statusMessage && (
              <p
                role="status"
                className="flex items-center gap-1.5 text-[13px] font-medium text-[#34D399]"
              >
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                {statusMessage}
              </p>
            )}
          </form>

          <div className="flex flex-col">
            <div className="mb-2.5 flex justify-between text-[12px]">
              <span className="font-medium text-[#71717A]">
                Live brief preview
              </span>
              <span className="font-medium text-[#34D399]">Ready to send</span>
            </div>
            <pre
              data-testid="brief-output"
              className="font-mono-tabular min-h-[260px] flex-1 border border-white/[0.08] bg-[#0D0D10] p-5 text-[13px] leading-[1.8] whitespace-pre-wrap text-[#D4D4D8]"
            >
              {formattedBrief}
            </pre>
          </div>
        </div>
      </div>

      {/* Matching Builders */}
      <div className="mt-14 border-t border-white/[0.08] pt-10">
        <div className="mb-6">
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
            Recommended engineers for {brief.domain}
          </h2>
          <p className="mt-1 text-[14px] text-[#A1A1AA]">
            Verified engineers whose production launches match your selected domain.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {matchedBuilders.map((builder) => (
            <BuilderCard
              key={builder.id}
              builder={builder}
              customTelemetry={customTelemetry}
              onInspect={onInspectBuilder}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
