import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PaginationProps {
  currentPage: number;
  totalItems: number;
  itemsPerPage: number;
  onPageChange: (page: number) => void;
  onItemsPerPageChange?: (itemsPerPage: number) => void;
  itemsPerPageOptions?: number[];
  className?: string;
  showItemsPerPage?: boolean;
  showItemCount?: boolean;
}

export function Pagination({
  currentPage,
  totalItems,
  itemsPerPage,
  onPageChange,
  onItemsPerPageChange,
  itemsPerPageOptions = [10, 25, 50, 100],
  className,
  showItemsPerPage = true,
  showItemCount = true,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startItem = totalItems === 0 ? 0 : (safeCurrentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(safeCurrentPage * itemsPerPage, totalItems);

  // Generate page numbers with smart ellipsis windowing
  const pageNumbers = React.useMemo(() => {
    const pages: (number | 'ellipsis')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);

      if (safeCurrentPage > 3) {
        pages.push('ellipsis');
      }

      const start = Math.max(2, safeCurrentPage - 1);
      const end = Math.min(totalPages - 1, safeCurrentPage + 1);

      for (let i = start; i <= end; i++) {
        pages.push(i);
      }

      if (safeCurrentPage < totalPages - 2) {
        pages.push('ellipsis');
      }

      pages.push(totalPages);
    }
    return pages;
  }, [safeCurrentPage, totalPages]);

  const navButton =
    'inline-flex items-center justify-center gap-1 h-9 sm:h-8 min-w-9 sm:min-w-8 px-2.5 rounded-md border border-border bg-card text-xs font-medium text-foreground shadow-sm transition-[color,background-color,transform] duration-press ease-out hover:bg-muted/80 active:scale-[0.97] motion-scale disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background';

  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 py-3 px-2 text-sm',
        className,
      )}
    >
      {/* Left: Info & Items per page */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground w-full sm:w-auto justify-between sm:justify-start">
        {showItemCount && (
          <span className="tabular-nums" aria-live="polite">
            {totalItems === 0 ? (
              'No entries'
            ) : (
              <>
                <strong className="font-semibold text-foreground">
                  {startItem}–{endItem}
                </strong>{' '}
                of <strong className="font-semibold text-foreground">{totalItems}</strong>
              </>
            )}
          </span>
        )}

        {showItemsPerPage && onItemsPerPageChange && (
          <label className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={itemsPerPage}
              onChange={(e) => onItemsPerPageChange(Number(e.target.value))}
              aria-label="Items per page"
              className="h-8 rounded-md border border-input bg-card px-2 py-1 text-xs text-foreground cursor-pointer shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {itemsPerPageOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Right: Navigation Buttons */}
      <nav
        aria-label="Pagination"
        className="flex items-center gap-1.5 w-full sm:w-auto justify-center sm:justify-end"
      >
        <button
          type="button"
          onClick={() => onPageChange(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1}
          className={navButton}
          aria-label="Previous Page"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Previous</span>
        </button>

        {/* Phones: compact "Page X of Y" instead of a row of numbers that would overflow. */}
        <span className="sm:hidden px-2 text-xs text-muted-foreground tabular-nums" aria-hidden="true">
          Page <strong className="text-foreground">{safeCurrentPage}</strong> of {totalPages}
        </span>

        <div className="hidden sm:flex items-center gap-1">
          {pageNumbers.map((p, idx) => {
            if (p === 'ellipsis') {
              return (
                <span
                  key={`ellipsis-${idx}`}
                  aria-hidden="true"
                  className="px-1.5 text-xs text-muted-foreground select-none"
                >
                  …
                </span>
              );
            }

            const isActive = p === safeCurrentPage;
            return (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={`Page ${p}`}
                className={cn(
                  navButton,
                  'tabular-nums',
                  isActive &&
                    'bg-primary text-primary-foreground font-semibold border-primary hover:bg-primary/90',
                )}
              >
                {p}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onPageChange(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= totalPages || totalItems === 0}
          className={navButton}
          aria-label="Next Page"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}

/**
 * Convenience hook to manage pagination state and data slicing
 */
export function usePagination<T>({
  data,
  initialPage = 1,
  initialItemsPerPage = 10,
}: {
  data: T[];
  initialPage?: number;
  initialItemsPerPage?: number;
}) {
  const [currentPage, setCurrentPage] = React.useState(initialPage);
  const [itemsPerPage, setItemsPerPage] = React.useState(initialItemsPerPage);

  const totalItems = data.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (validCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);

  const paginatedData = React.useMemo(() => {
    return data.slice(startIndex, endIndex);
  }, [data, startIndex, endIndex]);

  const handlePageChange = React.useCallback((page: number) => {
    setCurrentPage(page);
  }, []);

  const handleItemsPerPageChange = React.useCallback((newSize: number) => {
    setItemsPerPage(newSize);
    setCurrentPage(1);
  }, []);

  const resetPage = React.useCallback(() => {
    setCurrentPage(1);
  }, []);

  return {
    currentPage: validCurrentPage,
    itemsPerPage,
    totalItems,
    totalPages,
    paginatedData,
    startIndex,
    endIndex,
    setPage: handlePageChange,
    setItemsPerPage: handleItemsPerPageChange,
    resetPage,
  };
}
