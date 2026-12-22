import * as React from 'react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A next step: "Create PIN", "Clear filters", "Retry". */
  action?: React.ReactNode;
  /** Use 'error' when the list is empty because loading failed. */
  tone?: 'default' | 'error';
  className?: string;
}

/** Consistent "nothing here" block; tells the user why and what to do next. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  tone = 'default',
  className,
}: EmptyStateProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center',
        tone === 'error' ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-muted/20',
        className,
      )}
    >
      {Icon && (
        <div
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-full',
            tone === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground',
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && (
          <p className="mx-auto max-w-[50ch] text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
