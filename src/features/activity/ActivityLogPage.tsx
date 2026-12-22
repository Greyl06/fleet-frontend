import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { TONE_SOFT, TONE_TEXT } from '@/lib/tones';
import { downloadCsv, toCsv } from '@/lib/csv';
import {
  useActivityLog,
  MODULE_COLORS,
  SEVERITY_STYLES,
  SEVERITY_TONE,
  ACTION_ICONS,
  type LogModule,
  type LogSeverity,
  type ActivityLogEntry,
} from './ActivityLogContext';
import { useAuth } from '@/features/auth/AuthContext';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/ui/page-header';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/skeleton';
import {
  Search,
  Download,
  RefreshCw,
  Filter,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
  Trash2,
  Calendar,
  ChevronDown,
  ArrowRight,
  ClipboardList,
  History,
  SearchX,
} from 'lucide-react';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const BASE_MODULES: LogModule[] = [
  'Fleet',
  'PMS',
  'Work Order',
  'Purchase Requisition',
  'Form Builder',
  'TSRF',
  'Incident Report',
  'User Management',
  'Roles',
  'Reference Data',
  'Maintenance',
  'Authentication',
  'System',
];

const ALL_SEVERITIES: LogSeverity[] = ['info', 'success', 'warning', 'error'];

const SEVERITY_LABELS: Record<LogSeverity, string> = {
  info: 'Info',
  success: 'Success',
  warning: 'Warning',
  error: 'Error / Critical',
};

/** `YYYY-MM-DD` in the user's local time zone (what `<input type="date">` expects). */
function toLocalDateInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

function formatTimestamp(iso: string): { date: string; time: string; relative: string } {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);

  let relative: string;
  if (diffMin < 1) relative = 'Just now';
  else if (diffMin < 60) relative = `${diffMin}m ago`;
  else if (diffHr < 24) relative = `${diffHr}h ago`;
  else if (diffDay === 1) relative = 'Yesterday';
  else relative = `${diffDay} days ago`;

  return {
    date: isNaN(d.getTime())
      ? iso
      : d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: isNaN(d.getTime())
      ? ''
      : d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' }),
    relative,
  };
}

const SEVERITY_ICONS: Record<LogSeverity, React.ComponentType<{ className?: string }>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
};

function SeverityIcon({ severity, className }: { severity: LogSeverity; className?: string }) {
  const Icon = SEVERITY_ICONS[severity] ?? Info;
  return (
    <Icon
      className={cn('h-4 w-4 shrink-0', TONE_TEXT[SEVERITY_TONE[severity] ?? 'info'], className)}
      aria-hidden="true"
    />
  );
}

// ─── Stats Bar ────────────────────────────────────────────────────────────────

interface StatsBarProps {
  logs: ActivityLogEntry[];
  activeSeverity: string;
  onSelectSeverity: (severity: string) => void;
}

function StatsBar({ logs, activeSeverity, onSelectSeverity }: StatsBarProps) {
  const counts = useMemo(() => {
    const c: Record<LogSeverity, number> = { info: 0, success: 0, warning: 0, error: 0 };
    logs.forEach((l) => {
      if (c[l.severity] !== undefined) {
        c[l.severity]++;
      } else {
        c.info++;
      }
    });
    return c;
  }, [logs]);

  return (
    <div role="group" aria-label="Severity counts (select one to filter)" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {ALL_SEVERITIES.map((s) => {
        const isActive = activeSeverity === s;
        const tone = SEVERITY_TONE[s];
        return (
          <button
            key={s}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectSeverity(isActive ? 'all' : s)}
            className={cn(
              'flex min-h-[44px] items-center gap-3 rounded-xl border p-3 text-left select-none transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              isActive ? cn(TONE_SOFT[tone], 'shadow-sm') : 'border-border bg-card hover:bg-muted/60',
            )}
            title={isActive ? `Showing ${SEVERITY_LABELS[s]} only. Click to show all.` : `Show ${SEVERITY_LABELS[s]} only`}
          >
            <SeverityIcon severity={s} />
            <div className="min-w-0">
              <p className="text-lg font-bold leading-none text-foreground tabular-nums">{counts[s]}</p>
              <p className={cn('mt-1 text-xs', isActive ? 'font-semibold' : 'text-muted-foreground')}>
                {SEVERITY_LABELS[s]}
              </p>
            </div>
            {isActive && <CheckCircle2 className="ml-auto h-4 w-4 shrink-0" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function ActivityLogPage() {
  const { logs, isLoading, refreshLogs, deleteLogs } = useActivityLog();
  const { currentUser, hasPermission } = useAuth();
  const toast = useToast();

  // Super Admin / Administrator Permission check
  const isSuperAdmin = currentUser?.role === 'system_admin' || currentUser?.role === 'admin';
  const canDelete = isSuperAdmin || hasPermission('delete:audit');

  // Filters
  const [search, setSearch] = useState('');
  const [filterModule, setFilterModule] = useState<string>('all');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterAction, setFilterAction] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [fromTime, setFromTime] = useState<string>('00:00'); // Initialized to 12:00 AM
  const [toDate, setToDate] = useState<string>('');
  const [toTime, setToTime] = useState<string>('23:59'); // Initialized to 11:59 PM

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(25);

  // Selection & Bulk Actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Deletion confirmation modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [targetDeleteIds, setTargetDeleteIds] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  // The first fetch starts in an effect, so `isLoading` is still false on the first paint.
  // Track it here so we show a skeleton instead of "No activity logged yet." while it runs.
  const [initialLoadPending, setInitialLoadPending] = useState(true);

  useEffect(() => {
    let active = true;
    void Promise.resolve(refreshLogs()).finally(() => {
      if (active) setInitialLoadPending(false);
    });
    return () => {
      active = false;
    };
  }, [refreshLogs]);

  // Dynamic modules list (standard modules + any present in logs)
  const availableModules = useMemo(() => {
    const set = new Set<string>(BASE_MODULES);
    logs.forEach((l) => {
      if (l.module) set.add(l.module);
    });
    return Array.from(set).sort();
  }, [logs]);

  // Unique actions from current logs
  const uniqueActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action).filter(Boolean))).sort(),
    [logs],
  );

  // Filtered logs
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return logs.filter((l) => {
      if (filterModule !== 'all' && l.module !== filterModule) return false;
      if (filterSeverity !== 'all' && l.severity !== filterSeverity) return false;
      if (filterAction !== 'all' && l.action !== filterAction) return false;

      // Exact Date & Time range filtering
      if (fromDate || toDate) {
        const entryTime = new Date(l.timestamp).getTime();
        if (!isNaN(entryTime)) {
          if (fromDate) {
            const startStr = `${fromDate}T${fromTime || '00:00'}:00`;
            const startBoundary = new Date(startStr).getTime();
            if (!isNaN(startBoundary) && entryTime < startBoundary) return false;
          }
          if (toDate) {
            const endStr = `${toDate}T${toTime || '23:59'}:59.999`;
            const endBoundary = new Date(endStr).getTime();
            if (!isNaN(endBoundary) && entryTime > endBoundary) return false;
          }
        }
      }

      // Search keyword filter across subject, description, user, module, action
      if (q) {
        const subject = (l.subject || '').toLowerCase();
        const description = (l.description || '').toLowerCase();
        const user = (l.user || '').toLowerCase();
        const module = (l.module || '').toLowerCase();
        const action = (l.action || '').toLowerCase();

        return (
          subject.includes(q) ||
          description.includes(q) ||
          user.includes(q) ||
          module.includes(q) ||
          action.includes(q)
        );
      }
      return true;
    });
  }, [
    logs,
    search,
    filterModule,
    filterSeverity,
    filterAction,
    fromDate,
    fromTime,
    toDate,
    toTime,
  ]);

  // Selection only ever covers entries the user can currently see. When a filter hides a
  // selected entry it is dropped from the selection, so bulk delete/export never touch
  // hidden rows and the "N of M selected" count stays consistent.
  const filteredIdSet = useMemo(() => new Set(filtered.map((l) => l.id)), [filtered]);
  useEffect(() => {
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (filteredIdSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filteredIdSet]);
  const visibleSelectedIds = useMemo(
    () => filtered.filter((l) => selectedIds.has(l.id)).map((l) => l.id),
    [filtered, selectedIds],
  );
  const selectedCount = visibleSelectedIds.length;

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    search,
    filterModule,
    filterSeverity,
    filterAction,
    fromDate,
    fromTime,
    toDate,
    toTime,
    itemsPerPage,
  ]);

  // Calculate pagination window
  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, filtered.length);

  // Slice logs for the current page
  const pagedLogs = useMemo(() => {
    return filtered.slice(startIndex, endIndex);
  }, [filtered, startIndex, endIndex]);

  // Group current page logs by date for clean timeline rendering
  const groupedPagedLogs = useMemo(() => {
    const map = new Map<string, ActivityLogEntry[]>();
    pagedLogs.forEach((l) => {
      const { date } = formatTimestamp(l.timestamp);
      if (!map.has(date)) map.set(date, []);
      map.get(date)!.push(l);
    });
    return map;
  }, [pagedLogs]);

  // Selection calculations for the current page
  const currentPageIds = useMemo(() => pagedLogs.map((l) => l.id), [pagedLogs]);
  const isAllCurrentPageSelected =
    currentPageIds.length > 0 && currentPageIds.every((id) => selectedIds.has(id));
  const isSomeCurrentPageSelected =
    currentPageIds.some((id) => selectedIds.has(id)) && !isAllCurrentPageSelected;

  // Toggle selection for single entry
  const toggleSelectOne = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  // Toggle select all on current page
  const toggleSelectCurrentPage = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isAllCurrentPageSelected) {
        currentPageIds.forEach((id) => next.delete(id));
      } else {
        currentPageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }, [currentPageIds, isAllCurrentPageSelected]);

  // Select all filtered logs across all pages
  const selectAllFiltered = useCallback(() => {
    setSelectedIds(new Set(filtered.map((l) => l.id)));
  }, [filtered]);

  // Clear all selections
  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  // Open confirmation modal for bulk delete (Admin only)
  const promptBulkDelete = () => {
    if (!canDelete || selectedCount === 0) return;
    setTargetDeleteIds(visibleSelectedIds);
    setDeleteModalOpen(true);
  };

  // Open confirmation modal for single entry delete (Admin only)
  const promptSingleDelete = (id: string, e?: React.MouseEvent<HTMLElement>) => {
    if (e) e.stopPropagation();
    if (!canDelete) return;
    setTargetDeleteIds([id]);
    setDeleteModalOpen(true);
  };

  // Execute deletion
  const handleConfirmDelete = async () => {
    if (!canDelete || targetDeleteIds.length === 0) return;
    setIsDeleting(true);
    try {
      const result = await deleteLogs(targetDeleteIds);
      if (result.success) {
        toast.success(
          targetDeleteIds.length === 1
            ? 'Activity log entry deleted successfully.'
            : `${targetDeleteIds.length} activity log entries deleted successfully.`,
        );
        // Clear deleted ids from selection
        setSelectedIds((prev) => {
          const next = new Set(prev);
          targetDeleteIds.forEach((id) => next.delete(id));
          return next;
        });
        setDeleteModalOpen(false);
        setTargetDeleteIds([]);
      } else {
        toast.error(result.error || 'Failed to delete activity logs.');
      }
    } catch {
      toast.error('An unexpected error occurred while deleting activity logs.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Date Presets
  // Presets use the local calendar date (toISOString() would give the UTC date, which is
  // "yesterday" between 00:00 and 08:00 in Manila).
  const setTodayRange = () => {
    const today = toLocalDateInput(new Date());
    setFromDate(today);
    setToDate(today);
    setFromTime('00:00');
    setToTime('23:59');
  };

  const setYesterdayRange = () => {
    const yesterday = toLocalDateInput(daysAgo(1));
    setFromDate(yesterday);
    setToDate(yesterday);
    setFromTime('00:00');
    setToTime('23:59');
  };

  const setLast7DaysRange = () => {
    const today = toLocalDateInput(new Date());
    const weekAgo = toLocalDateInput(daysAgo(7));
    setFromDate(weekAgo);
    setToDate(today);
    setFromTime('00:00');
    setToTime('23:59');
  };

  const clearDateRange = () => {
    setFromDate('');
    setToDate('');
    setFromTime('00:00');
    setToTime('23:59');
  };

  // Export CSV (Selected or Filtered)
  const exportCSV = (exportSelectedOnly = false) => {
    const listToExport = exportSelectedOnly
      ? filtered.filter((l) => selectedIds.has(l.id))
      : filtered;

    if (listToExport.length === 0) {
      toast.warning('No activity logs to export.');
      return;
    }

    const csv = toCsv([
      ['Timestamp', 'Module', 'Action', 'Subject', 'User', 'Severity', 'Description'],
      ...listToExport.map((l) => [
        l.timestamp,
        l.module,
        l.action,
        l.subject || '',
        l.user || '',
        l.severity,
        l.description || '',
      ]),
    ]);
    downloadCsv(
      `activity-log-${exportSelectedOnly ? 'selected-' : ''}${toLocalDateInput(new Date())}.csv`,
      csv,
    );
    toast.success(`Exported ${listToExport.length} activity log entries.`);
  };

  // Filter checks
  const hasFilters =
    Boolean(search) ||
    filterModule !== 'all' ||
    filterSeverity !== 'all' ||
    filterAction !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const activeFilterCount =
    (search ? 1 : 0) +
    (filterModule !== 'all' ? 1 : 0) +
    (filterSeverity !== 'all' ? 1 : 0) +
    (filterAction !== 'all' ? 1 : 0) +
    (fromDate ? 1 : 0) +
    (toDate ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setFilterModule('all');
    setFilterSeverity('all');
    setFilterAction('all');
    setFromDate('');
    setToDate('');
    setFromTime('00:00');
    setToTime('23:59');
    setCurrentPage(1);
    setSelectedIds(new Set());
  };

  const showSkeleton = logs.length === 0 && (isLoading || initialLoadPending);
  const singleDeleteTarget =
    targetDeleteIds.length === 1 ? logs.find((l) => l.id === targetDeleteIds[0]) : undefined;
  const pageSelectionState: boolean | 'mixed' = isAllCurrentPageSelected
    ? true
    : isSomeCurrentPageSelected
      ? 'mixed'
      : false;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Activity History Log"
        icon={History}
        description="Chronological audit trail of all actions across fleet, procurement, users, and system."
        badge={canDelete ? <Badge variant="primary-soft">Admin Controls</Badge> : undefined}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => exportCSV(selectedCount > 0)}
              className="gap-2"
              size="sm"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{selectedCount > 0 ? `Export Selected (${selectedCount})` : 'Export CSV'}</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => void refreshLogs()}
              disabled={isLoading}
              aria-busy={isLoading || undefined}
              aria-label="Refresh activity log"
              className="gap-2"
              size="sm"
            >
              <RefreshCw
                className={cn('h-4 w-4', isLoading && 'animate-spin')}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </>
        }
      />

      {/* Severity counts double as one-tap severity filters */}
      <StatsBar
        logs={logs}
        activeSeverity={filterSeverity}
        onSelectSeverity={(s) => setFilterSeverity(s)}
      />

      {/* Filters */}
      <section
        aria-labelledby="activity-filters-heading"
        className="bg-card border border-border rounded-xl p-4 space-y-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/50">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <h2 id="activity-filters-heading" className="text-sm font-semibold text-foreground">
              Filter activity history
            </h2>
            {activeFilterCount > 0 && (
              <Badge variant="primary-soft" className="tabular-nums">
                {activeFilterCount} active
              </Badge>
            )}
          </div>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="gap-1 text-primary">
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Reset all filters
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search
              className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="log-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search keyword, user, subject..."
              className="pl-8 pr-8 h-9 text-sm"
              aria-label="Search logs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <Select
            id="log-filter-module"
            value={filterModule}
            onChange={(e) => setFilterModule(e.target.value)}
            className="h-9 text-sm"
            aria-label="Filter by module"
          >
            <option value="all">All Modules</option>
            {availableModules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>

          <Select
            id="log-filter-severity"
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="h-9 text-sm"
            aria-label="Filter by severity"
          >
            <option value="all">All Severities</option>
            {ALL_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABELS[s]}
              </option>
            ))}
          </Select>

          <Select
            id="log-filter-action"
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            className="h-9 text-sm"
            aria-label="Filter by action"
          >
            <option value="all">All Actions</option>
            {uniqueActions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </div>

        {/* Date & time range (defaults 12:00 AM – 11:59 PM) */}
        <fieldset className="pt-3 border-t border-border/50 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <legend className="sr-only">Date and time range</legend>
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground shrink-0"
              aria-hidden="true"
            >
              <Calendar className="h-3.5 w-3.5 text-primary" />
              <span>Date & time range</span>
            </div>

            <div className="flex items-center gap-1 bg-muted/40 border border-border rounded-lg px-2 py-1">
              <span className="text-xs font-semibold text-muted-foreground shrink-0" aria-hidden="true">
                From
              </span>
              <Input
                id="log-filter-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-8 text-xs w-[8.5rem] border-border/70 bg-background"
                aria-label="From date"
              />
              <Input
                id="log-filter-from-time"
                type="time"
                value={fromTime}
                onChange={(e) => setFromTime(e.target.value)}
                className="h-8 text-xs w-24 border-border/70 bg-background"
                aria-label="From time"
              />
            </div>

            <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />

            <div className="flex items-center gap-1 bg-muted/40 border border-border rounded-lg px-2 py-1">
              <span className="text-xs font-semibold text-muted-foreground shrink-0 w-8" aria-hidden="true">
                To
              </span>
              <Input
                id="log-filter-to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-8 text-xs w-[8.5rem] border-border/70 bg-background"
                aria-label="To date"
              />
              <Input
                id="log-filter-to-time"
                type="time"
                value={toTime}
                onChange={(e) => setToTime(e.target.value)}
                className="h-8 text-xs w-24 border-border/70 bg-background"
                aria-label="To time"
              />
            </div>
          </div>

          <div role="group" aria-label="Date presets" className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <Button type="button" variant="outline" size="sm" onClick={setTodayRange}>
              Today
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={setYesterdayRange}>
              Yesterday
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={setLast7DaysRange}>
              Last 7 Days
            </Button>
            {(fromDate || toDate) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearDateRange}
                className="gap-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear dates
              </Button>
            )}
          </div>
        </fieldset>
      </section>

      {/* Bulk action toolbar (admin only) — appears in response to selecting rows */}
      {canDelete && selectedCount > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-primary/10 border border-primary/20 rounded-xl text-sm animate-fade-in"
        >
          <p className="font-semibold text-foreground tabular-nums" role="status">
            {selectedCount} of {filtered.length} log {selectedCount === 1 ? 'entry' : 'entries'}{' '}
            selected
          </p>

          <div className="flex items-center gap-2 flex-wrap">
            {selectedCount < filtered.length && (
              <Button variant="outline" size="sm" onClick={selectAllFiltered}>
                Select all {filtered.length} matching
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear selection
            </Button>
            <Button variant="destructive" size="sm" onClick={promptBulkDelete} className="gap-1.5">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Selected ({selectedCount})
            </Button>
          </div>
        </div>
      )}

      {showSkeleton ? (
        <ListSkeleton rows={6} label="Loading activity history…" />
      ) : (
        <>
          {/* Results header with page selection */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted-foreground px-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {canDelete && pagedLogs.length > 0 && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="activity-select-page"
                    checked={pageSelectionState}
                    onCheckedChange={toggleSelectCurrentPage}
                  />
                  <label
                    htmlFor="activity-select-page"
                    className="cursor-pointer font-medium text-foreground"
                  >
                    Select page ({pagedLogs.length})
                  </label>
                </div>
              )}

              <span className="tabular-nums" aria-live="polite">
                Showing{' '}
                <span className="font-semibold text-foreground">
                  {filtered.length === 0 ? 0 : startIndex + 1}
                </span>
                –<span className="font-semibold text-foreground">{endIndex}</span> of{' '}
                <span className="font-semibold text-foreground">{filtered.length}</span> log entries
                {hasFilters && (
                  <span className="text-primary font-medium"> (filtered from {logs.length})</span>
                )}
              </span>
            </div>

            {totalPages > 1 && (
              <div className="tabular-nums">
                Page <span className="font-semibold text-foreground">{safeCurrentPage}</span> of{' '}
                <span className="font-semibold text-foreground">{totalPages}</span>
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            hasFilters ? (
              <EmptyState
                icon={SearchX}
                title="No log entries found"
                description="Try adjusting or clearing your filters."
                action={
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Clear All Filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No log entries found"
                description="No activity logged yet."
              />
            )
          ) : (
            <div className="space-y-6">
              {Array.from(groupedPagedLogs.entries()).map(([date, entries]) => (
                <section key={date} aria-label={date} className="space-y-1">
                  {/* Date separator */}
                  <div className="flex items-center gap-3 py-1" aria-hidden="true">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-xs font-semibold text-muted-foreground px-2.5 py-0.5 bg-muted/60 rounded-full flex items-center gap-1.5">
                      <Calendar className="h-3 w-3" />
                      {date}
                    </span>
                    <div className="h-px flex-1 bg-border" />
                  </div>

                  <div className="relative">
                    {/* Timeline line, centred on the severity dots */}
                    <div
                      aria-hidden="true"
                      className={cn(
                        'absolute top-4 bottom-4 w-px bg-border',
                        canDelete ? 'left-[44px]' : 'left-[16px]',
                      )}
                    />

                    <ul className="space-y-1.5">
                      {entries.map((entry) => (
                        <ActivityRow
                          key={entry.id}
                          entry={entry}
                          canDelete={canDelete}
                          isSelected={selectedIds.has(entry.id)}
                          isExpanded={expandedId === entry.id}
                          onToggleSelect={() => toggleSelectOne(entry.id)}
                          onToggleExpand={() =>
                            setExpandedId(expandedId === entry.id ? null : entry.id)
                          }
                          onDelete={(e) => promptSingleDelete(entry.id, e)}
                        />
                      ))}
                    </ul>
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* Pagination */}
      {!showSkeleton && filtered.length > 0 && (
        <div className="pt-2 border-t border-border">
          <Pagination
            currentPage={safeCurrentPage}
            totalItems={filtered.length}
            itemsPerPage={itemsPerPage}
            onPageChange={(p) => setCurrentPage(p)}
            onItemsPerPageChange={(size) => {
              setItemsPerPage(size);
              setCurrentPage(1);
            }}
            itemsPerPageOptions={[10, 25, 50, 100]}
          />
        </div>
      )}

      {/* Deletion confirmation (admin only) */}
      {canDelete && (
        <ConfirmDialog
          open={deleteModalOpen}
          onOpenChange={setDeleteModalOpen}
          onConfirm={handleConfirmDelete}
          onCancel={() => {
            setDeleteModalOpen(false);
            setTargetDeleteIds([]);
          }}
          title={targetDeleteIds.length === 1 ? 'Delete activity log entry?' : `Delete ${targetDeleteIds.length} activity log entries?`}
          description={
            targetDeleteIds.length === 1
              ? `"${singleDeleteTarget?.subject ?? 'This entry'}" will be permanently removed from the audit trail. This can't be undone.`
              : `The ${targetDeleteIds.length} selected entries will be permanently removed from the audit trail. This can't be undone.`
          }
          confirmText={targetDeleteIds.length === 1 ? 'Delete entry' : `Delete ${targetDeleteIds.length} entries`}
          cancelText="Cancel"
          variant="destructive"
          isLoading={isDeleting}
        />
      )}
    </div>
  );
}

// ─── Row ──────────────────────────────────────────────────────────────────────

interface ActivityRowProps {
  entry: ActivityLogEntry;
  canDelete: boolean;
  isSelected: boolean;
  isExpanded: boolean;
  onToggleSelect: () => void;
  onToggleExpand: () => void;
  onDelete: (e: React.MouseEvent<HTMLElement>) => void;
}

function ActivityRow({
  entry,
  canDelete,
  isSelected,
  isExpanded,
  onToggleSelect,
  onToggleExpand,
  onDelete,
}: ActivityRowProps) {
  const ts = formatTimestamp(entry.timestamp);
  const sev = SEVERITY_STYLES[entry.severity] || SEVERITY_STYLES.info;
  const ActionIcon = ACTION_ICONS[entry.action];
  const detailsId = `activity-details-${entry.id}`;

  return (
    <li
      className={cn(
        'relative flex items-start gap-3 group rounded-xl border transition-colors',
        isSelected
          ? 'border-primary/50 bg-primary/5'
          : cn('border-transparent hover:border-border hover:bg-card/70', sev.row),
      )}
    >
      {canDelete && (
        <div className="relative z-10 flex items-center shrink-0 pl-3 pt-3.5">
          <Checkbox
            checked={isSelected}
            onCheckedChange={onToggleSelect}
            aria-label={`Select entry ${entry.subject}`}
          />
        </div>
      )}

      {/* Timeline dot */}
      <div
        aria-hidden="true"
        className={cn('relative z-10 flex flex-col items-center shrink-0 pt-[1.15rem]', !canDelete && 'pl-3')}
      >
        <div className={cn('h-2.5 w-2.5 rounded-full ring-2 ring-background', sev.dot)} />
      </div>

      <div className="flex-1 min-w-0 py-2 pr-2 sm:pr-3">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={isExpanded}
            aria-controls={detailsId}
            className="flex-1 min-w-0 rounded-md px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2 flex-wrap">
              <span
                className={cn(
                  'inline-flex text-[11px] font-semibold px-1.5 py-0.5 rounded-md border',
                  MODULE_COLORS[entry.module] || MODULE_COLORS.System,
                )}
              >
                {entry.module}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                {ActionIcon && <ActionIcon className="h-3 w-3" aria-hidden="true" />}
                {entry.action}
              </span>
              <span className="text-sm font-semibold text-foreground break-words">{entry.subject}</span>
              {entry.source === 'local' && (
                <span
                  className="inline-flex rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                  title="Shown on this device only; not part of the server audit trail."
                >
                  This device only
                </span>
              )}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground leading-relaxed">
              {entry.description}
            </span>
            <span className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground transition-colors">
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-200',
                  isExpanded && 'rotate-180',
                )}
                aria-hidden="true"
              />
              {isExpanded ? 'Hide details' : 'Show details'}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0 pt-1">
            <div className="text-right">
              <p className="text-[11px] text-muted-foreground">{ts.relative}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                <time dateTime={entry.timestamp}>{ts.time}</time>
              </p>
            </div>

            {canDelete && (
              <button
                type="button"
                onClick={onDelete}
                title="Delete this entry"
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,opacity]',
                  'hover:text-destructive hover:bg-destructive/10',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  // Revealed on hover, on keyboard focus anywhere in the row, and always on touch.
                  'md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 md:focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
                )}
                aria-label={`Delete log entry ${entry.subject}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {isExpanded && (
          <div id={detailsId} className="mt-2 ml-1 pt-2.5 border-t border-border/50 animate-fade-in">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div>
                <dt className="inline text-muted-foreground">Performed by: </dt>
                <dd className="inline font-medium text-foreground">{entry.user || 'Unknown'}</dd>
              </div>
              <div className="flex items-center gap-1">
                <dt className="text-muted-foreground">Severity: </dt>
                <dd className={cn('inline-flex items-center gap-1 font-medium capitalize', TONE_TEXT[SEVERITY_TONE[entry.severity] ?? 'info'])}>
                  <SeverityIcon severity={entry.severity} className="h-3.5 w-3.5" />
                  {entry.severity}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="inline text-muted-foreground">Timestamp: </dt>
                <dd className="inline font-medium text-foreground font-mono text-[11px] break-all">
                  {entry.timestamp}
                </dd>
              </div>
              {entry.metadata &&
                Object.entries(entry.metadata).map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="inline text-muted-foreground capitalize">{k.replace(/_/g, ' ')}: </dt>
                    <dd className="inline font-medium text-foreground font-mono text-[11px] break-all">
                      {String(v)}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>
        )}
      </div>
    </li>
  );
}
