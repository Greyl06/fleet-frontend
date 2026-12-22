import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  RefreshCw,
  Search,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Truck,
  ArrowRight,
  Calendar,
  User,
  ShieldCheck,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Building2,
  Pencil,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SegmentedControl } from '@/components/ui/tabs';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { TONE_SOFT, TONE_TEXT, type Tone } from '@/lib/tones';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/toast';
import type { FormDefinition, FormValues } from './types';
import { displayResponsibility, displayStatus, getStatusBadgeStyle } from './submissionStatus';

export interface SubmissionRow {
  formKey?: string;
  formName?: string;
  formVersionId?: string;
  version?: number;
  versionName?: string | null;
  versionStatus?: string;
  visibility?: 'visible' | 'partially_restricted' | 'restricted' | 'empty';
  readPolicyRevision?: number;
  labelSnapshots?: Record<string, { code: string; label: string }>;
  id: string;
  submissionNumber: string;
  status: string;
  stage: string;
  isLate: boolean;
  createdAt: string;
  currentAssignee: { name: string; role: string } | null;
  currentResponsibleRoles: string[];
  data: Record<string, unknown>;
}

export interface SubmissionEvent {
  id: string;
  fromStage: string | null;
  toStage: string;
  action: string;
  actorName: string;
  actorRole: string;
  comment: string | null;
  createdAt: string;
}

export interface SubmissionDetail extends SubmissionRow {
  createdById: string;
  createdByName?: string;
  formSchema: FormDefinition;
  data: FormValues;
  labelSnapshots: Record<string, { code: string; label: string }>;
  fieldAccess: Record<string, 'read' | 'edit'>;
  resubmitStage: string | null;
  availableTransitions?: SubmissionTransition[];
}

export interface SubmissionTransition {
  toStage: string;
  label: string;
  statusCategory: string;
  reasonRequired: boolean;
}

export interface SubmissionPrintRequest {
  definition: FormDefinition;
  values: FormValues;
  submissionNumber: string;
  labelSnapshots: Record<string, { code: string; label: string }>;
  status: string;
  stage: string;
  isLate: boolean;
  createdAt: string;
  currentAssignee: { name: string; role: string } | null;
  currentResponsibleRoles: string[];
}

interface TSRFSubmissionTrackerProps {
  refreshToken: number;
  onNewRequest?: () => void;
  formKey?: string;
}

export function TSRFSubmissionTracker({
  refreshToken,
  onNewRequest,
  formKey = 'tsrf',
}: TSRFSubmissionTrackerProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentUser } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [activatingVersionId, setActivatingVersionId] = useState<string | null>(null);

  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // Summary cards show skeletons only until the first response; later reloads keep the numbers.
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const handleSetActiveVersion = async (targetId: string, versionNumber: number) => {
    setActivatingVersionId(targetId);
    try {
      const response = await apiFetch(
        `/api/forms/versions/${encodeURIComponent(targetId)}/activate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to activate version.');
      }
      toastSuccess(`Version v${versionNumber} is now the active live template.`);
      setReloadToken((c) => c + 1);
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Unable to activate form version.');
    } finally {
      setActivatingVersionId(null);
    }
  };

  const searchQuery = searchParams.get('search') ?? '';
  const statusFilter = searchParams.get('status') ?? 'all';
  const slaFilter = searchParams.get('sla') ?? 'all';
  const assignedFilter = searchParams.get('assigned') === 'me' ? 'me' : 'all';
  const versionFilter = searchParams.get('formVersionId') ?? '';
  const currentPage = Math.max(1, Number(searchParams.get('page')) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize')) || 10));
  const [versions, setVersions] = useState<
    Array<{ id: string; version: number; versionName: string | null; status: string }>
  >([]);
  const [legacyRows, setLegacyRows] = useState<
    Array<{
      id: string;
      requestNumber: string;
      department: string;
      projectName: string;
      departureDate: string;
      approvalStatus: string;
      tripStatus: string;
    }>
  >([]);
  const [showLegacyArchive, setShowLegacyArchive] = useState(false);

  useEffect(() => {
    if (formKey !== 'tsrf') return;
    let active = true;
    void apiFetch('/api/tsrf')
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        if (active && Array.isArray(rows)) setLegacyRows(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [formKey]);
  const [formName, setFormName] = useState(formKey);
  const [summary, setSummary] = useState({
    total: 0,
    all: 0,
    pending: 0,
    returned: 0,
    approved: 0,
    dispatched: 0,
    rejected: 0,
    late: 0,
    awaitingMe: undefined as number | undefined,
  });
  const totalCount = summary.all || summary.total;
  const stats = {
    ...summary,
    totalCount,
    onTimePct: totalCount ? Math.round(((totalCount - summary.late) / totalCount) * 100) : 100,
  };
  const updateFilter = (key: string, value: string, resetPage = true, replace = false) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value && value !== 'all') next.set(key, value);
        else next.delete(key);
        if (resetPage) next.delete('page');
        return next;
      },
      { replace },
    );
  };
  // Typing updates the box immediately but the URL (and so the server query) only after a
  // pause, replacing the history entry so Back doesn't step through every keystroke.
  const [searchInput, setSearchInput] = useState(searchQuery);
  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);
  useEffect(() => {
    if (searchInput === searchQuery) return;
    const timer = window.setTimeout(() => updateFilter('search', searchInput, true, true), 300);
    return () => window.clearTimeout(timer);
    // updateFilter is recreated each render; the timer only needs the latest input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, searchQuery]);
  const setSearchQuery = (value: string) => {
    setSearchInput(value);
    updateFilter('search', value, true, true);
  };
  const setStatusFilter = (value: string) => updateFilter('status', value);
  const setSlaFilter = (value: string) => updateFilter('sla', value);
  const setPageSize = (value: number) => updateFilter('pageSize', String(value));
  const setCurrentPage = (value: number | ((page: number) => number)) =>
    updateFilter('page', String(typeof value === 'function' ? value(currentPage) : value), false);
  const query = new URLSearchParams({
    search: searchQuery,
    status: statusFilter,
    sla: slaFilter,
    assigned: assignedFilter,
    page: String(currentPage),
    pageSize: String(pageSize),
  });
  if (versionFilter) query.set('formVersionId', versionFilter);
  const requestUrl = `/api/forms/${encodeURIComponent(formKey)}/submissions?${query}`;
  const registerPath =
    formKey === 'tsrf' ? '/tsrf' : `/forms/${encodeURIComponent(formKey)}/submissions`;
  const detailUrl = (id: string) => `${registerPath}/${id}?${searchParams}`;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void apiFetch(requestUrl)
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load TSRF requests.');
        return (await response.json()) as {
          rows: SubmissionRow[];
          versions: typeof versions;
          summary: typeof summary;
          meta: { formName: string };
        };
      })
      .then((result) => {
        if (cancelled) return;
        setSubmissions(result.rows);
        setVersions(result.versions);
        setSummary(result.summary);
        setFormName(result.meta.formName);
        const lastPage = Math.max(1, Math.ceil(result.summary.total / pageSize));
        if (currentPage > lastPage) setCurrentPage(lastPage);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setSubmissions([]);
          setVersions([]);
          setSummary({
            total: 0,
            all: 0,
            pending: 0,
            returned: 0,
            approved: 0,
            dispatched: 0,
            rejected: 0,
            late: 0,
            awaitingMe: undefined,
          });
          setError(cause instanceof Error ? cause.message : 'Unable to load TSRF requests.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setHasLoadedOnce(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [requestUrl, refreshToken, reloadToken, currentUser?.id]);

  // Pagination calculation
  const totalItems = summary.total;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedSubmissions = submissions;

  const isFiltered =
    searchQuery !== '' ||
    statusFilter !== 'all' ||
    versionFilter !== '' ||
    slaFilter !== 'all' ||
    assignedFilter !== 'all';

  const resetFilters = () => {
    setSearchParams({});
  };

  const isReturnedForRequester = (submission: SubmissionRow) =>
    currentUser?.role === 'department_requester' && submission.status.toLowerCase() === 'returned';
  const describeRow = (submission: SubmissionRow) => {
    const restricted =
      submission.visibility === 'restricted' || submission.visibility === 'partially_restricted';
    const dept =
      formKey === 'tsrf'
        ? String(
            submission.labelSnapshots?.department?.label ??
              submission.data.department ??
              (restricted ? 'Restricted at this stage' : '—'),
          )
        : (submission.formName ?? formName);
    const proj =
      formKey === 'tsrf'
        ? String(submission.data.projectName ?? (restricted ? 'Restricted at this stage' : '—'))
        : `v${submission.version} ${submission.versionName ?? ''}`;
    return { restricted, dept, proj, dateObj: new Date(submission.createdAt) };
  };
  const openSubmission = (submission: SubmissionRow) =>
    navigate(
      isReturnedForRequester(submission)
        ? `${detailUrl(submission.id)}&edit=true`
        : detailUrl(submission.id),
    );
  const showStatsSkeleton = loading && !hasLoadedOnce;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Truck}
        title={formKey === 'tsrf' ? 'TSRF Logistics Intake & Dispatch' : `${formName} Requests`}
        description="Manage Transportation Service Request Forms, track dispatch queues, and monitor SLA compliance."
        actions={
          <>
            {formKey === 'tsrf' && legacyRows.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 text-xs"
                onClick={() => setShowLegacyArchive(true)}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Legacy Archive ({legacyRows.length})
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2 text-xs"
              disabled={loading}
              onClick={() => setReloadToken((c) => c + 1)}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
                aria-hidden="true"
              />
              Refresh
            </Button>
            {onNewRequest && (
              <Button type="button" size="sm" className="gap-2 text-xs" onClick={onNewRequest}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Request
              </Button>
            )}
          </>
        }
      />

      {/* ─── KPI Metric Cards Bar ─── */}
      <section
        aria-label="Request summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        <TrackerStat
          label="Total Requests"
          value={stats.totalCount}
          hint="Registered TSRF entries"
          icon={FileText}
          tone="primary"
          loading={showStatsSkeleton}
        />
        <TrackerStat
          label="Pending Approval"
          value={stats.pending}
          hint="Awaiting gating/officer"
          icon={Clock}
          tone="warning"
          loading={showStatsSkeleton}
        />
        <TrackerStat
          label="Dispatched / Fulfilled"
          value={stats.approved + stats.dispatched}
          hint="Cleared for transit"
          icon={CheckCircle2}
          tone="success"
          loading={showStatsSkeleton}
        />
        <TrackerStat
          label="Rejected / Closed"
          value={stats.rejected}
          hint={
            stats.returned > 0 ? `${stats.returned} returned for revision` : 'Declined requests'
          }
          icon={XCircle}
          tone="danger"
          loading={showStatsSkeleton}
        />
        <TrackerStat
          label="SLA Compliance"
          value={`${stats.onTimePct}%`}
          hint={stats.late > 0 ? `${stats.late} flagged late intake` : '100% On-time intake'}
          icon={ShieldCheck}
          tone="info"
          loading={showStatsSkeleton}
        />
      </section>

      {/* ─── Search, Filtering & Quick Pills Toolbar ─── */}
      <Card className="border-border/70 shadow-xs">
        <CardContent className="p-3.5 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Box */}
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                placeholder="Search by reference, requester or department…"
                aria-label="Search requests by reference, requester or department"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-9 pl-9 pr-9 text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Dropdown Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="tracker-version-filter"
                  className="text-xs text-muted-foreground font-medium whitespace-nowrap"
                >
                  Version
                </label>
                <Select
                  id="tracker-version-filter"
                  value={versionFilter}
                  onChange={(e) => updateFilter('formVersionId', e.target.value)}
                  className="h-9 w-auto text-xs"
                >
                  <option value="">All Versions</option>
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      v{version.version}
                      {version.versionName ? ` - ${version.versionName}` : ''} ({version.status})
                    </option>
                  ))}
                </Select>
                {(() => {
                  const selectedVer = versions.find((v) => v.id === versionFilter);
                  if (!selectedVer || selectedVer.status === 'published') return null;
                  return (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void handleSetActiveVersion(selectedVer.id, selectedVer.version)
                      }
                      loading={activatingVersionId === selectedVer.id}
                      className="h-9 gap-1.5 px-2.5 text-xs font-semibold text-success border-success/40 hover:bg-success/10 hover:text-success"
                      title={`Set v${selectedVer.version} as the active live published template`}
                    >
                      {activatingVersionId !== selectedVer.id && (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Set as Active
                    </Button>
                  );
                })()}
              </div>

              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="tracker-sla-filter"
                  className="text-xs text-muted-foreground font-medium whitespace-nowrap"
                >
                  SLA
                </label>
                <Select
                  id="tracker-sla-filter"
                  value={slaFilter}
                  onChange={(e) => setSlaFilter(e.target.value as 'all' | 'on_time' | 'late')}
                  className="h-9 w-auto text-xs"
                >
                  <option value="all">All Intakes</option>
                  <option value="on_time">On Time Only</option>
                  <option value="late">Late Intake Only</option>
                </Select>
              </div>

              {isFiltered && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  className="h-9 gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Reset
                </Button>
              )}
            </div>
          </div>

          {/* Status Filter Chips */}
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border/40 text-xs">
            <button
              type="button"
              aria-pressed={assignedFilter === 'me'}
              onClick={() => updateFilter('assigned', assignedFilter === 'me' ? '' : 'me')}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                assignedFilter === 'me'
                  ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                  : 'border-primary/40 bg-primary/5 text-primary hover:bg-primary/10',
              )}
            >
              <span>Awaiting my action</span>
              {summary.awaitingMe !== undefined && (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-xs tabular-nums',
                    assignedFilter === 'me'
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-background text-primary',
                  )}
                >
                  {summary.awaitingMe}
                </span>
              )}
            </button>
            <SegmentedControl
              label="Filter by status"
              size="sm"
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[
                { value: 'all', label: 'All', count: stats.totalCount },
                { value: 'pending', label: 'Pending', count: stats.pending },
                { value: 'returned', label: 'Returned', count: stats.returned },
                { value: 'approved', label: 'Approved', count: stats.approved },
                { value: 'dispatched', label: 'Dispatched', count: stats.dispatched },
                { value: 'rejected', label: 'Rejected', count: stats.rejected },
                { value: 'late', label: 'Late SLA', count: stats.late },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* ─── Data Registry (table on desktop, cards on phones) ─── */}
      <Card className="overflow-hidden border-border/70 shadow-xs">
        {error ? (
          <div className="p-4">
            <EmptyState
              tone="error"
              icon={AlertTriangle}
              title="Requests couldn't be loaded"
              description={error}
              action={
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs gap-1.5"
                  onClick={() => setReloadToken((c) => c + 1)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
              }
            />
          </div>
        ) : !loading && paginatedSubmissions.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={FileText}
              title={isFiltered ? 'No requests match these filters' : 'No TSRF requests yet'}
              description={
                isFiltered
                  ? 'No records match your search query or filters.'
                  : 'No transportation service request forms have been submitted yet.'
              }
              action={
                isFiltered ? (
                  <Button variant="outline" size="sm" className="text-xs" onClick={resetFilters}>
                    Clear All Filters
                  </Button>
                ) : onNewRequest ? (
                  <Button size="sm" className="text-xs gap-1.5" onClick={onNewRequest}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Submit First Request
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {loading && (
              <span className="sr-only" role="status">
                Loading requests…
              </span>
            )}
            {/* Desktop Table View (Hidden on mobile < 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Request Reference
                    </th>
                    <th scope="col" className="px-4 py-3">
                      {formKey === 'tsrf' ? 'Department' : 'Form'}
                    </th>
                    <th scope="col" className="px-4 py-3">
                      {formKey === 'tsrf' ? 'Project / Purpose' : 'Release'}
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Submission Date
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Assignment
                    </th>
                    <th scope="col" className="px-4 py-3">
                      SLA Intake
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {loading
                    ? Array.from({ length: 5 }).map((_, idx) => (
                        <tr key={idx} aria-hidden="true">
                          {['w-28', 'w-24', 'w-32', 'w-24', 'w-16', 'w-28', 'w-14'].map((w, i) => (
                            <td key={i} className="px-4 py-4">
                              <Skeleton className={cn('h-4', w)} />
                            </td>
                          ))}
                          <td className="px-4 py-4 text-right">
                            <Skeleton className="ml-auto h-8 w-16" />
                          </td>
                        </tr>
                      ))
                    : paginatedSubmissions.map((submission) => {
                        const { restricted, dept, proj, dateObj } = describeRow(submission);
                        const returned = isReturnedForRequester(submission);
                        return (
                          <tr
                            key={submission.id}
                            onClick={() => navigate(detailUrl(submission.id))}
                            className="cursor-pointer transition-colors hover:bg-muted/40 group"
                          >
                            <td className="px-4 py-3.5 font-semibold text-foreground">
                              <span className="font-mono text-primary font-bold group-hover:underline">
                                {submission.submissionNumber}
                              </span>
                              <div className="mt-1 text-xs text-muted-foreground font-normal">
                                {formName} · v{submission.version} {submission.versionName ?? ''} (
                                {submission.versionStatus})
                              </div>
                            </td>

                            <td className="px-4 py-3.5 font-medium text-foreground">
                              <div className="flex items-center gap-1.5">
                                <Building2
                                  className="h-3.5 w-3.5 text-primary shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate max-w-[160px] font-semibold">{dept}</span>
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-muted-foreground">
                              <span className="truncate max-w-[200px] block" title={proj}>
                                {proj || (restricted ? 'Restricted at this stage' : '—')}
                              </span>
                            </td>

                            <td className="px-4 py-3.5 text-muted-foreground whitespace-nowrap tabular-nums">
                              <div className="flex items-center gap-1.5">
                                <Calendar
                                  className="h-3.5 w-3.5 text-muted-foreground/70"
                                  aria-hidden="true"
                                />
                                <span>{dateObj.toLocaleDateString()}</span>
                                <span className="text-xs text-muted-foreground">
                                  {dateObj.toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <Badge
                                variant="outline"
                                className={`font-medium capitalize ${getStatusBadgeStyle(submission.status)}`}
                              >
                                {displayStatus(submission.status)}
                              </Badge>
                            </td>

                            <td className="px-4 py-3.5 text-muted-foreground">
                              <div className="flex items-center gap-1.5">
                                <User
                                  className="h-3.5 w-3.5 text-muted-foreground/70"
                                  aria-hidden="true"
                                />
                                <span className="max-w-[180px] truncate">
                                  {displayResponsibility(submission)}
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <SlaChip late={submission.isLate} />
                            </td>

                            <td
                              className="px-4 py-3.5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button
                                type="button"
                                variant={returned ? 'warning' : 'outline'}
                                size="sm"
                                className="h-8 gap-1.5 px-3 text-xs font-semibold"
                                onClick={() => openSubmission(submission)}
                                aria-label={`${returned ? 'Edit and resubmit' : 'View details for'} ${submission.submissionNumber}`}
                              >
                                {returned ? (
                                  <>
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                    <span>Edit &amp; Resubmit</span>
                                  </>
                                ) : (
                                  <>
                                    <span>View Details</span>
                                    <ArrowRight
                                      className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
                                      aria-hidden="true"
                                    />
                                  </>
                                )}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List View (Visible only on mobile screens < 768px) */}
            <div className="md:hidden">
              {loading ? (
                <div className="divide-y divide-border/60" aria-hidden="true">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-5 w-16 rounded-full" />
                      </div>
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-3 w-48" />
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="divide-y divide-border/60">
                  {paginatedSubmissions.map((submission) => {
                    const { restricted, dept, proj, dateObj } = describeRow(submission);
                    const returned = isReturnedForRequester(submission);
                    return (
                      <li
                        key={`m-${submission.id}`}
                        onClick={() => navigate(detailUrl(submission.id))}
                        className="p-4 space-y-3 cursor-pointer transition-colors hover:bg-muted/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-primary font-bold text-sm tracking-tight">
                              {submission.submissionNumber}
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-foreground font-semibold">
                              <Building2
                                className="h-3.5 w-3.5 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{dept}</span>
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={`font-medium capitalize text-xs shrink-0 ${getStatusBadgeStyle(submission.status)}`}
                          >
                            {displayStatus(submission.status)}
                          </Badge>
                        </div>

                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {proj || (restricted ? 'Restricted at this stage' : '—')}
                        </p>

                        <div className="grid grid-cols-2 gap-2 text-xs py-1.5 border-y border-border/50 text-muted-foreground">
                          <div className="flex items-center gap-1.5 tabular-nums">
                            <Calendar
                              className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{dateObj.toLocaleDateString()}</span>
                          </div>
                          <div className="flex items-center justify-end">
                            <SlaChip late={submission.isLate} />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                            <User
                              className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">{displayResponsibility(submission)}</span>
                          </div>
                          <Button
                            type="button"
                            variant={returned ? 'warning' : 'outline'}
                            size="sm"
                            className="h-9 shrink-0 gap-1.5 px-3 text-xs font-semibold"
                            onClick={(e) => {
                              e.stopPropagation();
                              openSubmission(submission);
                            }}
                            aria-label={`${returned ? 'Edit and resubmit' : 'View'} ${submission.submissionNumber}`}
                          >
                            {returned ? (
                              <>
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </>
                            ) : (
                              <>
                                <span>View</span>
                                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              </>
                            )}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}

        {/* ─── Pagination Footer Bar ─── */}
        {!loading && !error && totalItems > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border/60 bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 tabular-nums">
              <span>
                Showing <strong className="text-foreground">{startIndex + 1}</strong> to{' '}
                <strong className="text-foreground">{endIndex}</strong> of{' '}
                <strong className="text-foreground">{totalItems}</strong> requests
              </span>
              {isFiltered && (
                <Badge variant="secondary" className="text-xs">
                  Filtered
                </Badge>
              )}
            </div>

            <nav aria-label="Pagination" className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <label htmlFor="tracker-page-size">Rows</label>
                <Select
                  id="tracker-page-size"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-8 w-auto text-xs"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </Select>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage(1)}
                  aria-label="First Page"
                  title="First Page"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous Page"
                  title="Previous Page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>

                <span className="px-2 font-medium text-foreground tabular-nums">
                  Page {safeCurrentPage} of {totalPages}
                </span>

                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next Page"
                  title="Next Page"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  aria-label="Last Page"
                  title="Last Page"
                >
                  <ChevronsRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          </div>
        )}
      </Card>

      {showLegacyArchive && (
        <Dialog
          open={true}
          onOpenChange={(open) => !open && setShowLegacyArchive(false)}
          className="max-w-3xl"
        >
          <DialogHeader>
            <DialogTitle>Legacy TSRF Archive (Read-Only)</DialogTitle>
            <DialogDescription>
              Historical requests from the retired TSRF table. Submit all new requests through the
              configurable TSRF form.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="p-2.5 font-medium">Request #</th>
                  <th className="p-2.5 font-medium">Department</th>
                  <th className="p-2.5 font-medium">Project</th>
                  <th className="p-2.5 font-medium">Approval</th>
                  <th className="p-2.5 font-medium">Trip Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {legacyRows.map((row) => (
                  <tr key={row.id}>
                    <td className="p-2.5 font-mono font-medium">{row.requestNumber}</td>
                    <td className="p-2.5">{row.department}</td>
                    <td className="p-2.5 max-w-[200px] truncate">{row.projectName}</td>
                    <td className="p-2.5 capitalize">{row.approvalStatus.replace(/_/g, ' ')}</td>
                    <td className="p-2.5 capitalize">{row.tripStatus.replace(/_/g, ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowLegacyArchive(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </div>
  );
}

function SlaChip({ late }: { late: boolean }) {
  return late ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
      Late
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      On Time
    </span>
  );
}

function TrackerStat({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  loading,
}: {
  label: string;
  value: React.ReactNode;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  loading: boolean;
}) {
  return (
    <Card className="border-border/70 shadow-xs">
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <p className={cn('text-xs font-medium', TONE_TEXT[tone])}>{label}</p>
          {loading ? (
            <Skeleton className="h-8 w-14" />
          ) : (
            <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">{value}</p>
          )}
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        <div className={cn('shrink-0 rounded-xl p-2.5', TONE_SOFT[tone])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      </CardContent>
    </Card>
  );
}
export default TSRFSubmissionTracker;
