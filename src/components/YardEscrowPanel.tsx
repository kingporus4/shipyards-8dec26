import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { YardEscrowState } from '../data/yardPipelineData';
import {
  AnimatedCounter,
  CaliperFrame,
  PRECISION_EASE,
  SpotlightSurface,
} from './PrecisionPrimitives';

interface YardEscrowPanelProps {
  escrow: YardEscrowState;
  onReleasePhase: (phase: 1 | 2 | 3) => void;
  onRaiseDispute: (reason: string) => void;
  onClearDispute: () => void;
}

export function YardEscrowPanel({
  escrow,
  onReleasePhase,
  onRaiseDispute,
  onClearDispute,
}: YardEscrowPanelProps) {
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [showStagingTelemetry, setShowStagingTelemetry] = useState(false);

  const isDisputed = escrow.escrowStatus === 'Dispute Hold · Funds Protected';
  const isAllReleased = escrow.escrowStatus === 'All 3 Phases Released';
  const releasedTotal = escrow.phases
    .filter((p) => p.state === 'Released')
    .reduce((sum, p) => sum + p.amountUsd, 0);

  function handleDisputeSubmit(e: React.FormEvent) {
    e.preventDefault();
    onRaiseDispute(disputeReason);
    setDisputeReason('');
    setShowDisputeForm(false);
  }

  return (
    <section
      aria-label="3-phase deal escrow and sandbox gate"
      data-testid="yard-escrow-panel"
      className="relative border border-white/[0.08] bg-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
    >
      <CaliperFrame tone={isAllReleased ? 'emerald' : 'neutral'} />
      {/* Top Escrow Header Rail */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0D0D10] px-5 py-3.5">
        <div className="min-w-0">
          <div className="font-mono-tabular flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px]">
            <span className="text-[#A1A1AA]">
              3-Phase Escrow ·{' '}
              <AnimatedCounter value={escrow.totalBudgetUsd} prefix="$" /> scoped ({escrow.timelineWeeks}w)
            </span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <button
              type="button"
              aria-expanded={showStagingTelemetry}
              onClick={() => setShowStagingTelemetry((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[#D4D4D8] transition-colors hover:text-[#FAFAFA]"
            >
              <ExternalLink
                className={`h-3 w-3 ${
                  escrow.sandboxHealth === 'Live 200 OK'
                    ? 'text-[#34D399]'
                    : 'text-[#F59E0B]'
                }`}
                aria-hidden="true"
              />
              <span className="underline decoration-white/20 underline-offset-2">
                {escrow.sandboxUrl}
              </span>
              <ChevronDown
                className={`h-3 w-3 text-[#71717A] transition-transform ${
                  showStagingTelemetry ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            <span
              className={`font-medium ${
                escrow.sandboxHealth === 'Live 200 OK'
                  ? 'text-[#34D399]'
                  : 'text-[#F59E0B]'
              }`}
            >
              {escrow.sandboxHealth === 'Demo Screenshot Ready'
                ? 'Build Snapshot Ready'
                : escrow.sandboxHealth}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2 text-[13px] font-medium text-[#FAFAFA]">
            <span>Founder Custody: {escrow.founderEmail}</span>
            <span className="font-mono-tabular text-[11.5px] font-normal text-[#71717A]">
              <AnimatedCounter value={releasedTotal} prefix="$" /> / ${escrow.totalBudgetUsd.toLocaleString()} released
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            data-testid="yard-escrow-status"
            className={`font-mono-tabular text-[12px] font-medium ${
              isDisputed
                ? 'text-[#F59E0B]'
                : isAllReleased
                ? 'text-[#34D399]'
                : 'text-[#E4E4E7]'
            }`}
          >
            {escrow.escrowStatus}
          </span>

          {!isDisputed && !isAllReleased && (
            <button
              type="button"
              onClick={() => setShowDisputeForm((prev) => !prev)}
              className="inline-flex h-7 items-center gap-1.5 border border-[#F59E0B]/35 bg-[#F59E0B]/[0.08] px-2.5 text-[11.5px] font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15"
            >
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Raise Dispute Hold
            </button>
          )}

          {isDisputed && (
            <button
              type="button"
              onClick={onClearDispute}
              className="inline-flex h-7 items-center gap-1.5 bg-[#FAFAFA] px-2.5 text-[11.5px] font-semibold text-[#09090B] hover:bg-[#E4E4E7]"
            >
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verify Gate & Clear Hold
            </button>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {showStagingTelemetry && (
          <motion.div
            key="staging-telemetry-drawer"
            data-testid="yard-staging-telemetry"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: PRECISION_EASE }}
            className="grid gap-3 border-b border-white/[0.08] bg-[#111114] px-5 py-3.5 text-[11.5px] sm:grid-cols-3"
          >
            <div>
              <div className="text-[#71717A]">Staging Environment Probe</div>
              <div className="font-mono-tabular mt-0.5 flex items-center gap-1.5 font-medium text-[#34D399]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {escrow.sandboxHealth} · TLS &amp; API routes verified
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">Visual Build Capture</div>
              <div className="font-mono-tabular mt-0.5 flex items-center gap-1.5 font-medium text-[#FAFAFA]">
                <Camera className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                Snapshot verified across 3 milestones
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">Custody Settlement</div>
              <div className="font-mono-tabular mt-0.5 font-medium text-[#D4D4D8]">
                {escrow.phases.filter((p) => p.state === 'Released').length}/3 milestones released (${releasedTotal} USD)
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dispute Alert Banner & Input */}
      <AnimatePresence initial={false}>
        {(isDisputed || showDisputeForm) && (
          <motion.div
            key="escrow-dispute-drawer"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: PRECISION_EASE }}
            className="border-b border-white/[0.08] bg-[#111114] px-5 py-3"
          >
            {isDisputed && (
              <div className="flex items-start gap-2 text-[12px] text-[#F59E0B]">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Active Dispute Hold: &ldquo;{escrow.disputeReason}&rdquo; — All unreleased payouts remain frozen until CI checks pass and live URL probes 200 OK.
                </span>
              </div>
            )}

            {showDisputeForm && !isDisputed && (
              <form onSubmit={handleDisputeSubmit} className="flex flex-wrap items-center gap-2">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                <label htmlFor="yard-dispute-reason" className="sr-only">
                  Dispute reason
                </label>
                <input
                  id="yard-dispute-reason"
                  type="text"
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Describe spec mismatch or failing gate to freeze remaining escrow…"
                  className="h-8 min-w-[220px] flex-1 border border-white/[0.12] bg-[#09090B] px-2.5 text-[12.5px] text-[#FAFAFA] placeholder-[#71717A] focus:border-white/[0.3] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowDisputeForm(false)}
                  className="h-8 border border-white/[0.1] px-2.5 text-[11.5px] text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 bg-[#F59E0B] px-3 text-[11.5px] font-semibold text-[#09090B] hover:bg-[#FBBF24]"
                >
                  Freeze Escrow
                </button>
              </form>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3-Phase Hairline Matrix */}
      <div className="grid gap-px bg-white/[0.06] sm:grid-cols-3">
        {escrow.phases.map((p) => {
          const released = p.state === 'Released';
          const frozen = p.state === 'Frozen · Dispute Hold';
          const ready = p.state === 'Ready for Sign-off';

          return (
            <SpotlightSurface
              key={p.phase}
              className="h-full bg-[#09090B]"
              intensity={0.045}
            >
              <div
                data-testid={`yard-escrow-phase-${p.phase}`}
                className="flex h-full flex-col justify-between gap-3 px-5 py-4"
              >
                <div>
                  <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="whitespace-nowrap text-[#71717A]">
                      Phase 0{p.phase} · {p.pct}% (${p.amountUsd.toLocaleString()})
                    </span>
                    <span
                      className={`whitespace-nowrap ${
                        released
                          ? 'font-medium text-[#34D399]'
                          : frozen
                          ? 'font-medium text-[#F59E0B]'
                          : ready
                          ? 'font-medium text-[#FAFAFA]'
                          : 'text-[#71717A]'
                      }`}
                    >
                      {p.state}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[13.5px] font-semibold text-[#FAFAFA]">
                    {p.title}
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#A1A1AA]">
                    {p.deliverableProof}
                  </p>
                </div>

                <div className="pt-1">
                  {released ? (
                    <span className="font-mono-tabular inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#34D399]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Milestone settled
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onReleasePhase(p.phase)}
                      className="inline-flex h-7 items-center border border-white/[0.14] bg-white/[0.04] px-2.5 text-[11.5px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.28] hover:bg-white/[0.08]"
                    >
                      Approve &amp; release ${p.amountUsd}
                    </button>
                  )}
                </div>
              </div>
            </SpotlightSurface>
          );
        })}
      </div>
    </section>
  );
}
