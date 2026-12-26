import { cn } from './cn.ts';
import { initials } from '../../lib/format.ts';

export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizes = {
    sm: 'size-6 rounded-[4px] text-[10px]',
    md: 'size-8 rounded-[5px] text-[11px]',
    lg: 'size-10 rounded-[6px] text-[13px]',
  } as const;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center border border-line-strong bg-white/[0.05] font-mono font-medium tracking-wide text-fg',
        sizes[size],
        className
      )}
    >
      {initials(name)}
    </span>
  );
}
