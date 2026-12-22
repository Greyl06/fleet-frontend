import * as React from 'react';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';

export type CheckedState = boolean | 'mixed';

export interface CheckboxProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value'> {
  checked: CheckedState;
  onCheckedChange: (checked: boolean) => void;
}

/**
 * Checkbox with a real checked state for assistive tech (role="checkbox", aria-checked,
 * including "mixed" for partially selected groups). Give it an aria-label or wrap it in a label.
 */
export const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  ({ checked, onCheckedChange, className, disabled, ...props }, ref) => {
    const on = checked === true || checked === 'mixed';
    return (
      <button
        ref={ref}
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          onCheckedChange(checked !== true);
        }}
        className={cn(
          'peer inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border shadow-sm transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          'disabled:cursor-not-allowed disabled:opacity-50',
          // Larger hit area without changing the visual size.
          'relative after:absolute after:-inset-2 after:content-[""]',
          on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background',
          className,
        )}
        {...props}
      >
        {checked === 'mixed' ? (
          <Minus className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
        ) : checked ? (
          <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
        ) : null}
      </button>
    );
  },
);
Checkbox.displayName = 'Checkbox';
