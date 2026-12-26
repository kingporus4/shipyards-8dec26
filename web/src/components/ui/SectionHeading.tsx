import type { ReactNode } from 'react';
import { cn } from './cn.ts';

export function SectionHeading({
  children,
  action,
  className,
  as: As = 'h3',
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  as?: 'h2' | 'h3' | 'h4';
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <As className="mono-label text-fg-subtle">{children}</As>
      {action && <div className="flex items-center gap-1">{action}</div>}
    </div>
  );
}
