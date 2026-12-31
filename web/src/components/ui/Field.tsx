import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './cn.ts';

const CONTROL =
  'w-full rounded-[5px] border bg-ink/70 text-fg transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-fg/35 focus:outline-none focus:ring-2 focus:ring-fg/[0.08] disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger/45 aria-[invalid=true]:focus:border-danger/60 aria-[invalid=true]:focus:ring-danger/10';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref
) {
  return <input ref={ref} className={cn(CONTROL, 'h-9 border-line px-3 text-[13px]', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 3, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        rows={rows}
        className={cn(CONTROL, 'min-h-[76px] resize-y border-line px-3 py-2 text-[13px] leading-relaxed', className)}
        {...rest}
      />
    );
  }
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref
) {
  return (
    <div className={cn('relative', className)}>
      <select
        ref={ref}
        className={cn(CONTROL, 'h-9 appearance-none border-line pl-3 pr-8 text-[13px]')}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle"
        aria-hidden="true"
      />
    </div>
  );
});

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  hintPlacement?: 'inline' | 'below';
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  hint,
  hintPlacement = 'inline',
  error,
  optional,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className={cn('flex items-baseline justify-between gap-2', hintPlacement === 'below' && 'flex-col gap-0.5')}>
        <label htmlFor={htmlFor} className="whitespace-nowrap text-[12.5px] font-medium text-fg">
          {label}
          {optional && <span className="ml-1.5 whitespace-nowrap font-normal text-fg-subtle">optional</span>}
        </label>
        {hint && !error && (
          <span className={cn('text-[11.5px] text-fg-subtle', hintPlacement === 'below' && 'whitespace-nowrap')}>
            {hint}
          </span>
        )}
      </div>
      {children}
      {error && (
        <p role="alert" className="text-[12px] leading-snug text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Stable id pair for a field so inputs and their error text stay linked. */
export function useFieldIds(prefix: string): { id: string; errorId: string } {
  const uid = useId();
  return { id: `${prefix}-${uid}`, errorId: `${prefix}-${uid}-error` };
}
