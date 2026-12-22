import * as React from 'react';
import { cn } from '@/lib/utils';

export interface TabItem<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** Optional count shown after the label. */
  count?: number;
  disabled?: boolean;
}

export interface TabListProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** Accessible name for the tab list, e.g. "User management sections". */
  label: string;
  /** Prefix for tab/panel ids; pair with `tabPanelProps(idBase, value)`. */
  idBase: string;
  /** 'underline' for page-level sections, 'pill' for compact in-card switching. */
  variant?: 'underline' | 'pill';
  /** 'sm' for dense panels such as inspectors and side bars. */
  size?: 'default' | 'sm';
  className?: string;
}

/**
 * WAI-ARIA tabs: one Tab stop, arrow keys / Home / End move between tabs (automatic activation).
 * Switching is instant: tab changes are frequent, so they don't animate.
 */
export function TabList<T extends string>({
  items,
  value,
  onValueChange,
  label,
  idBase,
  variant = 'underline',
  size = 'default',
  className,
}: TabListProps<T>) {
  const small = size === 'sm';
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = items.filter((item) => !item.disabled);

  const move = (from: T, delta: number | 'first' | 'last') => {
    const index = enabled.findIndex((item) => item.value === from);
    const next =
      delta === 'first'
        ? 0
        : delta === 'last'
          ? enabled.length - 1
          : (index + delta + enabled.length) % enabled.length;
    const target = enabled[next];
    if (!target) return;
    onValueChange(target.value);
    refs.current[items.indexOf(target)]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent, current: T) => {
    const keys: Record<string, number | 'first' | 'last'> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      Home: 'first',
      End: 'last',
    };
    const delta = keys[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    move(current, delta);
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'flex max-w-full overflow-x-auto',
        variant === 'underline'
          ? 'gap-1 border-b border-border'
          : 'gap-1 rounded-lg border border-border bg-muted/50 p-1 w-fit',
        className,
      )}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${item.value}`}
            aria-controls={`${idBase}-panel-${item.value}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onValueChange(item.value)}
            onKeyDown={(event) => onKeyDown(event, item.value)}
            className={cn(
              small ? 'gap-1.5 text-xs' : 'gap-2 text-sm',
              'inline-flex shrink-0 items-center whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
              variant === 'underline'
                ? cn(
                    '-mb-px border-b-2',
                    small ? 'h-8 px-2' : 'h-10 px-3',
                    selected
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border',
                  )
                : cn(
                    'rounded-md',
                    small ? 'h-7 px-2' : 'h-8 px-3',
                    selected
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  ),
            )}
          >
            {Icon && <Icon className={small ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 text-xs tabular-nums leading-5',
                  selected ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Props for the element that shows the selected tab's content. */
export function tabPanelProps(idBase: string, value: string) {
  return {
    role: 'tabpanel' as const,
    id: `${idBase}-panel-${value}`,
    'aria-labelledby': `${idBase}-tab-${value}`,
    tabIndex: 0,
    className: 'focus-visible:outline-none',
  };
}

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  count?: number;
}

/**
 * A row of mutually exclusive toggle buttons for filters and view modes (not navigation).
 * Each button reports aria-pressed so screen readers announce the active choice.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  label,
  size = 'default',
  className,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  label: string;
  size?: 'default' | 'sm';
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-muted/50 p-1',
        className,
      )}
    >
      {options.map((option) => {
        const pressed = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onValueChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
              pressed
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            {option.label}
            {option.count !== undefined && (
              <span className="tabular-nums text-muted-foreground">{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
