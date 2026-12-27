import type { ReactNode } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { cn } from './cn.ts';
import { errorTitle } from '../../lib/describe.ts';
import type { ApiError } from '../../lib/api.ts';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-[5px] bg-white/[0.06]', className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden="true" className={cn('size-4 animate-spin', className)} />;
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 px-1 py-6 text-[12.5px] text-fg-muted">
      <Spinner className="size-3.5" />
      {label}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex animate-fade-up flex-col items-center justify-center rounded-lg border border-dashed border-line-strong/80 bg-white/[0.015] px-6 py-12 text-center',
        className
      )}
    >
      <div className="mb-4 flex size-10 items-center justify-center rounded-[8px] border border-line bg-white/[0.03] text-fg-muted [&>svg]:size-[18px]">
        {icon}
      </div>
      <h3 className="text-[14.5px] font-semibold tracking-[-0.01em] text-fg">{title}</h3>
      <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: ApiError;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn('flex items-start gap-3 rounded-lg border border-danger/25 bg-danger/[0.06] px-4 py-3.5', className)}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-fg">{errorTitle(error)}</p>
        <p className="mt-0.5 break-words text-[12.5px] leading-relaxed text-fg-muted">
          {error.message}
          <span className="ml-1.5 font-mono text-[11px] text-fg-subtle">{error.code}</span>
          {error.requestId ? <span className="ml-1.5 font-mono text-[11px] text-fg-subtle">ref {error.requestId.slice(0, 8)}</span> : null}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 inline-flex items-center gap-1.5 rounded-[4px] text-[12.5px] font-medium text-fg underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Try again
            <RefreshCw className="size-3" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function InlineNotice({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: 'neutral' | 'warn' | 'danger' | 'ok';
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: 'border-line bg-white/[0.025] text-fg-muted',
    warn: 'border-warn/25 bg-warn/[0.07] text-fg',
    danger: 'border-danger/25 bg-danger/[0.07] text-fg',
    ok: 'border-ok/25 bg-ok/[0.07] text-fg',
  };
  const iconTone: Record<string, string> = {
    neutral: 'text-fg-muted',
    warn: 'text-warn',
    danger: 'text-danger',
    ok: 'text-ok',
  };
  return (
    <div className={cn('flex items-start gap-2.5 rounded-[6px] border px-3 py-2.5 text-[12.5px] leading-relaxed', tones[tone], className)}>
      {icon && <span className={cn('mt-0.5 shrink-0 [&>svg]:size-4', iconTone[tone])}>{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
