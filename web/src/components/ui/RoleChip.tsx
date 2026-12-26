import { cn } from './cn.ts';
import type { OrgRole } from '../../lib/types.ts';

const STYLE: Record<OrgRole, string> = {
  owner: 'border-fg/25 bg-white/[0.06] text-fg',
  admin: 'border-line-strong bg-white/[0.04] text-fg',
  supervisor: 'border-line bg-white/[0.03] text-fg-muted',
  builder: 'border-line bg-white/[0.03] text-fg-muted',
  reviewer: 'border-line bg-transparent text-fg-subtle',
};

export function RoleChip({ role, className }: { role: OrgRole; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase leading-4 tracking-[0.1em]',
        STYLE[role],
        className
      )}
    >
      {role}
    </span>
  );
}
