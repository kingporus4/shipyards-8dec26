import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, GitBranch } from 'lucide-react';
import { BUILDERS, type BuilderProfile } from '../data/shipyardsData';
import {
  computeRadarProgressFromGeometry,
  computeRadarStepFromProgress,
  computeScrollYForRadarNode,
  createRandomRadarOrder,
} from '../utils/radarScrollLogic';
import { MagneticButton } from './MagneticButton';

interface SignalRadarProps {
  builders?: BuilderProfile[];
  onInspectBuilder: (builder: BuilderProfile) => void;
  compact?: boolean;
}

interface RadarNode {
  builder: BuilderProfile;
  x: number;
  y: number;
  quadrant: string;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
const RADAR_STICKY_TOP_PX = 96;

const NODE_COORDS: Array<{ x: number; y: number; quadrant: string }> = [
  { x: 242, y: 108, quadrant: 'Fintech' },
  { x: 112, y: 118, quadrant: 'Healthcare' },
  { x: 266, y: 214, quadrant: 'Logistics' },
  { x: 122, y: 246, quadrant: 'Commerce' },
  { x: 204, y: 274, quadrant: 'Legal-tech' },
  { x: 168, y: 74, quadrant: 'Education' },
];

export function SignalRadar({
  builders = BUILDERS,
  onInspectBuilder,
  compact = false,
}: SignalRadarProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const sourceBuilders = builders.length > 0 ? builders : BUILDERS;
  const nodes: RadarNode[] = useMemo(
    () =>
      sourceBuilders.slice(0, NODE_COORDS.length).map((builder, idx) => ({
        builder,
        x: NODE_COORDS[idx].x,
        y: NODE_COORDS[idx].y,
        quadrant: builder.domainKey || NODE_COORDS[idx].quadrant,
      })),
    [sourceBuilders]
  );

  const nodeIdsKey = nodes.map((n) => n.builder.id).join('|');
  const visitOrder = useMemo(
    () => createRandomRadarOrder(nodes.map((n) => n.builder.id)),
    // Re-shuffle only when node roster changes so sequence stays stable across bidirectional scroll
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodeIdsKey]
  );

  const runwayRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLSpanElement | null>(null);
  const lastIndexRef = useRef<number>(0);

  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);

  const syncFromScroll = useCallback(() => {
    const runwayEl = runwayRef.current;
    const stickyEl = stickyRef.current;
    if (!runwayEl || !stickyEl || visitOrder.length === 0) return;

    const runwayRect = runwayEl.getBoundingClientRect();
    const progress = computeRadarProgressFromGeometry({
      runwayTop: runwayRect.top,
      runwayHeight: runwayEl.offsetHeight,
      cardHeight: stickyEl.offsetHeight,
      viewportHeight: window.innerHeight,
      stickyTopPx: RADAR_STICKY_TOP_PX,
    });
    const next = computeRadarStepFromProgress(progress, visitOrder);

    stickyEl.dataset.scrollProgress = next.progress.toFixed(3);
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = `scaleX(${next.progress.toFixed(4)})`;
    }

    if (next.activeIndex !== lastIndexRef.current) {
      lastIndexRef.current = next.activeIndex;
      setActiveStepIndex(next.activeIndex);
    }
  }, [visitOrder]);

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

  const activeId = visitOrder[activeStepIndex] ?? nodes[0]?.builder.id;
  const activeNode =
    nodes.find((n) => n.builder.id === activeId) ?? nodes[0];
  const visitedIds = new Set(visitOrder.slice(0, activeStepIndex + 1));

  function handleSelectNode(nodeId: string) {
    const targetIndex = Math.max(0, visitOrder.indexOf(nodeId));
    lastIndexRef.current = targetIndex;
    setActiveStepIndex(targetIndex);

    const runwayEl = runwayRef.current;
    const stickyEl = stickyRef.current;
    if (!runwayEl || !stickyEl) return;

    const runwayRect = runwayEl.getBoundingClientRect();
    const runwayDocumentTop = runwayRect.top + window.scrollY;
    const targetScrollY = computeScrollYForRadarNode({
      runwayDocumentTop,
      runwayHeight: runwayEl.offsetHeight,
      cardHeight: stickyEl.offsetHeight,
      viewportHeight: window.innerHeight,
      stickyTopPx: RADAR_STICKY_TOP_PX,
      order: visitOrder,
      nodeId,
    });

    window.scrollTo({
      top: targetScrollY,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }

  if (!activeNode) return null;

  return (
    <div
      ref={runwayRef}
      data-testid="signal-radar-runway"
      className="relative md:min-h-[240vh]"
    >
      <div
        ref={stickyRef}
        data-testid="signal-radar-card"
        data-active-id={activeNode.builder.id}
        data-active-index={activeStepIndex}
        data-visit-order={visitOrder.join(',')}
        data-scroll-progress="0.000"
        className="relative grid items-center border border-white/[0.1] bg-[#0D0D10] md:sticky md:top-24 lg:grid-cols-[340px_1fr] lg:divide-x lg:divide-white/[0.08]"
      >
        {/* Subtle top scroll scan hairline across full radar module */}
        <span
          ref={progressBarRef}
          aria-hidden="true"
          style={{ transform: 'scaleX(0)' }}
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] origin-left bg-[#10B981]/80"
        />

        {/* Precision SVG Signal Constellation */}
        <div
          data-testid="signal-radar-instrument"
          className="relative mx-auto aspect-square w-full max-w-[320px] p-4 sm:p-5"
        >
          <svg
            viewBox="0 0 360 360"
            className="h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="radar-surface" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(255, 255, 255, 0.04)" />
                <stop offset="70%" stopColor="rgba(17, 17, 20, 0.4)" />
                <stop offset="100%" stopColor="rgba(9, 9, 11, 0)" />
              </radialGradient>
            </defs>

            <circle cx="180" cy="180" r="168" fill="url(#radar-surface)" />

            {[44, 88, 132, 168].map((r) => (
              <circle
                key={r}
                cx="180"
                cy="180"
                r={r}
                fill="none"
                stroke="rgba(255, 255, 255, 0.07)"
                strokeWidth="1"
              />
            ))}

            <line
              x1="12"
              y1="180"
              x2="348"
              y2="180"
              stroke="rgba(255, 255, 255, 0.05)"
              strokeWidth="1"
            />
            <line
              x1="180"
              y1="12"
              x2="180"
              y2="348"
              stroke="rgba(255, 255, 255, 0.05)"
              strokeWidth="1"
            />
            <line
              x1="61"
              y1="61"
              x2="299"
              y2="299"
              stroke="rgba(255, 255, 255, 0.03)"
              strokeWidth="1"
            />
            <line
              x1="299"
              y1="61"
              x2="61"
              y2="299"
              stroke="rgba(255, 255, 255, 0.03)"
              strokeWidth="1"
            />

            <motion.line
              x1={180}
              y1={180}
              x2={activeNode.x}
              y2={activeNode.y}
              initial={false}
              animate={{ x2: activeNode.x, y2: activeNode.y }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { duration: 0.24, ease: EASE_OUT }
              }
              stroke="rgba(52, 211, 153, 0.55)"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
            <motion.rect
              x={activeNode.x - 9}
              y={activeNode.y - 9}
              width="18"
              height="18"
              fill="none"
              stroke="hsl(var(--emerald-400) / 0.75)"
              strokeWidth="1.25"
              initial={false}
              animate={{ x: activeNode.x - 9, y: activeNode.y - 9 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { duration: 0.24, ease: EASE_OUT }
              }
            />
            <circle cx="180" cy="180" r="2.5" fill="rgba(255, 255, 255, 0.45)" />
          </svg>

          <svg
            viewBox="0 0 360 360"
            className="absolute inset-0 h-full w-full p-4 sm:p-5"
            role="group"
            aria-label="Interactive repository signal radar"
          >
            {nodes.map((node) => {
              const isSelected = node.builder.id === activeNode.builder.id;
              const isVisited = visitedIds.has(node.builder.id);
              return (
                <g
                  key={node.builder.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Select Berth #${node.builder.berth} ${node.builder.name}`}
                  aria-pressed={isSelected}
                  className="cursor-pointer outline-none"
                  onClick={() => handleSelectNode(node.builder.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectNode(node.builder.id);
                    }
                  }}
                >
                  <circle r="16" fill="transparent" />
                  <circle
                    r={isSelected ? 5 : 3.75}
                    fill={
                      isSelected
                        ? 'hsl(var(--emerald-400))'
                        : isVisited
                        ? 'hsl(var(--emerald-300) / 0.55)'
                        : '#A1A1AA'
                    }
                    stroke="#09090B"
                    strokeWidth="1.5"
                  />
                  <text
                    x="11"
                    y="3"
                    fill={isSelected ? '#FAFAFA' : '#8B8B94'}
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    #{node.builder.berth}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Active Signal Readout */}
        <div className="flex flex-col justify-between divide-y divide-white/[0.08] border-t border-white/[0.08] lg:border-t-0">
          <div className="p-5 sm:p-7">
            <motion.div
              key={activeNode.builder.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14, ease: EASE_OUT }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular text-[12px] font-medium text-[#A1A1AA]">
                  Verified profile · #{activeNode.builder.berth}
                </span>
                <span className="font-mono-tabular text-[12px] text-[#8B8B94]">
                  {activeNode.quadrant} · 0{activeStepIndex + 1}/0{nodes.length} · Scroll
                </span>
              </div>

              <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                {activeNode.builder.name}
              </h3>
              <p className="mt-1 text-[14px] text-[#A1A1AA]">
                {activeNode.builder.domain} · {activeNode.builder.location}
              </p>

              <div className="mt-4 border-t border-white/[0.08] pt-4">
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#FAFAFA]">
                  <GitBranch
                    className="h-4 w-4 shrink-0 text-[#A1A1AA]"
                    aria-hidden="true"
                  />
                  <span>{activeNode.builder.latestLaunch.name}</span>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#A1A1AA]">
                  {activeNode.builder.latestLaunch.summary}
                </p>
                <code className="font-mono-tabular mt-2 block text-[11.5px] text-[#34D399]">
                  {activeNode.builder.latestLaunch.repo}
                </code>
              </div>
            </motion.div>
          </div>

          {/* Target Quick Switcher & Action */}
          <div className="space-y-4 bg-[#09090B]/60 p-5 sm:px-7 sm:py-5">
            {!compact && (
              <div className="flex flex-wrap gap-1.5">
                {nodes.map((node) => {
                  const isSelected = node.builder.id === activeNode.builder.id;
                  return (
                    <button
                      key={node.builder.id}
                      type="button"
                      onClick={() => handleSelectNode(node.builder.id)}
                      className={`font-mono-tabular inline-flex h-8 items-center border px-2.5 text-[11.5px] font-medium transition-colors ${
                        isSelected
                          ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B]'
                          : 'border-white/[0.1] bg-[#0D0D10] text-[#A1A1AA] hover:border-white/[0.24] hover:text-[#FAFAFA]'
                      }`}
                    >
                      #{node.builder.berth} {node.builder.name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono-tabular flex flex-wrap items-center gap-4 text-[12.5px] text-[#A1A1AA]">
                <span>
                  Industry Fit{' '}
                  <strong className="text-[#FAFAFA]">
                    {activeNode.builder.scores.domain}
                  </strong>
                </span>
                <span>
                  Architecture{' '}
                  <strong className="text-[#FAFAFA]">
                    {activeNode.builder.scores.direction}
                  </strong>
                </span>
                <span>
                  Verification{' '}
                  <strong className="text-[#34D399]">
                    {activeNode.builder.scores.verification}
                  </strong>
                </span>
              </div>

              <MagneticButton
                type="button"
                onClick={() => onInspectBuilder(activeNode.builder)}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-3.5 text-[13px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                Inspect profile
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </MagneticButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
