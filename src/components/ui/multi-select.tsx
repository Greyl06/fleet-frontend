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
      setActiveIndex((index) => Math.max(0, Math.min(index + 1, filtered.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = filtered[activeIndex];
      if (option) toggle(option.value);
    }
  };

  // Group consecutive options under their heading (role="group" inside the listbox).
  const groups: { heading?: string; items: { option: MultiSelectOption; index: number }[] }[] = [];
  filtered.forEach((option, index) => {
    const last = groups[groups.length - 1];
    if (!last || last.heading !== option.group) groups.push({ heading: option.group, items: [] });
    groups[groups.length - 1].items.push({ option, index });
  });

  const summary =
    value.length === 0
      ? placeholder
      : value.map((item) => optionByValue.get(item)?.label ?? item).join(', ');

  return (
    <div
      ref={rootRef}
      className={cn('relative', className)}
      onBlur={(event) => {
        // Tabbing out closes the popup (pointer-outside is handled separately).
        if (open && !rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery('');
        }
      }}
    >
      <div
        className={cn(
          'flex min-h-9 w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-sm shadow-sm transition-[border-color,box-shadow] duration-150',
          invalid ? 'border-destructive' : 'border-input',
          open && 'border-ring ring-1 ring-ring',
          disabled && 'cursor-not-allowed opacity-50',
        )}
        // Clicking the field's empty space opens it too (the button is the keyboard path).
        onClick={(event) => {
          if (!disabled && event.target === event.currentTarget) setOpen((current) => !current);
        }}
      >
        {value.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="Selected">
            {value.map((item) => {
              const label = optionByValue.get(item)?.label ?? item;
              return (
                <li
                  key={item}
                  className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-primary/10 py-0.5 pl-2 pr-0.5 text-xs font-medium text-primary"
                >
                  <span className="truncate">{label}</span>
                  {!disabled && (
                    <button
                      type="button"
                      aria-label={`Remove ${label}`}
                      className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => toggle(item)}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <button
          ref={triggerRef}
          id={baseId}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={
            aria['aria-label'] ? `${aria['aria-label']}: ${summary}` : undefined
          }
          aria-describedby={aria['aria-describedby']}
          onClick={() => setOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !open) {
              event.preventDefault();
              setOpen(true);
            } else if (event.key === 'Backspace' && !open && value.length > 0) {
              // Quick removal of the last chip without opening the list.
              event.preventDefault();
              onChange(value.slice(0, -1));
            }
          }}
          className="flex min-h-7 flex-1 items-center justify-between gap-1 rounded text-left focus-visible:outline-none disabled:cursor-not-allowed"
        >
          <span className={cn('px-1', value.length === 0 ? 'text-muted-foreground' : 'sr-only')}>
            {value.length === 0 ? placeholder : `${value.length} selected`}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out',
              open && 'rotate-180',
            )}
          />
        </button>
      </div>

      {open && (
        <div
          className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg animate-pop-in"
          onKeyDown={onKeyDown}
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5">
            <Search className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              role="combobox"
              aria-label={searchPlaceholder}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={listId}
              aria-activedescendant={filtered.length ? `${baseId}-opt-${activeIndex}` : undefined}
              className="h-9 w-full bg-transparent text-sm max-md:text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            aria-label={aria['aria-label'] ?? 'Options'}
            className="max-h-64 overflow-y-auto p-1"
          >
            {filtered.length === 0 && (
              <p role="status" className="px-2 py-3 text-center text-xs text-muted-foreground">
                {emptyText}
              </p>
            )}
            {groups.map((group, groupIndex) => {
              const headingId = `${baseId}-group-${groupIndex}`;
              const items = group.items.map(({ option, index }) => {
                const isSelected = selected.has(option.value);
                return (
                  <div
                    key={option.value}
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
                      aria-hidden="true"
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
                        <span className="block text-xs leading-snug text-muted-foreground">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </div>
                );
              });
              if (!group.heading) return <React.Fragment key={`g-${groupIndex}`}>{items}</React.Fragment>;
              return (
                <div key={`g-${groupIndex}`} role="group" aria-labelledby={headingId}>
                  <p
                    id={headingId}
                    role="presentation"
                    className="px-2 pb-1 pt-2 text-xs font-semibold text-muted-foreground"
                  >
                    {group.heading}
                  </p>
                  {items}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-border px-2.5 py-1.5 text-xs text-muted-foreground">
            <span aria-live="polite">{value.length} selected</span>
            <span className="flex gap-1">
              {value.length > 0 && (
                <button
                  type="button"
                  className="rounded px-2 py-1 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onChange([])}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                className="rounded px-2 py-1 font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={close}
              >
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
