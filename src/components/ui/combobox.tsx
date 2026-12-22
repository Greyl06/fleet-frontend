import * as React from 'react';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface ComboboxOption {
  value: string;
  label: string;
  /** Secondary line, e.g. a key or code. Also matched by the search. */
  description?: string;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value?: string;
  onChange: (value: string) => void;
  /** Accessible name of the trigger, e.g. "Form". */
  label: string;
  /** Accessible name of the option list, e.g. "Forms". */
  listLabel?: string;
  placeholder?: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  /** Text shown when the search matches nothing. */
  emptyText?: (search: string) => React.ReactNode;
  /** Shown in the trigger when `value` matches no option (e.g. a value not loaded yet). */
  fallbackLabel?: string;
  /** Renders the secondary line in a monospace font (keys, codes). */
  monoDescription?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/**
 * Select-only combobox with a search box (WAI-ARIA APG): the trigger owns role="combobox",
 * the popup holds a search input and a listbox of options. Arrow keys / Home / End move the
 * active option, Enter selects, Escape closes and returns focus to the trigger.
 */
export function Combobox({
  options,
  value,
  onChange,
  label,
  listLabel = 'Options',
  placeholder = 'Select…',
  searchLabel = 'Search',
  searchPlaceholder = 'Search…',
  emptyText = (search) => <>No matches for &quot;{search}&quot;</>,
  fallbackLabel,
  monoDescription = false,
  disabled = false,
  id,
  className,
}: ComboboxProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;
  const optionId = (key: string) => `${baseId}-option-${key}`;

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        o.description?.toLowerCase().includes(q),
    );
  }, [options, search]);

  const current = options.find((o) => o.value === value);
  const active = filtered[Math.min(activeIndex, filtered.length - 1)];

  const close = React.useCallback((restoreFocus: boolean) => {
    setIsOpen(false);
    setSearch('');
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const open = () => {
    if (disabled) return;
    const selectedIndex = options.findIndex((o) => o.value === value);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setIsOpen(true);
  };

  const choose = (next: string) => {
    onChange(next);
    close(true);
  };

  React.useEffect(() => {
    if (isOpen) searchRef.current?.focus();
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen, close]);

  const activeOptionId = isOpen && active ? optionId(active.value) : undefined;

  // Keep the active option in view while arrowing through a long list.
  React.useEffect(() => {
    if (!activeOptionId) return;
    document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOptionId]);

  const onTriggerKeyDown = (event: React.KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      open();
    }
  };

  const onSearchKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(filtered.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) choose(active.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => (isOpen ? close(false) : open())}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 text-left text-sm shadow-sm',
          'transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50',
          'focus-visible:outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring',
        )}
      >
        <span className={cn('truncate font-normal', !current && 'text-muted-foreground')}>
          {current ? current.label : fallbackLabel || placeholder}
        </span>
        <ChevronsUpDown
          className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </button>

      {/* The listbox stays in the DOM (hidden while closed) so aria-controls always resolves. */}
      <div
        hidden={!isOpen}
        className="absolute left-0 top-full z-50 mt-1 w-full min-w-[260px] max-w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-popover shadow-xl animate-pop-in"
      >
        <div className="border-b border-border/80 bg-muted/30 p-2">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              type="text"
              aria-label={searchLabel}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={onSearchKeyDown}
              className="h-8 bg-background pl-8 pr-8 text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  searchRef.current?.focus();
                }}
                className="absolute right-1 flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Clear search"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <ul
          id={listboxId}
          role="listbox"
          aria-label={listLabel}
          className="max-h-56 space-y-0.5 overflow-y-auto overscroll-contain p-1"
        >
          {filtered.length === 0 ? (
            <li role="presentation" className="py-5 text-center text-xs text-muted-foreground">
              {emptyText(search)}
            </li>
          ) : (
            filtered.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = active?.value === option.value;
              return (
                <li
                  key={option.value}
                  id={optionId(option.value)}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(option.value)}
                  onMouseMove={() => setActiveIndex(index)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm',
                    isActive && 'bg-muted',
                    isSelected ? 'font-semibold text-primary' : 'text-foreground',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{option.label}</span>
                    {option.description && (
                      <span
                        className={cn(
                          'block text-xs text-muted-foreground',
                          monoDescription && 'font-mono',
                        )}
                      >
                        {option.description}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  )}
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
