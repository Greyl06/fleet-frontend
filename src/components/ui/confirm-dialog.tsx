import * as React from 'react';
import { Trash2, Lock, Info, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogTitle } from './dialog';
import { Button } from './button';

export type ConfirmVariant = 'destructive' | 'warning' | 'info' | 'primary' | 'success';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
  icon?: React.ComponentType<{ className?: string }>;
  isLoading?: boolean;
  children?: React.ReactNode;
  badge?: React.ReactNode;
  confirmDisabled?: boolean;
  className?: string;
  closeOnBackdropClick?: boolean;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  onCancel,
  title,
  description,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'destructive',
  icon: CustomIcon,
  isLoading = false,
  children,
  badge,
  confirmDisabled = false,
  className,
  closeOnBackdropClick = true,
}: ConfirmDialogProps) {
  const handleClose = () => {
    if (isLoading) return;
    if (onCancel) onCancel();
    if (onOpenChange) onOpenChange(false);
  };

  const handleConfirm = async (e: React.MouseEvent) => {
    e.preventDefault();
    await onConfirm();
  };

  // Icon chip + confirm button per intent; colours come from tokens (AA in both themes).
  const variantMap = {
    destructive: {
      defaultIcon: Trash2,
      iconWrapper: 'bg-destructive/10 text-destructive border-destructive/25',
      buttonVariant: 'destructive' as const,
    },
    warning: {
      defaultIcon: Lock,
      iconWrapper: 'bg-warning/10 text-warning border-warning/25',
      buttonVariant: 'warning' as const,
    },
    info: {
      defaultIcon: Info,
      iconWrapper: 'bg-info/10 text-info border-info/25',
      buttonVariant: 'default' as const,
    },
    primary: {
      defaultIcon: CheckCircle2,
      iconWrapper: 'bg-primary/10 text-primary border-primary/25',
      buttonVariant: 'default' as const,
    },
    success: {
      defaultIcon: CheckCircle2,
      iconWrapper: 'bg-success/10 text-success border-success/25',
      buttonVariant: 'success' as const,
    },
  };

  const config = variantMap[variant] ?? variantMap.destructive;
  const IconToRender = CustomIcon || config.defaultIcon;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onClose={handleClose}
      className={cn('max-w-lg w-full', className)}
      showCloseButton={!isLoading}
      closeOnBackdropClick={!isLoading && closeOnBackdropClick}
      closeOnEscape={!isLoading}
    >
      <div className="space-y-4 sm:space-y-5">
        {/* Header with Icon, Title, and Badge */}
        <div className="flex items-start gap-3.5 sm:gap-4 pr-6 sm:pr-8">
          <div
            className={cn(
              'flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl border',
              config.iconWrapper,
            )}
          >
            <IconToRender className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-base sm:text-lg font-bold text-foreground leading-snug break-words">
                {title}
              </DialogTitle>
              {badge}
            </div>
            {description && (
              <div className="text-sm text-muted-foreground leading-relaxed break-words">
                {description}
              </div>
            )}
          </div>
        </div>

        {/* Custom Body / Details */}
        {children && <div className="space-y-3">{children}</div>}

        {/* Responsive Actions Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-3 sm:pt-4 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={isLoading}
            className="w-full sm:w-auto h-10 font-medium order-2 sm:order-1"
          >
            {cancelText}
          </Button>
          <Button
            type="button"
            variant={config.buttonVariant}
            onClick={handleConfirm}
            disabled={confirmDisabled}
            loading={isLoading}
            className="w-full sm:w-auto h-10 font-medium order-1 sm:order-2"
          >
            {isLoading ? 'Processing…' : confirmText}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
