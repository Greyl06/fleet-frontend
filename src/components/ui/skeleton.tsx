import * as React from 'react';
import { cn } from '@/lib/utils';

/** Placeholder block shown while real content loads (pulse stops under reduced motion). */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div aria-hidden="true" className={cn('rounded-md bg-muted animate-pulse', className)} {...props} />
  );
}

/** Rows of skeleton lines for tables and lists, announced once as "Loading…". */
export function ListSkeleton({
  rows = 5,
  label = 'Loading…',
  className,
}: {
  rows?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={cn('space-y-2', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border border-border/60 p-3">
          <Skeleton className="h-8 w-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5" style={{ width: `${60 - ((i * 13) % 25)}%` }} />
            <Skeleton className="h-3 w-1/3 opacity-70" />
          </div>
          <Skeleton className="hidden sm:block h-7 w-20" />
        </div>
      ))}
    </div>
  );
}
