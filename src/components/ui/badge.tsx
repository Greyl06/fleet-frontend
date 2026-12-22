import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * Non-interactive status label. Solid variants for strong emphasis, `*-soft` variants for
 * the usual tinted chip. All colours come from tokens and pass AA in both themes.
 */
export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap [&_svg]:h-3 [&_svg]:w-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        destructive: 'border-transparent bg-destructive text-destructive-foreground',
        outline: 'text-foreground border-border',
        warning: 'border-transparent bg-warning text-warning-foreground',
        success: 'border-transparent bg-success text-success-foreground',
        info: 'border-transparent bg-info text-info-foreground',
        neutral: 'border-border bg-muted text-muted-foreground',
        'primary-soft': 'border-primary/30 bg-primary/10 text-primary',
        'success-soft': 'border-success/30 bg-success/10 text-success',
        'warning-soft': 'border-warning/30 bg-warning/10 text-warning',
        'destructive-soft': 'border-destructive/30 bg-destructive/10 text-destructive',
        'info-soft': 'border-info/30 bg-info/10 text-info',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
