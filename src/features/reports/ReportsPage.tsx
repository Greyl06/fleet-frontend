import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  RefreshCw,
  SearchX,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { components, paths } from '@/api/generated-types';
import { useAuth } from '@/features/auth';
import { apiFetch } from '@/lib/api';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Dialog, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Combobox } from '@/components/ui/combobox';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

type SubmissionReport = components['schemas']['SubmissionReport'];
type ActivityReport = components['schemas']['ActivityReport'];
type Filters = NonNullable<paths['/api/reports/submissions']['get']['parameters']['query']>;
type Forms = paths['/api/reports/forms']['get']['responses'][200]['content']['application/json'];
type Evidence =
  paths['/api/reports/submissions/{id}/events']['get']['responses'][200]['content']['application/json'];
type ReportTab = 'submissions' | 'activity';
type BadgeVariant = NonNullable<BadgeProps['variant']>;

const statuses = [
  'draft',
  'in_review',
  'returned',
  'approved',
  'in_progress',
  'completed',
  'rejected',
  'cancelled',
];
const dateFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const readable = (value: string) => value.replace(/_/g, ' ');

/** Free-text filters are applied after the user pauses typing, not on every keystroke. */
const TEXT_FILTER_KEYS = new Set<keyof Filters>([
  'reference',
  'stage',
  'module',
  'action',
  'actorId',
  'actorRole',
]);
const TEXT_FILTER_DEBOUNCE_MS = 300;

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'neutral',
  in_review: 'info-soft',
  in_progress: 'info-soft',
  returned: 'warning-soft',
  approved: 'success-soft',
  completed: 'success-soft',
  rejected: 'destructive-soft',
  cancelled: 'neutral',
};

const SEVERITY_VARIANT: Record<string, BadgeVariant> = {
  critical: 'destructive-soft',
  warning: 'warning-soft',
  success: 'success-soft',
  info: 'neutral',
};

/** Human-readable text for a reportable field value (no raw JSON in the table). */
export function formatReportValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString('en-PH');
  if (Array.isArray(value)) {
    const items = value.map(formatReportValue).filter((item) => item !== '—');
    return items.length ? items.join(', ') : '—';
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, inner]) => inner !== null && inner !== undefined && inner !== '')
      .map(([key, inner]) => `${readable(key)}: ${formatReportValue(inner)}`);
    return entries.length ? entries.join('; ') : '—';
  }
  return String(value);
}

/** Form picker for the submissions report; always offers the built-in TSRF form. */
export function SearchableFormSelect({
  forms,
  value,
  onChange,
}: {
  forms: Forms;
  value?: string;
  onChange: (value: string) => void;
}) {
  const options = useMemo(() => {
    const list = [...forms];
    if (!list.some((f) => f.key === 'tsrf')) {
      list.unshift({ key: 'tsrf', name: 'Transportation Service Request Form' });
    }
    return list.map((f) => ({ value: f.key, label: f.name, description: f.key }));
  }, [forms]);

  return (
    <Combobox
      options={options}
      value={value}
      onChange={onChange}
      label="Form"
      listLabel="Forms"
      placeholder="Select form"
      fallbackLabel={value}
      searchLabel="Search forms"
      searchPlaceholder="Search forms..."
      emptyText={(search) => <>No forms match &quot;{search}&quot;</>}
      monoDescription
    />
  );
}

export function reportQuery(filters: Filters, page: number): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, String(value));
  query.set('page', String(page));
  query.set('pageSize', '25');
  return query.toString();
}

async function responseError(response: Response): Promise<Error> {
  const body = await response.json().catch(() => ({}));
  return new Error(
    body.error ??
      (response.status === 403
        ? 'You do not have access to this report.'
        : 'Unable to load report.'),
  );
}

function FilterField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div role="status" className="space-y-2 py-4">
      <span className="sr-only">Loading report...</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-md border border-border/60 p-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 flex-1" style={{ maxWidth: `${55 - ((i * 11) % 25)}%` }} />
          <Skeleton className="hidden h-4 w-20 sm:block" />
          <Skeleton className="hidden h-6 w-16 md:block" />
        </div>
      ))}
    </div>
  );
}

export function ReportsPage() {
  const { currentUser } = useAuth();
  const toast = useToast();
  const canAudit = currentUser?.role === 'system_admin' || currentUser?.role === 'auditor';
  const [tab, setTab] = useState<ReportTab>('submissions');
  // `filters` follows the inputs; `appliedFilters` is what the report is fetched with.
  const [filters, setFilters] = useState<Filters>({ formKey: 'tsrf' });
  const [appliedFilters, setAppliedFilters] = useState<Filters>({ formKey: 'tsrf' });
  const lastChangeWasText = useRef(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [forms, setForms] = useState<Forms>([]);
  const [report, setReport] = useState<SubmissionReport | ActivityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [selected, setSelected] = useState<SubmissionReport['rows'][number] | null>(null);
  // Keeps the dialog's content on screen while it animates closed.
  const lastSelected = useRef<SubmissionReport['rows'][number] | null>(null);
  if (selected) lastSelected.current = selected;
  const evidenceFor = selected ?? lastSelected.current;
  const [events, setEvents] = useState<Evidence>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [evidenceRevision, setEvidenceRevision] = useState(0);
  const query = reportQuery(appliedFilters, page);
  const idBase = useId();
  const fieldId = (name: string) => `${idBase}-${name}`;

  // Selects and dates apply at once; free text waits for a pause in typing.
  useEffect(() => {
    if (!lastChangeWasText.current) {
      setAppliedFilters(filters);
      return;
    }
    const timer = window.setTimeout(() => setAppliedFilters(filters), TEXT_FILTER_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    const controller = new AbortController();
    setForms([]);
    apiFetch('/api/reports/forms', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw await responseError(response);
        const options: Forms = await response.json();
        if (!controller.signal.aborted) setForms(options);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [currentUser?.id]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    // The previous report stays on screen (dimmed) until the new one arrives.
    if (tab === 'activity' && !canAudit) {
      setReport(null);
      setError('You do not have access to audit history.');
      setLoading(false);
      return () => controller.abort();
    }
    apiFetch(`/api/reports/${tab}?${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw await responseError(response);
        const result: SubmissionReport | ActivityReport = await response.json();
        if (!controller.signal.aborted) setReport(result);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setReport(null);
          setError(cause instanceof Error ? cause.message : 'Unable to load report.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tab, query, revision, currentUser?.id, canAudit]);

  useEffect(() => {
    setEvents([]);
    setEvidenceError('');
    if (!selected) return;
    const controller = new AbortController();
    setEvidenceLoading(true);
    apiFetch(`/api/reports/submissions/${selected.id}/events`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw await responseError(response);
        const result: Evidence = await response.json();
        if (!controller.signal.aborted) setEvents(result);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setEvidenceError(cause instanceof Error ? cause.message : 'Unable to load evidence.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setEvidenceLoading(false);
      });
    return () => controller.abort();
  }, [selected?.id, evidenceRevision]);

  function filter(key: keyof Filters, value: string) {
    lastChangeWasText.current = TEXT_FILTER_KEYS.has(key);
    setFilters((previous) => ({ ...previous, [key]: value || undefined }));
    setPage(1);
  }

  function resetFilters(next: Filters) {
    lastChangeWasText.current = false;
    setFilters(next);
    setPage(1);
  }

  function switchTab(next: ReportTab) {
    if (next === tab) return;
    setTab(next);
    // Different report shape: don't show the other tab's rows while the new one loads.
    setReport(null);
    setExportError('');
    resetFilters({ formKey: 'tsrf' });
    setSelected(null);
  }

  async function exportReport() {
    setExporting(true);
    setExportError('');
    try {
      const response = await apiFetch(`/api/reports/${tab}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(appliedFilters),
      });
      if (!response.ok) throw await responseError(response);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      const total = report?.meta.total;
      toast.success(
        typeof total === 'number'
          ? `Exported ${total.toLocaleString()} ${total === 1 ? 'record' : 'records'} to CSV.`
          : 'Report exported to CSV.',
      );
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'Unable to export report.');
    } finally {
      setExporting(false);
    }
  }

  const submissions = report && 'summary' in report ? report : null;
  const audit = report && !('summary' in report) ? report : null;
  const pageCount = Math.max(1, Math.ceil((report?.meta.total ?? 0) / 25));
  const isRefreshing = loading && report !== null;
  const hasActiveFilters = Object.entries(filters).some(
    ([key, value]) => key !== 'formKey' && Boolean(value),
  );

  const totals: Array<{ label: string; count: number | undefined; tone?: string }> = [
    { label: 'Matching', count: report?.meta.total },
    ...(submissions
      ? [
          { label: 'Pending', count: submissions.summary.pending },
          { label: 'Completed', count: submissions.summary.completed, tone: 'text-success' },
          { label: 'Returned', count: submissions.summary.returned, tone: 'text-warning' },
          { label: 'Rejected', count: submissions.summary.rejected, tone: 'text-destructive' },
          { label: 'Cancelled', count: submissions.summary.cancelled },
          { label: 'Late', count: submissions.summary.late, tone: 'text-warning' },
        ]
      : []),
  ];

  const tabItems = [
    { value: 'submissions' as const, label: 'Form Submissions', icon: FileText },
    ...(canAudit ? [{ value: 'activity' as const, label: 'Audit History', icon: ShieldCheck }] : []),
  ];

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Reports"
        icon={BarChart3}
        description="Submission register and audit history (Asia/Manila time)."
        actions={
          <>
            <Button
              variant="outline"
              size="icon-sm"
              title="Refresh report"
              aria-label="Refresh report"
              disabled={loading || exporting}
              onClick={() => setRevision((value) => value + 1)}
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || exporting || !report?.meta.total}
              loading={exporting}
              onClick={() => void exportReport()}
              className="gap-2"
            >
              {!exporting && <Download className="h-4 w-4" aria-hidden="true" />}
              {exporting ? 'Exporting...' : 'Export CSV'}
            </Button>
          </>
        }
      />

      {exportError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold">Export failed.</strong> {exportError}
            </span>
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void exportReport()} loading={exporting}>
              Retry export
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Dismiss export error"
              onClick={() => setExportError('')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      <TabList
        items={tabItems}
        value={tab}
        onValueChange={switchTab}
        label="Report views"
        idBase={`${idBase}-reports`}
      />

      <div {...tabPanelProps(`${idBase}-reports`, tab)} className="space-y-6 focus-visible:outline-none">
        <section aria-label="Report filters" className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            {tab === 'submissions' && (
              <div className="min-w-0 space-y-1.5">
                <span className="text-xs font-medium leading-none">Form</span>
                <SearchableFormSelect
                  forms={forms}
                  value={filters.formKey}
                  onChange={(value) => filter('formKey', value)}
                />
              </div>
            )}
            <FilterField id={fieldId('from')} label="From (Manila)">
              <Input
                id={fieldId('from')}
                type="date"
                value={filters.from ?? ''}
                onChange={(event) => filter('from', event.target.value)}
              />
            </FilterField>
            <FilterField id={fieldId('to')} label="To (Manila)">
              <Input
                id={fieldId('to')}
                type="date"
                value={filters.to ?? ''}
                onChange={(event) => filter('to', event.target.value)}
              />
            </FilterField>
            {tab === 'submissions' ? (
              <>
                <FilterField id={fieldId('status')} label="Status">
                  <Select
                    id={fieldId('status')}
                    value={filters.status ?? ''}
                    onChange={(event) => filter('status', event.target.value)}
                    className="h-9 text-sm"
                  >
                    <option value="">All statuses</option>
                    {statuses.map((status) => (
                      <option key={status} value={status}>
                        {readable(status)}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField id={fieldId('late')} label="Cutoff">
                  <Select
                    id={fieldId('late')}
                    value={filters.late ?? ''}
                    onChange={(event) => filter('late', event.target.value)}
                    className="h-9 text-sm"
                  >
                    <option value="">All requests</option>
                    <option value="true">Late</option>
                    <option value="false">On time</option>
                  </Select>
                </FilterField>
                <FilterField id={fieldId('reference')} label="Submission reference">
                  <Input
                    id={fieldId('reference')}
                    type="search"
                    value={filters.reference ?? ''}
                    onChange={(event) => filter('reference', event.target.value)}
                  />
                </FilterField>
                <FilterField id={fieldId('stage')} label="Stage">
                  <Input
                    id={fieldId('stage')}
                    type="search"
                    value={filters.stage ?? ''}
                    onChange={(event) => filter('stage', event.target.value)}
                  />
                </FilterField>
              </>
            ) : (
              <>
                <FilterField id={fieldId('module')} label="Module">
                  <Input
                    id={fieldId('module')}
                    type="search"
                    value={filters.module ?? ''}
                    onChange={(event) => filter('module', event.target.value)}
                  />
                </FilterField>
                <FilterField id={fieldId('action')} label="Action">
                  <Input
                    id={fieldId('action')}
                    type="search"
                    value={filters.action ?? ''}
                    onChange={(event) => filter('action', event.target.value)}
                  />
                </FilterField>
                <FilterField id={fieldId('severity')} label="Severity">
                  <Select
                    id={fieldId('severity')}
                    value={filters.severity ?? ''}
                    onChange={(event) => filter('severity', event.target.value)}
                    className="h-9 text-sm"
                  >
                    <option value="">All severities</option>
                    {['info', 'success', 'warning', 'critical'].map((severity) => (
                      <option key={severity} value={severity}>
                        {severity}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField id={fieldId('actorId')} label="Actor ID">
                  <Input
                    id={fieldId('actorId')}
                    type="search"
                    value={filters.actorId ?? ''}
                    onChange={(event) => filter('actorId', event.target.value)}
                  />
                </FilterField>
                <FilterField id={fieldId('actorRole')} label="Actor role">
                  <Input
                    id={fieldId('actorRole')}
                    type="search"
                    value={filters.actorRole ?? ''}
                    onChange={(event) => filter('actorRole', event.target.value)}
                  />
                </FilterField>
              </>
            )}
          </div>
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1"
              onClick={() => resetFilters({ formKey: filters.formKey })}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Clear Filters
            </Button>
          )}
        </section>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <span className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </span>
            <Button size="sm" variant="outline" onClick={() => setRevision((value) => value + 1)}>
              Retry
            </Button>
          </div>
        )}

        {report && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {report.meta.scope === 'own' ? 'My submissions' : 'Organization records'} · Asia/Manila
            </span>
            <span>
              {isRefreshing ? 'Updating…' : `Generated ${dateFormat.format(new Date(report.meta.generatedAt))}`}
            </span>
          </div>
        )}

        {!error && (
          <section aria-label="Report totals" aria-busy={loading}>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {totals.map(({ label, count, tone }) => (
                <div key={label} className="rounded-lg border border-border bg-card px-3 py-2">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd
                    className={cn(
                      'text-xl font-semibold tabular-nums',
                      typeof count === 'number' && count > 0 && tone,
                      isRefreshing && 'opacity-60',
                    )}
                  >
                    {typeof count === 'number' ? (
                      count.toLocaleString()
                    ) : loading ? (
                      <Skeleton className="mt-1 h-6 w-10" />
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <div aria-busy={loading} aria-label={tab === 'submissions' ? 'Form Submissions' : 'Audit History'} role="region">
          {loading && !report ? (
            <TableSkeleton />
          ) : !report ? null : report.rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No matching records"
              description={
                hasActiveFilters
                  ? 'Nothing matches these filters. Try widening the date range or clearing filters.'
                  : 'No records have been submitted for this report yet.'
              }
              action={
                hasActiveFilters ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => resetFilters({ formKey: filters.formKey })}
                  >
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div
              className={cn(
                'overflow-x-auto rounded-lg border border-border transition-opacity duration-150',
                isRefreshing && 'opacity-60',
              )}
            >
              {submissions && (
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      {[
                        'Reference / Version',
                        'Submitted',
                        'Status / Stage',
                        'Cutoff',
                        'Responsibility',
                        'Reportable Fields',
                      ].map((title) => (
                        <th key={title} scope="col" className="p-3 font-medium">
                          {title}
                        </th>
                      ))}
                      <th scope="col" className="p-3 font-medium">
                        <span className="sr-only">Evidence</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {submissions.rows.map((row) => (
                      <tr key={row.id} className="transition-colors hover:bg-muted/20">
                        <td className="p-3 font-medium">
                          <span className="block font-mono text-xs">{row.submissionNumber}</span>
                          <span className="text-xs text-muted-foreground">
                            {row.formName} / {row.versionName || `v${row.version}`}
                          </span>
                        </td>
                        <td className="whitespace-nowrap p-3 text-xs tabular-nums">
                          {dateFormat.format(new Date(row.createdAt))}
                        </td>
                        <td className="space-y-1 p-3">
                          <Badge variant={STATUS_VARIANT[row.status] ?? 'neutral'} className="capitalize">
                            {readable(row.status)}
                          </Badge>
                          <span className="block text-xs text-muted-foreground">
                            {readable(row.stage)}
                          </span>
                        </td>
                        <td className="p-3">
                          {row.isLate ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Late
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> On time
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-xs">
                          {row.currentAssignee
                            ? `${row.currentAssignee.name} (${readable(row.currentAssignee.role)})`
                            : row.currentResponsibleRoles.map(readable).join(', ') || '—'}
                        </td>
                        <td className="max-w-[280px] p-3">
                          <dl className="space-y-1 break-words text-xs">
                            {Object.entries(row.data).map(([key, value]) => (
                              <div key={key}>
                                <dt className="inline text-muted-foreground">{readable(key)}: </dt>
                                <dd className="inline">
                                  {row.labels[key] ?? formatReportValue(value)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </td>
                        <td className="p-3">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1.5"
                            title={`View workflow evidence for ${row.submissionNumber}`}
                            aria-label={`View workflow evidence for ${row.submissionNumber}`}
                            onClick={() => setSelected(row)}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden xl:inline">Evidence</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {audit && (
                <table className="w-full min-w-[800px] text-left text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      {[
                        'Timestamp',
                        'Actor / Role',
                        'Action',
                        'Module',
                        'Severity',
                        'Record Reference',
                      ].map((title) => (
                        <th key={title} scope="col" className="p-3 font-medium">
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {audit.rows.map((row) => (
                      <tr key={row.id} className="transition-colors hover:bg-muted/20">
                        <td className="whitespace-nowrap p-3 text-xs tabular-nums">
                          {dateFormat.format(new Date(row.createdAt))}
                        </td>
                        <td className="p-3">
                          <span className="block">{row.userName}</span>
                          <span className="text-xs capitalize text-muted-foreground">
                            {readable(row.userRole)}
                          </span>
                        </td>
                        <td className="p-3 capitalize">{readable(row.action)}</td>
                        <td className="p-3">{row.module}</td>
                        <td className="p-3">
                          <Badge
                            variant={SEVERITY_VARIANT[row.severity] ?? 'neutral'}
                            className="capitalize"
                          >
                            {row.severity === 'critical' && (
                              <AlertTriangle aria-hidden="true" />
                            )}
                            {row.severity}
                          </Badge>
                        </td>
                        <td className="break-all p-3 font-mono text-xs">
                          {row.submissionId || row.recordId || row.id}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        {report && (
          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular-nums">{report.meta.total.toLocaleString()} matching records</span>
            <nav aria-label="Report pages" className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous page"
                title="Previous page"
                disabled={page <= 1 || loading}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span className="tabular-nums" aria-live="polite">
                Page {page} of {pageCount}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next page"
                title="Next page"
                disabled={page >= pageCount || loading}
                onClick={() => setPage((value) => value + 1)}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </nav>
          </footer>
        )}
      </div>

      <Dialog open={selected !== null} onClose={() => setSelected(null)} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Workflow evidence</DialogTitle>
          <DialogDescription>
            {evidenceFor?.submissionNumber} / {evidenceFor?.versionName || `v${evidenceFor?.version}`}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          {evidenceLoading ? (
            <div role="status" className="space-y-3">
              <span className="sr-only">Loading evidence...</span>
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="space-y-1.5 border-l-2 border-border pl-3">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64 max-w-full" />
                </div>
              ))}
            </div>
          ) : evidenceError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <span>{evidenceError}</span>
              <Button size="sm" variant="outline" onClick={() => setEvidenceRevision((v) => v + 1)}>
                Retry
              </Button>
            </div>
          ) : events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No workflow events recorded.</p>
          ) : (
            <ol className="space-y-4">
              {events.map((event) => (
                <li key={event.id} className="border-l-2 border-primary/40 pl-3">
                  <p className="text-sm font-medium capitalize">{readable(event.action)}</p>
                  <p className="text-xs text-muted-foreground">
                    {event.actorName} · <span className="capitalize">{readable(event.actorRole)}</span> ·{' '}
                    <time dateTime={event.createdAt} className="tabular-nums">
                      {dateFormat.format(new Date(event.createdAt))}
                    </time>
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs">
                    {event.fromStage ? readable(event.fromStage) : 'Start'}
                    <ChevronRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                    {readable(event.toStage)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Dialog>
    </div>
  );
}
