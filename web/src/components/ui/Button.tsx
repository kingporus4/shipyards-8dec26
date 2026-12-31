import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from './cn.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ok';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[12.5px]',
  md: 'h-9 px-3.5 text-[13px]',
  lg: 'h-10 px-4 text-[13.5px]',
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-fg text-ink shadow-[inset_0_-1px_0_rgb(0_0_0/0.14)] hover:bg-white disabled:border disabled:border-line disabled:bg-overlay disabled:text-fg-muted disabled:shadow-none',
  secondary:
    'border border-line bg-white/[0.03] text-fg hover:border-line-strong hover:bg-white/[0.06] disabled:border-line disabled:bg-surface disabled:text-fg-subtle',
  ghost: 'text-fg-muted hover:bg-white/[0.05] hover:text-fg disabled:text-fg-subtle',
  danger:
    'border border-danger/30 bg-danger/10 text-danger hover:border-danger/50 hover:bg-danger/15 disabled:border-line disabled:bg-overlay disabled:text-fg-muted',
  ok: 'bg-ok-strong text-ok-ink shadow-[inset_0_-1px_0_rgb(0_0_0/0.18)] hover:bg-ok-strong-hover disabled:border disabled:border-line-strong disabled:bg-overlay disabled:text-fg-muted disabled:shadow-none',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  ref?: Ref<HTMLButtonElement>;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  ref,
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(BASE, SIZES[size], VARIANTS[variant], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        icon && <span className="inline-flex shrink-0 items-center [&>svg]:size-3.5">{icon}</span>
      )}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-[5px] text-fg-muted transition-colors hover:bg-white/[0.06] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-40',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
