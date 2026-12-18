import * as React from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface MultiSelectOption {
  value: string;
  label: string;
  description?: string;
  /** Optional heading the option is listed under. */
  group?: string;
}

export interface MultiSelectProps {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  options: MultiSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

/** Dropdown with search, grouped checkbox options and removable chips. No external deps. */
export const MultiSelect: React.FC<MultiSelectProps> = ({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyText = 'No matches',
  invalid,
  disabled,
  className,
  ...aria
}) => {
  const generatedId = React.useId();
  const baseId = id ?? generatedId;
  const listId = `${baseId}-list`;
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const selected = React.useMemo(() => new Set(value), [value]);
  const optionByValue = React.useMemo(
    () => new Map(options.map((option) => [option.value, option])),
    [options],
  );

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      `${option.label} ${option.description ?? ''} ${option.value}`.toLowerCase().includes(needle),
    );
  }, [options, query]);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    searchRef.current?.focus();
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  React.useEffect(() => setActiveIndex(0), [query, open]);

  React.useEffect(() => {
    if (!open) return;
    document.getElementById(`${baseId}-opt-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open, baseId]);

  const toggle = (optionValue: string) =>
    onChange(
      selected.has(optionValue)
        ? value.filter((item) => item !== optionValue)
        : [...value, optionValue],
    );

  const close = () => {
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = filtered[activeIndex];
      if (option) toggle(option.value);
    }
  };

  let lastGroup: string | undefined;

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={aria['aria-label']}
        aria-describedby={aria['aria-describedby']}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          'flex min-h-9 w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-left text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          invalid ? 'border-destructive' : 'border-input',
          open && 'ring-1 ring-ring',
        )}
      >
        <span className="flex flex-1 flex-wrap gap-1">
          {value.length === 0 && <span className="px-1 text-muted-foreground">{placeholder}</span>}
          {value.map((item) => (
            <span
              key={item}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-primary/10 py-0.5 pl-2 pr-1 text-xs font-medium text-primary"
            >
              <span className="truncate">{optionByValue.get(item)?.label ?? item}</span>
              {!disabled && (
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={`Remove ${optionByValue.get(item)?.label ?? item}`}
                  className="rounded p-0.5 hover:bg-primary/20"
                  onClick={(event) => {
                    event.stopPropagation();
                    toggle(item);
                  }}
                >
                  <X className="h-3 w-3" />
                </span>
              )}
            </span>
          ))}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg animate-fade-in"
          onKeyDown={onKeyDown}
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={filtered.length ? `${baseId}-opt-${activeIndex}` : undefined}
              className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            className="max-h-64 overflow-y-auto p-1"
          >
            {filtered.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">{emptyText}</p>
            )}
            {filtered.map((option, index) => {
              const heading = option.group && option.group !== lastGroup ? option.group : null;
              lastGroup = option.group;
              const isSelected = selected.has(option.value);
              return (
                <React.Fragment key={option.value}>
                  {heading && (
                    <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {heading}
                    </p>
                  )}
                  <div
                    id={`${baseId}-opt-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => toggle(option.value)}
                    className={cn(
                      'flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm',
                      index === activeIndex && 'bg-accent text-accent-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-input',
                      )}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block leading-tight">{option.label}</span>
                      {option.description && (
                        <span className="block text-[11px] leading-snug text-muted-foreground">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-border px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <span>{value.length} selected</span>
            <span className="flex gap-3">
              {value.length > 0 && (
                <button
                  type="button"
                  className="font-medium hover:text-foreground"
                  onClick={() => onChange([])}
                >
                  Clear
                </button>
              )}
              <button type="button" className="font-medium text-primary" onClick={close}>
                Done
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
MultiSelect.displayName = 'MultiSelect';
