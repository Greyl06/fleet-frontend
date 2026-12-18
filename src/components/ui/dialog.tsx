import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

// Global counter to track active modals for body scroll lock
let activeModalCount = 0;
// Open dialogs, innermost last: only the top one reacts to Escape and traps focus.
const openDialogStack: string[] = [];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DialogTitleIdContext = React.createContext<string | undefined>(undefined);

export interface DialogProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  children: React.ReactNode;
  className?: string;
  showCloseButton?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
}

export function Dialog({
  open,
  onOpenChange,
  onClose,
  children,
  className,
  showCloseButton = true,
  closeOnBackdropClick = true,
  closeOnEscape = true,
}: DialogProps) {
  const dialogId = React.useId();
  const titleId = `${dialogId}-title`;
  const cardRef = React.useRef<HTMLDivElement>(null);
  const handleClose = React.useCallback(() => {
    if (onClose) onClose();
    if (onOpenChange) onOpenChange(false);
  }, [onClose, onOpenChange]);
  // Read the latest close handler from the key listener without re-registering it.
  const closeRef = React.useRef(handleClose);
  closeRef.current = handleClose;
  const closeOnEscapeRef = React.useRef(closeOnEscape);
  closeOnEscapeRef.current = closeOnEscape;

  // Scroll lock, stacking, initial focus and focus restore.
  React.useEffect(() => {
    if (!open) return;

    activeModalCount++;
    if (activeModalCount === 1 && typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }
    openDialogStack.push(dialogId);
    const previouslyFocused =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

    // Focus the first field or button in the content (not the corner close button).
    const focusTimer = window.setTimeout(() => {
      const card = cardRef.current;
      if (!card || card.contains(document.activeElement)) return;
      const target =
        card.querySelector<HTMLElement>('[autofocus]') ??
        Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE)).find(
          (el) => !el.hasAttribute('data-dialog-close'),
        ) ??
        card;
      target.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (openDialogStack[openDialogStack.length - 1] !== dialogId) return;
      if (e.key === 'Escape' && closeOnEscapeRef.current && !e.defaultPrevented) {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !cardRef.current) return;
      const focusable = Array.from(cardRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        e.preventDefault();
        cardRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !cardRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !cardRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      activeModalCount = Math.max(0, activeModalCount - 1);
      if (activeModalCount === 0 && typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
      const index = openDialogStack.lastIndexOf(dialogId);
      if (index !== -1) openDialogStack.splice(index, 1);
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, [open, dialogId]);

  if (!open) return null;

  const content = (
    <div className="fixed inset-0 z-[9999] overflow-y-auto" role="presentation">
      {/* Standardized Dark Tint Backdrop with Blur Effect */}
      <div
        className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm transition-opacity animate-fade-in"
        onClick={closeOnBackdropClick ? handleClose : undefined}
        aria-hidden="true"
      />

      {/* Centering Wrapper for guaranteed vertical & horizontal centering without clipping */}
      <div className="flex min-h-full items-center justify-center p-3 sm:p-4 md:p-6 text-center pointer-events-none">
        {/* Modal Dialog Card */}
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn(
            'relative w-full max-w-lg rounded-2xl border border-border bg-card p-5 sm:p-6 md:p-7 shadow-2xl text-card-foreground text-left pointer-events-auto z-10',
            'animate-fade-in focus:outline-none my-auto max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100vh-4rem)] overflow-y-auto overscroll-contain',
            className,
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {showCloseButton && (
            <button
              type="button"
              data-dialog-close
              onClick={handleClose}
              className="absolute right-3.5 top-3.5 sm:right-4 sm:top-4 rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <DialogTitleIdContext.Provider value={titleId}>{children}</DialogTitleIdContext.Provider>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(content, document.body);
  }
  return content;
}

export const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex flex-col space-y-1.5 text-left mb-4 sm:mb-5 pr-6 sm:pr-8', className)}
    {...props}
  />
);
DialogHeader.displayName = 'DialogHeader';

export const DialogTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, id, ...props }, ref) => {
  // Names the surrounding dialog for screen readers (aria-labelledby).
  const titleId = React.useContext(DialogTitleIdContext);
  return (
    <h2
      ref={ref}
      id={id ?? titleId}
      className={cn(
        'text-lg sm:text-xl font-bold leading-snug tracking-tight text-foreground break-words',
        className,
      )}
      {...props}
    />
  );
});
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn('text-xs sm:text-sm text-muted-foreground leading-relaxed', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';

export const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 sm:pt-5 border-t border-border/50 mt-4 [&>button]:w-full [&>button]:sm:w-auto',
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';
