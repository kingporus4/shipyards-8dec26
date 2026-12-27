import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
  meta?: string;
}

interface ToastApi {
  push(tone: ToastTone, title: string, description?: string, meta?: string): void;
  success(title: string, description?: string): void;
  error(title: string, description?: string, meta?: string): void;
  info(title: string, description?: string): void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (tone: ToastTone, title: string, description?: string, meta?: string) => {
      const id = ++seq.current;
      setToasts((list) => [...list.slice(-3), { id, tone, title, description, meta }]);
      window.setTimeout(() => dismiss(id), tone === 'error' ? 9000 : 5500);
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      push,
      success: (title, description) => push('success', title, description),
      error: (title, description, meta) => push('error', title, description, meta),
      info: (title, description) => push('info', title, description),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex flex-col items-stretch gap-2 p-4 sm:inset-x-auto sm:right-0 sm:w-[390px]"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

const TONE_STYLES: Record<ToastTone, { bar: string; icon: string; Icon: typeof Info }> = {
  success: { bar: 'bg-ok', icon: 'text-ok', Icon: CheckCircle2 },
  error: { bar: 'bg-danger', icon: 'text-danger', Icon: AlertTriangle },
  info: { bar: 'bg-fg-muted', icon: 'text-fg-muted', Icon: Info },
};

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const style = TONE_STYLES[toast.tone];
  const Icon = style.Icon;
  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className="pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-lg border border-line-strong bg-raised px-4 py-3 pr-10 shadow-2xl shadow-black/50 surface-sheen animate-fade-up"
    >
      <span className={`absolute inset-y-0 left-0 w-[3px] ${style.bar}`} aria-hidden="true" />
      <Icon className={`mt-0.5 size-4 shrink-0 ${style.icon}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug text-fg">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 break-words text-[12.5px] leading-relaxed text-fg-muted">{toast.description}</p>
        )}
        {toast.meta && <p className="mt-1 font-mono text-[11px] text-fg-subtle">{toast.meta}</p>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="absolute right-2 top-2 inline-flex size-6 items-center justify-center rounded-[4px] text-fg-subtle transition-colors hover:bg-white/[0.06] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}
