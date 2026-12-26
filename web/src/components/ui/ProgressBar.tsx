import { cn } from './cn.ts';
import type { Tone } from '../../lib/describe.ts';

const BAR: Record<Tone, string> = {
  neutral: 'bg-fg/70',
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

export function ProgressBar({
  value,
  tone = 'neutral',
  shimmer = false,
  className,
}: {
  value: number;
  tone?: Tone;
  shimmer?: boolean;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn('relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500 ease-out', BAR[tone])}
        style={{ width: `${pct}%` }}
      />
      {shimmer && pct >= 100 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      )}
    </div>
  );
}
