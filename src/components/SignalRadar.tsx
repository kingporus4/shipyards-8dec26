import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  GitBranch,
  Pause,
  Play,
} from 'lucide-react';
import { BUILDERS, type BuilderProfile } from '../data/shipyardsData';
import {
  computeCircularRadarNodes,
  computeCohortAverageScores,
  computeCompositeScore,
  computeRadarRadiusRatio,
  computeSweepContactIntensity,
  didSweepCrossBearing,
  normalizeAngleDeg,
} from '../utils/radarScrollLogic';

interface SignalRadarProps {
  builders?: BuilderProfile[];
  onInspectBuilder: (builder: BuilderProfile) => void;
  compact?: boolean;
}

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const DIAL_SIZE = 420;
const CX = 210;
const CY = 210;
const OUTER_RADIUS = 156;

const RANGE_RING_SCORES = [96, 90, 85, 80] as const;

const SWEEP_TRAIL_DEG = 72;
const SWEEP_SEGMENTS = 24;
const SWEEP_PERIOD_MS = 9000; // Calm, rhythmic 9s/rev (1.5s between each of 6 targets)
const PING_DECAY_DEG = 88;

/**
 * Generates seamless cumulative pie-wedge fans all anchored at 0° (leading beam)
 * and extending progressively counter-clockwise out to -72°. Because wedges stack
 * concentrically instead of abutting at seams, zero radial overlap spokes appear.
 */
const SWEEP_WEDGES = Array.from({ length: SWEEP_SEGMENTS }, (_, i) => {
  const segSpan = SWEEP_TRAIL_DEG / SWEEP_SEGMENTS;
  const endDeg = -(i + 1) * segSpan;
  const r = OUTER_RADIUS - 0.5;
  const toRad = (d: number) => ((d - 90) * Math.PI) / 180;
  const x2 = Number((CX + r * Math.cos(toRad(endDeg))).toFixed(2));
  const y2 = Number((CY + r * Math.sin(toRad(endDeg))).toFixed(2));
  // Distribute slightly stronger incremental phosphor near the leading edge (i=0)
  const nearEdge = 1 - i / SWEEP_SEGMENTS;
  const opacity = Number((0.004 + 0.015 * nearEdge * nearEdge).toFixed(4));
  return {
    key: i,
    d: `M ${CX} ${CY} L ${CX} ${CY - r} A ${r} ${r} 0 0 0 ${x2} ${y2} Z`,
    opacity,
  };
});

// Glowing outer rim arc spanning 48° behind the leading beam
const SWEEP_RIM_ARC = (() => {
  const r = OUTER_RADIUS - 0.5;
  const endRad = ((-48 - 90) * Math.PI) / 180;
  const x2 = Number((CX + r * Math.cos(endRad)).toFixed(2));
  const y2 = Number((CY + r * Math.sin(endRad)).toFixed(2));
  return `M ${CX} ${CY - r} A ${r} ${r} 0 0 0 ${x2} ${y2}`;
})();

const DEGREE_TICKS = Array.from({ length: 72 }, (_, idx) => {
  const deg = idx * 5;
  const rad = ((deg - 90) * Math.PI) / 180;
  const isCardinal = deg % 90 === 0;
  const isMajor = deg % 30 === 0;
  const isMedium = deg % 10 === 0;
  const innerR =
    OUTER_RADIUS - (isCardinal ? 10 : isMajor ? 6.5 : isMedium ? 4 : 2.2);
  return {
    deg,
    isCardinal,
    isMajor,
    isMedium,
    x1: Number((CX + innerR * Math.cos(rad)).toFixed(2)),
    y1: Number((CY + innerR * Math.sin(rad)).toFixed(2)),
    x2: Number((CX + OUTER_RADIUS * Math.cos(rad)).toFixed(2)),
    y2: Number((CY + OUTER_RADIUS * Math.sin(rad)).toFixed(2)),
    lx: Number((CX + (OUTER_RADIUS + 16) * Math.cos(rad)).toFixed(2)),
    ly: Number((CY + (OUTER_RADIUS + 16) * Math.sin(rad)).toFixed(2)),
  };
});

export function SignalRadar({
  builders = BUILDERS,
  onInspectBuilder,
  compact = false,
}: SignalRadarProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const roster = builders.length > 0 ? builders : BUILDERS;
  const nodeRefs = useRef<Array<SVGGElement | null>>([]);
  const sweepGroupRef = useRef<SVGGElement | null>(null);
  const headingRef = useRef<HTMLSpanElement | null>(null);
  const echoRingRefs = useRef<Array<SVGCircleElement | null>>([]);
  const pingGlowRefs = useRef<Array<SVGCircleElement | null>>([]);
  const sweepAngleRef = useRef<number>(30);
  const autoSweepRef = useRef<boolean>(false);

  const [selectedId, setSelectedId] = useState<string>(() => roster[0]?.id ?? '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [autoSweep, setAutoSweep] = useState<boolean>(false);

  useEffect(() => {
    autoSweepRef.current = autoSweep;
  }, [autoSweep]);

  const layoutNodes = useMemo(
    () =>
      computeCircularRadarNodes({
        items: roster.slice(0, 6).map((b) => ({ id: b.id, scores: b.scores })),
        cx: CX,
        cy: CY,
        outerRadius: OUTER_RADIUS,
        startAngleDeg: -60,
      }),
    [roster]
  );

  const displayedBuilders = useMemo(
    () => roster.slice(0, layoutNodes.length),
    [roster, layoutNodes.length]
  );

  const cohortAverage = useMemo(
    () => computeCohortAverageScores(displayedBuilders.map((b) => b.scores)),
    [displayedBuilders]
  );

  const activeIndex = useMemo(() => {
    const found = displayedBuilders.findIndex((b) => b.id === selectedId);
    return found >= 0 ? found : 0;
  }, [displayedBuilders, selectedId]);

  const activeBuilder = displayedBuilders[activeIndex] ?? displayedBuilders[0];
  const activeLayout = layoutNodes[activeIndex] ?? layoutNodes[0];

  const layoutNodesRef = useRef(layoutNodes);
  useEffect(() => {
    layoutNodesRef.current = layoutNodes;
  }, [layoutNodes]);

  // Single 60fps requestAnimationFrame clock drives dead-center native SVG sweep rotation,
  // phosphor echo pings on every contact crossing, and beam-synced auto-lock in Sweep mode.
  useEffect(() => {
    if (prefersReducedMotion || layoutNodes.length === 0) {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let lastRenderedHeading = -1;

    const applyFrame = (angleDeg: number) => {
      const normalized = normalizeAngleDeg(angleDeg);
      if (sweepGroupRef.current) {
        sweepGroupRef.current.setAttribute(
          'transform',
          `rotate(${normalized.toFixed(2)} ${CX} ${CY})`
        );
        sweepGroupRef.current.setAttribute(
          'data-sweep-angle',
          String(Math.round(normalized))
        );
      }

      const roundedHeading = Math.round(normalized) % 360;
      if (headingRef.current && roundedHeading !== lastRenderedHeading) {
        lastRenderedHeading = roundedHeading;
        headingRef.current.textContent = `${String(roundedHeading).padStart(3, '0')}°`;
      }

      const nodes = layoutNodesRef.current;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const intensity = computeSweepContactIntensity(
          normalized,
          node.bearingDeg,
          PING_DECAY_DEG
        );
        const echo = echoRingRefs.current[i];
        if (echo) {
          if (intensity > 0.01) {
            const progress = 1 - Math.sqrt(intensity);
            const ringR = 5.5 + progress * 17.5;
            echo.setAttribute('r', ringR.toFixed(2));
            echo.setAttribute('stroke-opacity', (intensity * 0.78).toFixed(3));
          } else {
            echo.setAttribute('r', '5.5');
            echo.setAttribute('stroke-opacity', '0');
          }
        }
        const glow = pingGlowRefs.current[i];
        if (glow) {
          glow.setAttribute('fill-opacity', (intensity * 0.48).toFixed(3));
          glow.setAttribute('r', (6 + intensity * 6).toFixed(2));
        }
      }
    };

    // Paint initial frame immediately so first paint is dead-center & aligned
    applyFrame(sweepAngleRef.current);

    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - lastTime));
      lastTime = now;
      const prevAngle = sweepAngleRef.current;
      const nextAngle = normalizeAngleDeg(prevAngle + (dt / SWEEP_PERIOD_MS) * 360);
      sweepAngleRef.current = nextAngle;

      applyFrame(nextAngle);

      // In Sweep (scan-lock) mode, lock the dossier strictly when the beam strikes a contact
      if (autoSweepRef.current) {
        const nodes = layoutNodesRef.current;
        for (let i = 0; i < nodes.length; i++) {
          if (didSweepCrossBearing(prevAngle, nextAngle, nodes[i].bearingDeg)) {
            setSelectedId(nodes[i].id);
            break;
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [prefersReducedMotion, layoutNodes.length]);

  function selectBuilder(id: string, focusSvgNode = false) {
    setAutoSweep(false);
    setSelectedId(id);
    if (focusSvgNode) {
      const idx = displayedBuilders.findIndex((b) => b.id === id);
      if (idx >= 0) nodeRefs.current[idx]?.focus();
    }
  }

  function handleStepKeyDown(
    event: React.KeyboardEvent,
    idx: number,
    focusSvgNode = false
  ) {
    const len = displayedBuilders.length;
    if (len === 0) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      selectBuilder(displayedBuilders[(idx + 1) % len].id, focusSvgNode);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      selectBuilder(displayedBuilders[(idx - 1 + len) % len].id, focusSvgNode);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectBuilder(displayedBuilders[0].id, focusSvgNode);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectBuilder(displayedBuilders[len - 1].id, focusSvgNode);
    }
  }

  if (!activeBuilder || !activeLayout) return null;

  const lockTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.34, ease: EASE_OUT };

  const activeScore = computeCompositeScore(activeBuilder.scores);
  const staticSweepBearing = activeLayout.bearingDeg;

  return (
    <div
      data-testid="signal-radar-card"
      data-active-id={activeBuilder.id}
      data-active-index={activeIndex}
      className="border border-white/[0.1] bg-[#0D0D10]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[440px_1fr] lg:divide-x lg:divide-white/[0.08]">
        {/* Left: Precision Circular Signal Radar Instrument (Single Unified SVG) */}
        <div
          data-testid="signal-radar-instrument"
          className="relative flex flex-col items-center justify-between border-b border-white/[0.08] bg-[#09090B]/70 px-4 py-5 sm:px-6 lg:border-b-0"
        >
          {/* Compact Instrument Header */}
          <div className="flex w-full items-center justify-between gap-2 text-[11px]">
            <div className="font-mono-tabular flex items-center gap-2 tracking-[0.04em] text-[#A1A1AA] uppercase">
              <span>Signal radar</span>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span
                ref={headingRef}
                data-testid="radar-sweep-heading"
                className="w-[4ch] text-[#34D399]"
              >
                {activeLayout.bearingLabel}
              </span>
            </div>
            <button
              type="button"
              data-testid="radar-sweep-toggle"
              aria-pressed={autoSweep}
              onClick={() => setAutoSweep((s) => !s)}
              className={`font-mono-tabular inline-flex h-7 items-center gap-1.5 border px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                autoSweep
                  ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#FAFAFA]'
                  : 'border-white/[0.12] bg-[#0D0D10] text-[#D4D4D8] hover:border-white/[0.28] hover:text-[#FAFAFA]'
              }`}
            >
              {autoSweep ? (
                <>
                  <Pause className="h-3 w-3 text-[#34D399]" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-[#A1A1AA]" aria-hidden="true" />
                  Sweep
                </>
              )}
            </button>
          </div>

          <div className="my-2 flex w-full flex-1 items-center justify-center">
            <svg
              viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
              role="group"
              aria-label="Interactive circular builder signal radar"
              className="block h-auto w-full max-w-[392px] select-none"
            >
              <defs>
                <radialGradient id="sr-dial-bg" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(52, 211, 153, 0.09)" />
                  <stop offset="48%" stopColor="rgba(255, 255, 255, 0.02)" />
                  <stop offset="100%" stopColor="rgba(9, 9, 11, 0)" />
                </radialGradient>
                <clipPath id="sr-dial-clip">
                  <circle cx={CX} cy={CY} r={OUTER_RADIUS} />
                </clipPath>
              </defs>

              {/* Dial backdrop */}
              <circle cx={CX} cy={CY} r={OUTER_RADIUS} fill="url(#sr-dial-bg)" />

              {/* Concentric proof-score range rings (exact shared scale with blips) */}
              {RANGE_RING_SCORES.map((score) => {
                const r = Number((OUTER_RADIUS * computeRadarRadiusRatio(score)).toFixed(2));
                return (
                  <circle
                    key={score}
                    cx={CX}
                    cy={CY}
                    r={r}
                    fill="none"
                    stroke={
                      score === 96
                        ? 'rgba(52, 211, 153, 0.22)'
                        : 'rgba(255, 255, 255, 0.08)'
                    }
                    strokeDasharray={score === 90 ? '2 4' : undefined}
                    strokeWidth="1"
                  />
                );
              })}

              {/* Subtle 30° radial sectors & primary crosshairs */}
              {[0, 30, 60, 90, 120, 150].map((deg) => {
                const rad = ((deg - 90) * Math.PI) / 180;
                const dx = Number((OUTER_RADIUS * Math.cos(rad)).toFixed(2));
                const dy = Number((OUTER_RADIUS * Math.sin(rad)).toFixed(2));
                const isAxis = deg === 0 || deg === 90;
                return (
                  <line
                    key={deg}
                    x1={CX - dx}
                    y1={CY - dy}
                    x2={CX + dx}
                    y2={CY + dy}
                    stroke={
                      isAxis
                        ? 'rgba(255, 255, 255, 0.085)'
                        : 'rgba(255, 255, 255, 0.032)'
                    }
                    strokeWidth="1"
                  />
                );
              })}

              {/* True polar rotating radar sweep — native SVG rotate(deg cx cy) guarantees exact center pivot */}
              <g clipPath="url(#sr-dial-clip)" aria-hidden="true">
                <g
                  ref={sweepGroupRef}
                  data-testid="radar-sweep-cone"
                  data-sweep-angle={Math.round(staticSweepBearing)}
                  transform={`rotate(${staticSweepBearing} ${CX} ${CY})`}
                >
                  {/* 24-slice angular phosphor persistence trail */}
                  {SWEEP_WEDGES.map((slice) => (
                    <path
                      key={slice.key}
                      d={slice.d}
                      fill="#34D399"
                      fillOpacity={slice.opacity}
                    />
                  ))}
                  {/* Soft leading outer rim arc */}
                  <path
                    d={SWEEP_RIM_ARC}
                    fill="none"
                    stroke="#34D399"
                    strokeOpacity="0.4"
                    strokeWidth="1.5"
                  />
                  {/* Ambient leading beam halo */}
                  <line
                    x1={CX}
                    y1={CY}
                    x2={CX}
                    y2={CY - OUTER_RADIUS}
                    stroke="#34D399"
                    strokeOpacity="0.22"
                    strokeWidth="4.5"
                  />
                  {/* Crisp razor-sharp leading sweep beam */}
                  <line
                    x1={CX}
                    y1={CY}
                    x2={CX}
                    y2={CY - OUTER_RADIUS}
                    stroke="#34D399"
                    strokeOpacity="0.92"
                    strokeWidth="1.5"
                  />
                </g>
              </g>

              {/* Outer calibrated bezel */}
              <circle
                cx={CX}
                cy={CY}
                r={OUTER_RADIUS}
                fill="none"
                stroke="rgba(255, 255, 255, 0.18)"
                strokeWidth="1"
              />

              {/* 72 outer degree tick marks & mathematically centered cardinal labels */}
              {DEGREE_TICKS.map((t) => (
                <g key={t.deg} aria-hidden="true">
                  <line
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={
                      t.isCardinal
                        ? 'rgba(250, 250, 250, 0.6)'
                        : t.isMajor
                        ? 'rgba(255, 255, 255, 0.28)'
                        : t.isMedium
                        ? 'rgba(255, 255, 255, 0.14)'
                        : 'rgba(255, 255, 255, 0.08)'
                    }
                    strokeWidth={t.isCardinal ? '1.25' : '1'}
                  />
                  {t.isCardinal && (
                    <text
                      x={t.lx}
                      y={t.ly}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#71717A"
                      fontSize="9.5"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {String(t.deg).padStart(3, '0')}°
                    </text>
                  )}
                </g>
              ))}

              {/* Ring score numerals centered cleanly along the 000° vertical axis */}
              {RANGE_RING_SCORES.map((score) => {
                const r = Number((OUTER_RADIUS * computeRadarRadiusRatio(score)).toFixed(2));
                return (
                  <text
                    key={`lbl-${score}`}
                    x={CX}
                    y={CY - r}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="rgba(161, 161, 170, 0.8)"
                    stroke="#09090B"
                    strokeWidth="3.5"
                    strokeLinejoin="round"
                    paintOrder="stroke"
                    fontSize="8.5"
                    fontFamily="IBM Plex Mono, monospace"
                    aria-hidden="true"
                  >
                    {score}
                  </text>
                );
              })}

              {/* Active radial range echo ring matching exact target score radius */}
              <motion.circle
                cx={CX}
                cy={CY}
                fill="none"
                stroke="rgba(52, 211, 153, 0.36)"
                strokeWidth="1"
                strokeDasharray="3 4"
                initial={false}
                animate={{ r: activeLayout.radialDistance }}
                transition={lockTransition}
              />

              {/* Active lock beam from center anchor straight to selected blip */}
              <motion.line
                x1={CX}
                y1={CY}
                initial={false}
                animate={{ x2: activeLayout.x, y2: activeLayout.y }}
                transition={lockTransition}
                stroke="#34D399"
                strokeOpacity={0.72}
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />

              {/* Visible precision targeting reticle (4 crisp corner brackets around active blip) */}
              <motion.g
                initial={false}
                animate={{ x: activeLayout.x, y: activeLayout.y }}
                transition={lockTransition}
                aria-hidden="true"
              >
                <circle
                  r="14"
                  fill="rgba(52, 211, 153, 0.12)"
                  stroke="#34D399"
                  strokeOpacity={0.48}
                  strokeWidth="1"
                />
                <path
                  d="M -11 -5 L -11 -11 L -5 -11 M 5 -11 L 11 -11 L 11 -5 M 11 5 L 11 11 L 5 11 M -5 11 L -11 11 L -11 5"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="1.5"
                />
              </motion.g>

              {/* Center hub sits strictly above sweep beam tip */}
              <circle cx={CX} cy={CY} r="4.5" fill="#09090B" stroke="#A1A1AA" strokeWidth="1.25" />
              <circle cx={CX} cy={CY} r="1.75" fill="#34D399" />

              {/* Interactive clockwise builder blips with live phosphor sweep pings */}
              {displayedBuilders.map((builder, idx) => {
                const node = layoutNodes[idx];
                const isSelected = idx === activeIndex;
                const isHovered = hoveredId === builder.id;
                const domainLabel =
                  builder.domainKey === 'Other'
                    ? 'Legal-tech'
                    : builder.domainKey;
                return (
                  <g
                    key={builder.id}
                    ref={(el) => {
                      nodeRefs.current[idx] = el;
                    }}
                    role="button"
                    tabIndex={isSelected ? 0 : -1}
                    aria-label={`Select Berth #${builder.berth} ${builder.name} — ${domainLabel}, score ${node.compositeScore}`}
                    aria-pressed={isSelected}
                    className="cursor-pointer outline-none"
                    onClick={() => selectBuilder(builder.id)}
                    onMouseEnter={() => setHoveredId(builder.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onKeyDown={(e) => handleStepKeyDown(e, idx, true)}
                  >
                    {/* Generous invisible hit radius */}
                    <circle cx={node.x} cy={node.y} r="24" fill="transparent" />

                    {/* Real-time sonar echo ripple triggered as sweep beam crosses this blip */}
                    <circle
                      ref={(el) => {
                        echoRingRefs.current[idx] = el;
                      }}
                      cx={node.x}
                      cy={node.y}
                      r="5.5"
                      fill="none"
                      stroke="#34D399"
                      strokeOpacity="0"
                      strokeWidth="1.25"
                      pointerEvents="none"
                    />

                    {/* Phosphor bloom halo peaking right on beam contact */}
                    <circle
                      ref={(el) => {
                        pingGlowRefs.current[idx] = el;
                      }}
                      cx={node.x}
                      cy={node.y}
                      r="6"
                      fill="#34D399"
                      fillOpacity="0"
                      pointerEvents="none"
                    />

                    {/* Hover halo */}
                    {isHovered && !isSelected && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r="11"
                        fill="rgba(255, 255, 255, 0.08)"
                        stroke="rgba(255, 255, 255, 0.35)"
                        strokeWidth="1"
                      />
                    )}

                    {/* Signal blip */}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isSelected ? 5.5 : 4}
                      fill={isSelected ? '#34D399' : '#D4D4D8'}
                      stroke="#09090B"
                      strokeWidth="1.5"
                    />

                    {/* Radially outward non-overlapping berth & domain label */}
                    <text
                      x={node.labelX}
                      y={node.labelY - 6}
                      textAnchor={node.textAnchor}
                      dominantBaseline="central"
                      fill={isSelected ? '#FAFAFA' : '#A1A1AA'}
                      fontSize="10.5"
                      fontWeight={isSelected ? '600' : '500'}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      #{builder.berth}
                    </text>
                    <text
                      x={node.labelX}
                      y={node.labelY + 6}
                      textAnchor={node.textAnchor}
                      dominantBaseline="central"
                      fill={isSelected ? '#34D399' : '#71717A'}
                      fontSize="9.5"
                      fontFamily="Inter, system-ui, sans-serif"
                    >
                      {domainLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Concise legend underneath dial */}
          <div className="font-mono-tabular flex w-full items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[10.5px] whitespace-nowrap text-[#71717A]">
            <span>Inner = higher score</span>
            <span className="text-[#A1A1AA]">Click blip to lock</span>
          </div>
        </div>

        {/* Right: Active Target Signal Dossier */}
        <div className="flex min-w-0 flex-col justify-between">
          <div>
            {/* Azimuth Telemetry Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-5 py-3.5 sm:px-7">
              <div className="font-mono-tabular flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[#A1A1AA]">
                <span className="text-[#34D399]">
                  Target #{activeBuilder.berth}
                </span>
                <span aria-hidden="true" className="text-[#52525B]">·</span>
                <span>{activeLayout.bearingLabel} azimuth</span>
                <span aria-hidden="true" className="hidden text-[#52525B] sm:inline">·</span>
                <span className="hidden text-[#71717A] sm:inline">
                  {String(activeIndex + 1).padStart(2, '0')}/
                  {String(displayedBuilders.length).padStart(2, '0')}
                </span>
              </div>

              <span
                className={`font-mono-tabular inline-flex items-center gap-1 text-[11.5px] ${
                  activeBuilder.waitlist ? 'text-[#F59E0B]' : 'text-[#34D399]'
                }`}
              >
                {activeBuilder.waitlist ? (
                  <Clock className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                )}
                {activeBuilder.availability}
              </span>
            </div>

            {/* Identity + Proof Score + CTA */}
            <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] px-5 py-5 sm:flex-row sm:flex-nowrap sm:items-start sm:px-7">
              <div className="min-w-0 flex-1">
                <h3 className="text-[22px] font-semibold tracking-[-0.025em] text-[#FAFAFA] sm:text-[24px]">
                  {activeBuilder.name}
                </h3>
                <p className="mt-1 truncate text-[13.5px] text-[#A1A1AA]">
                  {activeBuilder.domain} · {activeBuilder.location}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <div className="text-right">
                  <div className="font-mono-tabular text-[20px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                    ${activeBuilder.rate}
                    <span className="text-[12px] font-normal text-[#71717A]">
                      /hr
                    </span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[#34D399]">
                    {activeScore}/100 avg
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectBuilder(activeBuilder)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 border border-[#FAFAFA] bg-[#FAFAFA] px-3.5 text-[13px] font-semibold whitespace-nowrap text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
                >
                  Inspect profile
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Always-Mounted Cross-Fade Evidence Breakdown (Zero Blank Flash) */}
            <div className="px-5 py-5 sm:px-7">
              <div className="grid">
                {displayedBuilders.map((builder, idx) => {
                  const isActive = idx === activeIndex;
                  const rows: Array<{
                    key: 'domain' | 'direction' | 'verification';
                    label: string;
                    score: number;
                    delta: number;
                    note: string;
                  }> = [
                    {
                      key: 'domain',
                      label: 'Industry Fit',
                      score: builder.scores.domain,
                      delta: builder.scores.domain - cohortAverage.domain,
                      note: builder.evidenceNotes.domain,
                    },
                    {
                      key: 'direction',
                      label: 'Architecture',
                      score: builder.scores.direction,
                      delta: builder.scores.direction - cohortAverage.direction,
                      note: builder.evidenceNotes.direction,
                    },
                    {
                      key: 'verification',
                      label: 'Verification',
                      score: builder.scores.verification,
                      delta:
                        builder.scores.verification - cohortAverage.verification,
                      note: builder.evidenceNotes.verification,
                    },
                  ];

                  return (
                    <div
                      key={builder.id}
                      aria-hidden={!isActive}
                      className="col-start-1 row-start-1 space-y-3.5"
                      style={{
                        opacity: isActive ? 1 : 0,
                        transform: isActive
                          ? 'translate3d(0, 0, 0)'
                          : 'translate3d(0, 5px, 0)',
                        pointerEvents: isActive ? 'auto' : 'none',
                        transition: prefersReducedMotion
                          ? 'none'
                          : isActive
                          ? 'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1) 45ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1) 45ms'
                          : 'opacity 100ms ease-out, transform 100ms ease-out',
                      }}
                    >
                      {rows.map((row) => (
                        <div key={row.key} className="space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                              {row.label}
                            </span>
                            <div className="font-mono-tabular flex items-center gap-2 text-[12px]">
                              <span
                                className={
                                  row.delta > 0
                                    ? 'text-[#34D399]'
                                    : 'text-[#71717A]'
                                }
                              >
                                {row.delta > 0 ? `+${row.delta}` : row.delta} vs
                                avg
                              </span>
                              <span className="font-semibold text-[#FAFAFA]">
                                {row.score}
                                <span className="font-normal text-[#71717A]">
                                  /100
                                </span>
                              </span>
                            </div>
                          </div>

                          <div className="relative h-1 w-full overflow-hidden bg-white/[0.08]">
                            <div
                              className={`h-full origin-left ${
                                row.key === 'verification'
                                  ? 'bg-[#34D399]'
                                  : 'bg-[#FAFAFA]'
                              }`}
                              style={{
                                transform: `scaleX(${Math.max(
                                  0,
                                  Math.min(1, row.score / 100)
                                )})`,
                                transition: prefersReducedMotion
                                  ? 'none'
                                  : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            />
                          </div>

                          <p className="text-[12.5px] leading-snug text-[#A1A1AA]">
                            {row.note}
                          </p>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Clockwise Quick Selector + Latest Launch */}
          <div className="border-t border-white/[0.08] bg-[#09090B]/60">
            {!compact && (
              <div
                role="tablist"
                aria-label="Select radar target builder"
                className="flex flex-wrap gap-1.5 border-b border-white/[0.06] px-5 py-3 sm:px-7"
              >
                {displayedBuilders.map((builder, idx) => {
                  const isSelected = idx === activeIndex;
                  return (
                    <button
                      key={builder.id}
                      id={`radar-btn-${builder.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      tabIndex={isSelected ? 0 : -1}
                      onClick={() => selectBuilder(builder.id)}
                      onKeyDown={(e) => handleStepKeyDown(e, idx, false)}
                      className={`font-mono-tabular inline-flex h-8 items-center border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                        isSelected
                          ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B]'
                          : 'border-white/[0.1] bg-[#0D0D10] text-[#A1A1AA] hover:border-white/[0.26] hover:text-[#FAFAFA]'
                      }`}
                    >
                      #{builder.berth} {builder.name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5 px-5 py-4 sm:px-7">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#FAFAFA]">
                    <GitBranch
                      className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]"
                      aria-hidden="true"
                    />
                    {activeBuilder.latestLaunch.name}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#71717A]">
                    {activeBuilder.stackSummary}
                  </span>
                </div>
                <code className="font-mono-tabular max-w-full truncate text-[11.5px] text-[#34D399]">
                  {activeBuilder.latestLaunch.repo}
                </code>
              </div>
              <p className="text-[12.5px] leading-snug text-[#A1A1AA]">
                {activeBuilder.latestLaunch.summary}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
