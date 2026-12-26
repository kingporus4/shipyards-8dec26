import { cn } from './cn.ts';

/** ShipYards keel mark — the hull-and-keel glyph carried over from the prototype. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={cn('size-5', className)}>
      <path
        d="M4 15.5L12 19L20 15.5M6.5 11.5L12 4L17.5 11.5H6.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
