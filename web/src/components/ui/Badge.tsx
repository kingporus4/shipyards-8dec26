import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from './cn.ts';
import type { Tone } from '../../lib/describe.ts';
import type { DeliverableStatus, MomentumTone } from '../../lib/types.ts';

const DOT: Record<Tone, string> = {
  neutral: 'bg-fg-subtle',
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

export function Dot({ tone = 'neutral', pulse = false, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-1.5 shrink-0 rounded-full', DOT[tone], pulse && 'animate-pulse', className)}
    />
  );
}

const CHIP_TONE: Record<Tone, string> = {
  neutral: 'border-line bg-white/[0.03] text-fg-muted',
  ok: 'border-ok/25 bg-ok/10 text-ok',
  warn: 'border-warn/25 bg-warn/10 text-warn',
  danger: 'border-danger/25 bg-danger/10 text-danger',
};

export function Chip({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase leading-4 tracking-[0.1em] whitespace-nowrap [&>svg]:size-3',
        CHIP_TONE[tone],
        className
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const STATUS_STYLE: Record<DeliverableStatus, { cls: string; tone: Tone }> = {
  scoped: { cls: 'border-line bg-white/[0.03] text-fg-muted', tone: 'neutral' },
  executing: { cls: 'border-warn/25 bg-warn/10 text-warn', tone: 'warn' },
  checks_passing: { cls: 'border-warn/35 bg-warn/10 text-warn', tone: 'warn' },
  verified: { cls: 'border-ok/45 bg-ok/15 text-ok', tone: 'ok' },
};

export function StatusBadge({ status, label, className }: { status: DeliverableStatus; label: string; className?: string }) {
  const style = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-4',
        style.cls,
        className
      )}
    >
      {status === 'verified' ? (
        <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
      ) : (
        <Dot tone={style.tone} pulse={status === 'executing'} />
      )}
      {label}
    </span>
  );
}

const MOMENTUM_TONE: Record<MomentumTone, Tone> = {
  emerald: 'ok',
  amber: 'warn',
  neutral: 'neutral',
};

export function ReadinessChip({ label, tone, className }: { label: string; tone: MomentumTone; className?: string }) {
  const mapped = MOMENTUM_TONE[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-4',
        CHIP_TONE[mapped],
        className
      )}
    >
      <Dot tone={mapped} />
      {label}
    </span>
  );
}
