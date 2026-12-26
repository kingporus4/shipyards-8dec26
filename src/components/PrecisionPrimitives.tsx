import { useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';

export const PRECISION_EASE = [0.16, 1, 0.3, 1] as const;

export const PRECISION_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 36,
  mass: 0.7,
};

interface AnimatedCounterProps {
  value: number;
  prefix?: string;
  suffix?: string;
  format?: (val: number) => string;
  className?: string;
}

/**
 * Smooth spring-interpolated tabular numeric readout for live metrics,
 * completion percentages, and escrow settlement figures.
 */
export function AnimatedCounter({
  value,
  prefix = '',
  suffix = '',
  format,
  className = '',
}: AnimatedCounterProps) {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState<number>(value);
  const currentRef = useRef<number>(value);

  useEffect(() => {
    if (prefersReducedMotion) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }

    const controls = animate(currentRef.current, value, {
      duration: 0.55,
      ease: PRECISION_EASE,
      onUpdate: (latest) => {
        const rounded = Math.round(latest);
        if (rounded !== currentRef.current) {
          currentRef.current = rounded;
          setDisplay(rounded);
        }
      },
      onComplete: () => {
        currentRef.current = value;
        setDisplay(value);
      },
    });

    return () => controls.stop();
  }, [value, prefersReducedMotion]);

  const formatted = format ? format(display) : display.toLocaleString();

  return (
    <span className={`font-mono-tabular ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

interface PrecisionProgressBarProps {
  pct: number;
  tone?: 'pearl' | 'emerald' | 'amber';
  heightClass?: string;
  widthClass?: string;
  className?: string;
}

/**
 * GPU-accelerated horizontal scaleX hairline progress bar with optional shimmer
 * on verified emerald completion.
 */
export function PrecisionProgressBar({
  pct,
  tone = 'pearl',
  heightClass = 'h-[2px]',
  widthClass = 'w-full',
  className = '',
}: PrecisionProgressBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, pct));

  const fillClass =
    tone === 'emerald'
      ? 'bg-[#34D399]'
      : tone === 'amber'
      ? 'bg-[#F59E0B]'
      : 'bg-[#FAFAFA]';

  return (
    <div
      className={`relative overflow-hidden bg-white/[0.08] ${widthClass} ${heightClass} ${className}`}
    >
      <motion.div
        initial={prefersReducedMotion ? false : { scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { duration: 0.5, ease: PRECISION_EASE }
        }
        style={{ transformOrigin: 'left center' }}
        className={`h-full w-full ${fillClass}`}
      />
      {tone === 'emerald' && clamped === 100 && !prefersReducedMotion && (
        <span
          aria-hidden="true"
          className="signal-shimmer pointer-events-none absolute inset-0"
        />
      )}
    </div>
  );
}

interface CaliperFrameProps {
  className?: string;
  tone?: 'neutral' | 'emerald';
}

/**
 * Signature ShipYards architectural corner registration hairlines (6px ticks).
 * Subtle precision craft without loud borders or thick accent bars.
 */
export function CaliperFrame({
  className = '',
  tone = 'neutral',
}: CaliperFrameProps) {
  const color =
    tone === 'emerald' ? 'border-[#34D399]/60' : 'border-white/[0.34]';

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-10 ${className}`}
    >
      <span className={`absolute top-0 left-0 h-2 w-2 border-t border-l ${color}`} />
      <span className={`absolute top-0 right-0 h-2 w-2 border-t border-r ${color}`} />
      <span className={`absolute bottom-0 left-0 h-2 w-2 border-b border-l ${color}`} />
      <span className={`absolute right-0 bottom-0 h-2 w-2 border-r border-b ${color}`} />
    </span>
  );
}

interface SpotlightSurfaceProps {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
}

/**
 * Restrained anodized spotlight surface that reacts smoothly to pointer motion
 * using GPU radial-gradient mask tracking. Zero neon glow, zero layout thrash.
 */
export function SpotlightSurface({
  children,
  className = '',
  intensity = 0.055,
}: SpotlightSurfaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const mouseX = useMotionValue(-300);
  const mouseY = useMotionValue(-300);
  const springX = useSpring(mouseX, { stiffness: 320, damping: 32 });
  const springY = useSpring(mouseY, { stiffness: 320, damping: 32 });
  const opacity = useMotionValue(0);
  const springOpacity = useSpring(opacity, { stiffness: 260, damping: 28 });

  const background = useMotionTemplate`radial-gradient(280px circle at ${springX}px ${springY}px, rgba(255,255,255,${intensity}), transparent 72%)`;

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (prefersReducedMotion || e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
    opacity.set(1);
  }

  function handlePointerLeave() {
    opacity.set(0);
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative overflow-hidden ${className}`}
    >
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          style={{ background, opacity: springOpacity }}
          className="pointer-events-none absolute inset-0 z-0"
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

/**
 * Ultra-subtle anodized studio grid and film-grain backdrop layered behind
 * authenticated workspaces to unify brand craft with the landing experience.
 */
export function ArchitecturalBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="studio-grid-bg absolute inset-0" />
      <div className="bg-noise-grain absolute inset-0" />
      <div className="absolute -top-48 left-1/2 h-[420px] w-[980px] -translate-x-1/2 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.035),transparent_70%)]" />
    </div>
  );
}
