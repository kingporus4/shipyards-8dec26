import { useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type HTMLMotionProps,
} from 'motion/react';
import { calculateMagneticOffset } from '../utils/shipyardsLogic';

interface MagneticButtonProps extends HTMLMotionProps<'button'> {
  strength?: number;
  maxOffset?: number;
}

const MAGNETIC_SPRING = { stiffness: 360, damping: 24, mass: 0.35 };

export function MagneticButton({
  strength = 0.22,
  maxOffset = 4,
  disabled,
  onPointerMove,
  onPointerLeave,
  onPointerCancel,
  onBlur,
  style,
  children,
  ...rest
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const springX = useSpring(rawX, MAGNETIC_SPRING);
  const springY = useSpring(rawY, MAGNETIC_SPRING);

  function reset() {
    rawX.set(0);
    rawY.set(0);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!prefersReducedMotion && !disabled && e.pointerType !== 'touch' && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const offset = calculateMagneticOffset(
        e.clientX,
        e.clientY,
        rect,
        maxOffset,
        strength
      );
      rawX.set(offset.x);
      rawY.set(offset.y);
    }
    onPointerMove?.(e);
  }

  function handlePointerLeave(e: React.PointerEvent<HTMLButtonElement>) {
    reset();
    onPointerLeave?.(e);
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLButtonElement>) {
    reset();
    onPointerCancel?.(e);
  }

  function handleBlur(e: React.FocusEvent<HTMLButtonElement>) {
    reset();
    onBlur?.(e);
  }

  return (
    <motion.button
      ref={ref}
      disabled={disabled}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
      onBlur={handleBlur}
      whileTap={prefersReducedMotion || disabled ? undefined : { scale: 0.985 }}
      style={{
        ...style,
        x: prefersReducedMotion ? 0 : springX,
        y: prefersReducedMotion ? 0 : springY,
      }}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
