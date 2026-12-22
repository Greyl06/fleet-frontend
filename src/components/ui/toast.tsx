import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CheckCircle2, XCircle, AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { prefersReducedMotion } from '@/lib/motion';

// ─── Types ─────────────────────────────────────────────────────────────────────

export type ToastType = 'success' | 'error' | 'warning';

export interface ToastAction {
  /** Short verb, e.g. "Undo". */
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** One inline button. Toasts with an action stay up longer so it can be reached. */
  action?: ToastAction;
}

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
  action?: ToastAction;
  /** If true the toast is playing its exit. */
  dismissing?: boolean;
}

/** Only stable functions: showing a toast never re-renders the components that use this. */
interface ToastContextValue {
  showToast: (message: string, type?: ToastType, options?: ToastOptions) => void;
  success: (message: string, options?: ToastOptions) => void;
  error: (message: string, options?: ToastOptions) => void;
  warning: (message: string, options?: ToastOptions) => void;
  dismiss: (id: string) => void;
}

// ─── Context ───────────────────────────────────────────────────────────────────

const ToastContext = createContext<ToastContextValue | null>(null);

// Auto-dismiss durations (ms). Error = 0 means never auto-dismiss.
const AUTO_DISMISS: Record<ToastType, number> = {
  success: 4000,
  warning: 6000,
  error: 0, // manual dismiss only
};

// Minimum time an action toast stays up, so keyboard and slower users can reach the button.
const ACTION_MIN_DURATION = 8000;

// Matches the 200ms exit transition in index.css (.toast[data-dismissing]).
const EXIT_DURATION = 200;

interface Timer {
  handle: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}

// ─── Provider ──────────────────────────────────────────────────────────────────

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  // Auto-dismiss timers, pausable while the user hovers or focuses a toast.
  const timers = useRef<Map<string, Timer>>(new Map());
  const exitTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const clearTimer = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer?.handle) clearTimeout(timer.handle);
    timers.current.delete(id);
  }, []);

  const beginDismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      if (prefersReducedMotion()) {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
        return;
      }
      setToasts((prev) =>
        prev.map((toast) => (toast.id === id ? { ...toast, dismissing: true } : toast)),
      );
      const handle = setTimeout(() => {
        exitTimers.current.delete(handle);
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
      }, EXIT_DURATION);
      exitTimers.current.add(handle);
    },
    [clearTimer],
  );

  const startTimer = useCallback(
    (id: string, ms: number) => {
      const handle = setTimeout(() => beginDismiss(id), ms);
      timers.current.set(id, { handle, remaining: ms, startedAt: Date.now() });
    },
    [beginDismiss],
  );

  const pause = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (!timer?.handle) return;
    clearTimeout(timer.handle);
    timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
    timer.handle = null;
  }, []);

  const resume = useCallback(
    (id: string) => {
      const timer = timers.current.get(id);
      if (!timer || timer.handle) return;
      // Give the reader a moment after the pointer leaves.
      startTimer(id, Math.max(timer.remaining, 1500));
    },
    [startTimer],
  );

  const showToast = useCallback(
    (message: string, type: ToastType = 'success', options?: ToastOptions) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, message, action: options?.action }]);
      const base = AUTO_DISMISS[type];
      const delay = base > 0 && options?.action ? Math.max(base, ACTION_MIN_DURATION) : base;
      if (delay > 0) startTimer(id, delay);
    },
    [startTimer],
  );

  const success = useCallback(
    (msg: string, options?: ToastOptions) => showToast(msg, 'success', options),
    [showToast],
  );
  const error = useCallback(
    (msg: string, options?: ToastOptions) => showToast(msg, 'error', options),
    [showToast],
  );
  const warning = useCallback(
    (msg: string, options?: ToastOptions) => showToast(msg, 'warning', options),
    [showToast],
  );
  const dismiss = useCallback((id: string) => beginDismiss(id), [beginDismiss]);

  // Cleanup all timers on unmount
  useEffect(() => {
    const map = timers.current;
    const exits = exitTimers.current;
    return () => {
      map.forEach((timer) => timer.handle && clearTimeout(timer.handle));
      exits.forEach(clearTimeout);
    };
  }, []);

  const value = useMemo(
    () => ({ showToast, success, error, warning, dismiss }),
    [showToast, success, error, warning, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} dismiss={dismiss} pause={pause} resume={resume} />
    </ToastContext.Provider>
  );
}

// ─── Hook ──────────────────────────────────────────────────────────────────────

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

// ─── UI Config per type ────────────────────────────────────────────────────────

const CONFIG: Record<
  ToastType,
  { icon: React.ComponentType<{ className?: string }>; accent: string; iconClass: string }
> = {
  success: { icon: CheckCircle2, accent: 'bg-success', iconClass: 'text-success' },
  error: { icon: XCircle, accent: 'bg-destructive', iconClass: 'text-destructive' },
  warning: { icon: AlertTriangle, accent: 'bg-warning', iconClass: 'text-warning' },
};

// ─── Toast Container ───────────────────────────────────────────────────────────

function ToastContainer({
  toasts,
  dismiss,
  pause,
  resume,
}: {
  toasts: Toast[];
  dismiss: (id: string) => void;
  pause: (id: string) => void;
  resume: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <section
      aria-label="Notifications"
      className="fixed top-4 right-4 sm:top-5 sm:right-5 z-[10000] flex flex-col pointer-events-none"
      style={{ maxWidth: '26rem', width: 'calc(100vw - 2rem)' }}
    >
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onDismiss={dismiss}
          onPause={pause}
          onResume={resume}
        />
      ))}
    </section>
  );
}

// ─── Individual Toast Item ─────────────────────────────────────────────────────

function ToastItem({
  toast,
  onDismiss,
  onPause,
  onResume,
}: {
  toast: Toast;
  onDismiss: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
}) {
  const { icon: Icon, accent, iconClass } = CONFIG[toast.type];
  const isError = toast.type === 'error';
  // Enter with a transition (interruptible), not keyframes: flip data-mounted after first paint.
  const [mounted, setMounted] = useState(() => prefersReducedMotion());
  useEffect(() => {
    if (mounted) return;
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, [mounted]);

  return (
    <div className="toast-row" data-dismissing={toast.dismissing ? 'true' : 'false'}>
      <div className="toast-clip">
        <div
          // Errors interrupt; confirmations wait their turn.
          role={isError ? 'alert' : 'status'}
          aria-live={isError ? 'assertive' : 'polite'}
          aria-atomic="true"
          data-mounted={mounted ? 'true' : 'false'}
          data-dismissing={toast.dismissing ? 'true' : 'false'}
          onPointerEnter={() => onPause(toast.id)}
          onPointerLeave={() => onResume(toast.id)}
          onFocus={() => onPause(toast.id)}
          onBlur={() => onResume(toast.id)}
          className="toast pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl border border-border bg-card/95 px-4 py-3.5 text-card-foreground shadow-xl backdrop-blur-sm"
        >
          <span
            aria-hidden="true"
            className={cn('absolute left-0 top-3 bottom-3 w-1 rounded-r-full', accent)}
          />
          <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconClass)} aria-hidden="true" />
          <p className="flex-1 text-sm leading-snug text-foreground font-medium pr-1">
            {toast.message}
          </p>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick();
                onDismiss(toast.id);
              }}
              className="-my-1 inline-flex h-7 shrink-0 items-center rounded-lg px-2.5 text-sm font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="-mr-1.5 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
