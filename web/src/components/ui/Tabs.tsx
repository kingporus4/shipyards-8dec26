import { useRef } from 'react';
import { cn } from './cn.ts';
import type { Tone } from '../../lib/describe.ts';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  countTone?: Tone;
}

interface TabsProps<T extends string> {
  label: string;
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange(id: T): void;
}

const COUNT_TONE: Record<Tone, string> = {
  neutral: 'bg-white/[0.07] text-fg-muted',
  ok: 'bg-ok/15 text-ok',
  warn: 'bg-warn/15 text-warn',
  danger: 'bg-danger/15 text-danger',
};

export function Tabs<T extends string>({ label, items, value, onChange }: TabsProps<T>) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function move(from: T, delta: number) {
    const idx = items.findIndex((it) => it.id === from);
    if (idx < 0) return;
    const next = items[(idx + delta + items.length) % items.length]!;
    onChange(next.id);
    refs.current[next.id]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className="flex items-center gap-0.5 overflow-x-auto border-b border-line">
      {items.map((it) => {
        const active = it.id === value;
        return (
          <button
            key={it.id}
            ref={(el) => {
              refs.current[it.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(it.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                move(it.id, 1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                move(it.id, -1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                move(it.id, -(items.length - 1));
              } else if (e.key === 'End') {
                e.preventDefault();
                move(it.id, items.length - 1);
              }
            }}
            className={cn(
              'relative -mb-px inline-flex h-10 shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-1.5 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:gap-2 sm:px-3 sm:text-[13px]',
              active ? 'border-fg text-fg' : 'border-transparent text-fg-muted hover:text-fg'
            )}
          >
            {it.label}
            {typeof it.count === 'number' && it.count > 0 && (
              <span
                className={cn(
                  'tabular rounded-full px-1.5 py-px font-mono text-[10.5px] font-medium leading-4',
                  COUNT_TONE[it.countTone ?? 'neutral']
                )}
              >
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
