import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, GitBranch, Loader2, RotateCcw } from 'lucide-react';
import {
  BUILDER_STEPS,
  FOUNDER_STEPS,
  type BuilderProfile,
  type ViewId,
} from '../data/shipyardsData';
import type { BuilderTrustTelemetry } from '../data/founderOnboardingData';
import {
  buildSimulatedBerth,
  type SimulatedBerthPreview,
} from '../utils/shipyardsLogic';
import {
  computeStepFlowGeometry,
  type StepFlowGeometry,
} from '../utils/pageRouteGeometry';
import { CliBerthClaimPanel } from './CliBerthClaimPanel';
import { MagneticButton } from './MagneticButton';

interface HowItWorksPageProps {
  onNavigate: (view: ViewId) => void;
  onClaimBerth?: (
    builder: BuilderProfile,
    telemetry: BuilderTrustTelemetry
  ) => void;
  onInspectBuilder?: (builder: BuilderProfile) => void;
}

export function HowItWorksPage({
  onNavigate,
  onClaimBerth,
  onInspectBuilder,
}: HowItWorksPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const flowAreaRef = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);
  const leftPanelRef = useRef<HTMLDivElement | null>(null);
  const rightPanelRef = useRef<HTMLDivElement | null>(null);
  const [stepFlow, setStepFlow] = useState<StepFlowGeometry | null>(null);
  const [flowAreaSize, setFlowAreaSize] = useState({ width: 0, height: 0 });

  const [role, setRole] = useState<'builder' | 'founder'>('builder');
  const [handleInput, setHandleInput] = useState('aaravm');
  const [scanState, setScanState] = useState<'idle' | 'scanning' | 'done'>(
    'idle'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<SimulatedBerthPreview | null>(null);

  const steps = role === 'builder' ? BUILDER_STEPS : FOUNDER_STEPS;

  const measureFlow = useCallback(() => {
    const area = flowAreaRef.current;
    if (!area) return;
    const areaRect = area.getBoundingClientRect();
    if (areaRect.width < 768) {
      setStepFlow(null);
      return;
    }

    const cards = stepRefs.current
      .slice(0, 3)
      .map((el) => el?.getBoundingClientRect())
      .filter((r): r is DOMRect => Boolean(r))
      .map((r) => ({
        left: r.left - areaRect.left,
        top: r.top - areaRect.top,
        right: r.right - areaRect.left,
        bottom: r.bottom - areaRect.top,
      }));

    const leftRect = leftPanelRef.current?.getBoundingClientRect();
    const rightRect = rightPanelRef.current?.getBoundingClientRect();
    if (cards.length < 3 || !leftRect || !rightRect) return;

    const computed = computeStepFlowGeometry({
      cards,
      leftPanelTop: {
        x: leftRect.left - areaRect.left + leftRect.width * 0.5,
        y: leftRect.top - areaRect.top,
      },
      rightPanelTop: {
        x: rightRect.left - areaRect.left + rightRect.width * 0.5,
        y: rightRect.top - areaRect.top,
      },
    });

    setFlowAreaSize({
      width: Math.round(areaRect.width),
      height: Math.round(areaRect.height),
    });
    setStepFlow(computed);
  }, []);

  useEffect(() => {
    const area = flowAreaRef.current;
    if (!area) return;
    const raf = requestAnimationFrame(measureFlow);
    const timer = window.setTimeout(measureFlow, 260);
    const obs = new ResizeObserver(measureFlow);
    obs.observe(area);
    window.addEventListener('resize', measureFlow);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      obs.disconnect();
      window.removeEventListener('resize', measureFlow);
    };
  }, [measureFlow, role]);

  useEffect(() => {
    if (scanState !== 'scanning') return;
    const timer = window.setTimeout(() => {
      const nextPreview = buildSimulatedBerth(handleInput);
      if (nextPreview) {
        setPreview(nextPreview);
        setScanState('done');
      } else {
        setScanState('idle');
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [scanState, handleInput]);

  function handleConnectSubmit(e: React.FormEvent) {
    e.preventDefault();
    const candidate = buildSimulatedBerth(handleInput);
    if (!candidate) {
      setErrorMsg('Enter a GitHub username or profile URL to verify.');
      return;
    }
    setErrorMsg(null);
    setScanState('scanning');
  }

  function handleResetPreview() {
    setScanState('idle');
    setPreview(null);
    setErrorMsg(null);
  }

  return (
    <div className="mx-auto max-w-[1360px] px-5 py-7 sm:px-8 lg:py-9">
      <div className="border-b border-white/[0.08] pb-6">
        <p className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
          GitHub Connect — Read-only repository verification
        </p>
        <h1
          className="mt-2.5 text-[28px] leading-[1.1] font-bold tracking-[-0.025em] text-[#FAFAFA] sm:text-[36px]"
          style={{ textWrap: 'balance' }}
        >
          Verify shipped code{' '}
          <span className="text-[#A1A1AA]">without transferring source.</span>
        </h1>

        <div
          role="tablist"
          aria-label="Workflow reference by role"
          className="mt-5 inline-flex border border-white/[0.08] bg-[#111114] p-0.5"
        >
          {(
            [
              ['builder', 'Builder Flow'],
              ['founder', 'Founder Flow'],
            ] as const
          ).map(([id, label]) => {
            const selected = role === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setRole(id)}
                className={`relative h-8 px-4 text-[13px] font-medium transition-colors ${
                  selected
                    ? 'text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="how-role-pill"
                    transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                    className="absolute inset-0 bg-[#27272A]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div ref={flowAreaRef} className="relative">
        {stepFlow && flowAreaSize.width >= 768 && (
          <svg
            aria-hidden="true"
            data-testid="how-step-flow-svg"
            width={flowAreaSize.width}
            height={flowAreaSize.height}
            className="pointer-events-none absolute inset-0 z-10 hidden overflow-visible md:block"
          >
            {stepFlow.horizontalBridges.map((bridge, idx) => (
              <g key={`bridge-${idx}`}>
                <motion.path
                  d={bridge.pathD}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.22)"
                  strokeWidth="1.25"
                  initial={prefersReducedMotion ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{
                    duration: 0.4,
                    delay: idx * 0.1,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
                <rect
                  x={bridge.midX - 3.5}
                  y={bridge.midY - 3.5}
                  width={7}
                  height={7}
                  fill="#09090B"
                  stroke="rgba(255, 255, 255, 0.34)"
                  strokeWidth="1.25"
                />
              </g>
            ))}

            <path
              d={stepFlow.dropConnectorD}
              fill="none"
              stroke="rgba(255, 255, 255, 0.16)"
              strokeWidth="1.25"
            />

            {[stepFlow.dropStart, stepFlow.dropEndLeft, stepFlow.dropEndRight].map(
              (pt, idx) => (
                <rect
                  key={`drop-pin-${idx}`}
                  x={pt.x - 3.5}
                  y={pt.y - 3.5}
                  width={7}
                  height={7}
                  fill="#09090B"
                  stroke="rgba(255, 255, 255, 0.32)"
                  strokeWidth="1.25"
                />
              )
            )}
          </svg>
        )}

        {/* 3 Steps */}
        <div className="relative mt-7 grid gap-6 md:grid-cols-3">
          {steps.map((step) => (
            <div
              key={`${role}-${step.no}`}
              ref={(el) => {
                stepRefs.current[Number(step.no) - 1] = el;
              }}
              className="border border-white/[0.08] bg-[#0D0D10] p-6"
            >
              <div className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
                Step {step.no}
              </div>
              <h2 className="mt-2.5 text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
                {step.title}
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#A1A1AA]">
                {step.body}
              </p>
            </div>
          ))}
        </div>

        {/* Split Panels */}
        <div className="relative mt-8 grid gap-6 lg:grid-cols-2">
          <div
            ref={leftPanelRef}
            className="relative flex flex-col justify-between overflow-hidden border border-white/[0.08] bg-[#0D0D10] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] sm:p-7"
          >
          {scanState === 'scanning' && (
            <motion.div
              aria-hidden="true"
              initial={{ x: '-100%' }}
              animate={{ x: '200%' }}
              transition={{ duration: 0.7, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute top-0 left-0 h-[2px] w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent"
            />
          )}

          <span className="text-[12px] font-medium text-[#71717A]">
            Read-Only GitHub Integration
          </span>
          <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
            Verify a GitHub profile
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-[#A1A1AA]">
            Index commit cadence, automated test coverage, and active stacks from
            public repository signals—zero proprietary source code stored.
          </p>

          <div className="my-5 divide-y divide-white/[0.06] border-y border-white/[0.06]">
            <div className="flex items-baseline gap-4 py-2.5 text-[13.5px] text-[#A1A1AA]">
              <span className="font-mono-tabular w-14 shrink-0 text-[11.5px] font-medium text-[#FAFAFA]">
                01
              </span>
              <span>
                <strong className="font-medium text-[#FAFAFA]">
                  Authorize
                </strong>{' '}
                — read-only public repository scope
              </span>
            </div>
            <div className="flex items-baseline gap-4 py-2.5 text-[13.5px] text-[#A1A1AA]">
              <span className="font-mono-tabular w-14 shrink-0 text-[11.5px] font-medium text-[#FAFAFA]">
                02
              </span>
              <span>
                <strong className="font-medium text-[#FAFAFA]">Link</strong> —
                commits and stacks referenced, never mirrored
              </span>
            </div>
            <div className="flex items-baseline gap-4 py-2.5 text-[13.5px] text-[#A1A1AA]">
              <span className="font-mono-tabular w-14 shrink-0 text-[11.5px] font-medium text-[#FAFAFA]">
                03
              </span>
              <span>
                <strong className="font-medium text-[#FAFAFA]">
                  Assemble
                </strong>{' '}
                — Proof Scores computed from shipped work
              </span>
            </div>
          </div>

          <form onSubmit={handleConnectSubmit} className="space-y-3 border-t border-white/[0.06] pt-5">
            <div>
              <label
                htmlFor="github-handle-input"
                className="block text-[12.5px] font-medium text-[#D4D4D8]"
              >
                GitHub handle or profile URL
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  id="github-handle-input"
                  type="text"
                  value={handleInput}
                  onChange={(e) => {
                    setHandleInput(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="e.g. aaravm"
                  className="h-10 min-w-[200px] flex-1 border border-white/[0.12] bg-[#09090B] px-3.5 text-[14px] text-[#FAFAFA] placeholder-[#71717A] transition-colors focus:border-white/[0.35] focus:outline-none"
                />
                <MagneticButton
                  type="submit"
                  disabled={scanState === 'scanning'}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-60"
                >
                  {scanState === 'scanning' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <GitBranch className="h-4 w-4" aria-hidden="true" />
                  )}
                  {scanState === 'scanning'
                    ? 'Scanning…'
                    : scanState === 'done'
                    ? 'Re-scan handle'
                    : 'Connect with GitHub'}
                </MagneticButton>
              </div>
              {errorMsg && (
                <p
                  role="alert"
                  className="mt-1.5 text-[13px] font-medium text-[#F59E0B]"
                >
                  {errorMsg}
                </p>
              )}
            </div>
          </form>

          {scanState === 'done' && preview && (
            <motion.div
              data-testid="berth-preview-result"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 rounded-lg border border-[#10B981]/30 bg-[#10B981]/[0.06] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[#34D399]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Profile #{preview.berthNo} verified for @{preview.handle}
                </div>
                <button
                  type="button"
                  onClick={handleResetPreview}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" /> Reset
                </button>
              </div>

              <div className="font-mono-tabular mt-2 text-[12px] text-[#E4E4E7]">
                {preview.repoSlug} · {preview.verifiedCommits} commits indexed ·{' '}
                {preview.detectedStack}
              </div>

              <div className="font-mono-tabular mt-3 grid grid-cols-3 gap-3 border-t border-[#10B981]/20 pt-3 text-[12px]">
                <div>
                  <span className="block text-[11px] text-[#A1A1AA]">
                    Domain
                  </span>
                  <strong className="text-[16px] font-semibold text-white">
                    {preview.scores.domain}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] text-[#A1A1AA]">
                    Direction
                  </span>
                  <strong className="text-[16px] font-semibold text-white">
                    {preview.scores.direction}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] text-[#A1A1AA]">
                    Verification
                  </span>
                  <strong className="text-[16px] font-semibold text-white">
                    {preview.scores.verification}
                  </strong>
                </div>
              </div>

              <div
                data-testid="berth-cli-tracker-preview"
                className="font-mono-tabular mt-3 grid grid-cols-2 gap-2.5 border-t border-[#10B981]/20 pt-3 text-[11.5px] sm:grid-cols-4"
              >
                <div>
                  <span className="block text-[10.5px] text-[#A1A1AA]">
                    Active Concurrency
                  </span>
                  <strong className="font-semibold text-[#FAFAFA]">
                    {(preview.verifiedCommits % 3) + 1} live URLs
                  </strong>
                </div>
                <div>
                  <span className="block text-[10.5px] text-[#A1A1AA]">
                    Code Velocity
                  </span>
                  <strong className="font-semibold text-[#FAFAFA]">
                    {(4.1 + (preview.verifiedCommits % 4) * 0.4).toFixed(1)}/hr
                  </strong>
                </div>
                <div>
                  <span className="block text-[10.5px] text-[#A1A1AA]">
                    AI Integration
                  </span>
                  <strong className="font-semibold text-[#FAFAFA]">
                    Cursor · Claude
                  </strong>
                </div>
                <div>
                  <span className="block text-[10.5px] text-[#A1A1AA]">
                    Error Handling
                  </span>
                  <strong className="font-semibold text-[#34D399]">
                    Root-cause bisect
                  </strong>
                </div>
              </div>
            </motion.div>
          )}
        </div>

        <div
          ref={rightPanelRef}
          className="flex flex-col justify-between border border-white/[0.08] bg-[#0D0D10] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] sm:p-7"
        >
          <div>
            <span className="text-[12px] font-medium text-[#71717A]">
              Verification standard
            </span>
            <h2 className="mt-3 text-[26px] leading-[1.2] font-semibold tracking-[-0.025em] text-[#FAFAFA] sm:text-[30px]">
              If it can’t be clicked and inspected,{' '}
              <span className="text-[#A1A1AA]">it doesn’t count.</span>
            </h2>
            <p className="mt-4 text-[14.5px] leading-relaxed text-[#A1A1AA]">
              AI-generated claims cannot evaluate AI-assisted work. Evidence has
              to be an artifact running in production that an engineering lead
              or founder can inspect directly. Every signal on a profile links to
              a repository, automated test output, or live deployment.
            </p>
            <p className="font-mono-tabular mt-6 text-[12px] text-[#71717A]">
              Repository · Automated Tests · Live Deployment · Commit History
            </p>
          </div>

          <div className="mt-7 border-t border-white/[0.06] pt-5">
            <button
              type="button"
              onClick={() => onNavigate('builders')}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap border border-white/[0.14] bg-white/[0.03] px-4 text-[13.5px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.26] hover:bg-white/[0.08]"
            >
              Explore verified profiles
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        </div>
      </div>

      {scanState === 'done' && preview && onClaimBerth && (
        <CliBerthClaimPanel
          key={`${preview.handle}-${preview.berthNo}`}
          preview={preview}
          onClaimBerth={onClaimBerth}
          onNavigate={onNavigate}
          onInspectBuilder={onInspectBuilder}
        />
      )}
    </div>
  );
}
