import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { downloadCsv, toCsv } from '@/lib/csv';
import {
  TrendingUp,
  AlertTriangle,
  AlertCircle,
  Download,
  Search,
  SearchX,
  RotateCw,
  Gauge,
  DollarSign,
  Truck,
  Building,
  Calendar,
  Wrench,
  ChevronRight,
  Info,
  ShieldAlert,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import { TONE_BAR, TONE_TEXT, type Tone } from '@/lib/tones';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Pagination } from '@/components/ui/pagination';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { Dialog, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

export interface VehicleTcoMetric {
  vehicleId: string;
  plateNumber: string;
  model: string;
  vehicleType: string;
  assignedDriver: string | null;
  currentKm: number;
  lastPmsKm: number;
  status: string;
  repairSpend: number;
  pmsSpend: number;
  workOrderCount: number;
  pmsCompletedCount: number;
  department?: string | null;
  totalMaintenanceSpend: number;
  costPerKm: number;
  costRating: 'optimal' | 'elevated' | 'critical_outlier';
  benchmarkComparisonPct: number;
}

export interface TypeAggregation {
  vehicleType: string;
  vehicleCount: number;
  totalKm: number;
  totalSpend: number;
  averageCostPerKm: number;
}

export interface DepartmentAggregation {
  department: string;
  vehicleCount: number;
  totalSpend: number;
  totalKm: number;
  averageCostPerKm: number;
}

export interface MonthlySpendTrend {
  monthKey: string;
  monthLabel: string;
  repairSpend: number;
  pmsSpend: number;
  totalSpend: number;
  workOrderCount: number;
}

export interface FleetTcoSummary {
  fleetAverageCpk: number;
  totalFleetSpend: number;
  totalFleetKm: number;
  totalVehicles: number;
  activeVehicles: number;
  criticalOutliersCount: number;
  highestCpkVehicle: {
    plateNumber: string;
    model: string;
    costPerKm: number;
    totalSpend: number;
  } | null;
  metrics: VehicleTcoMetric[];
  byVehicleType: TypeAggregation[];
  byDepartment: DepartmentAggregation[];
  monthlyTrend: MonthlySpendTrend[];
  outlierWatchlist: VehicleTcoMetric[];
  unpricedMaintenanceCount?: number;
}

export interface VehicleDetailResponse {
  vehicle: {
    id: string;
    plateNumber: string;
    model: string;
    vehicleType: string;
    currentKm: number;
    lastPmsKm: number;
    assignedDriver: string | null;
    status: string;
  };
  costSummary: {
    currentKm: number;
    totalRepairSpend: number;
    totalPmsSpend: number;
    totalMaintenanceSpend: number;
    costPerKm: number;
    workOrderCount: number;
    completedPmsCount: number;
  };
  workOrders: Array<{
    id: string;
    workOrderNumber: string;
    description: string;
    status: string;
    cost: number;
    prNumber: string | null;
    prStatus: string | null;
    createdAt: string;
  }>;
  pmsHistory: Array<{
    id: string;
    pmsKm: number;
    status: string;
    actualCost?: number | null;
    notes: string | null;
    completedAt: string | null;
  }>;
}

const VEHICLE_TYPE_LABELS: Record<string, string> = {
  commuter_van: 'Commuter Van',
  truck_4w: '4W Truck',
  truck_6w: '6W Forward Truck',
  truck_10w: '10W Heavy Truck',
  container_unit: 'Container Unit',
  '3pl_provider': '3PL Partner Fleet',
};

/**
 * One source of truth for the cost-rating thresholds, as a ratio of the vehicle's cost/km to the
 * fleet average. Mirrors the backend's evaluateCostRating (fleet-backend/src/domain/tco.ts) and
 * drives bar colours, filter labels, KPI copy and the legend so they can never disagree.
 */
const ELEVATED_RATIO = 1.15;
const OUTLIER_RATIO = 1.35;
const pctOf = (ratio: number) => `${Math.round(ratio * 100)}%`;

type CostRating = VehicleTcoMetric['costRating'];

const RATING_META: Record<CostRating, { label: string; variant: BadgeVariant; tone: Tone }> = {
  optimal: { label: 'Optimal', variant: 'success-soft', tone: 'success' },
  elevated: { label: 'Elevated', variant: 'warning-soft', tone: 'warning' },
  critical_outlier: { label: 'Critical outlier', variant: 'destructive-soft', tone: 'danger' },
};

/** Tone for a cost/km figure relative to the fleet average (same thresholds as the ratings). */
function cpkTone(cpk: number, fleetAverage: number): Tone {
  if (fleetAverage <= 0) return 'primary';
  const ratio = cpk / fleetAverage;
  if (ratio > OUTLIER_RATIO) return 'danger';
  if (ratio > ELEVATED_RATIO) return 'warning';
  return 'primary';
}

const peso = (value: number) => `₱${value.toLocaleString('en-PH')}`;
const pesoPerKm = (value: number) => `₱${value.toFixed(2)}`;

function RatingBadge({ rating, short = false }: { rating: CostRating; short?: boolean }) {
  const meta = RATING_META[rating] ?? RATING_META.optimal;
  return (
    <Badge variant={meta.variant}>{short && rating === 'critical_outlier' ? 'Outlier' : meta.label}</Badge>
  );
}

function RatingLegend() {
  return (
    <ul
      aria-label="Cost rating thresholds"
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground"
    >
      <li className="flex items-center gap-1.5">
        <span className={cn('h-2 w-2 rounded-full', TONE_BAR.success)} aria-hidden="true" />
        Optimal: up to {pctOf(ELEVATED_RATIO)} of fleet avg.
      </li>
      <li className="flex items-center gap-1.5">
        <span className={cn('h-2 w-2 rounded-full', TONE_BAR.warning)} aria-hidden="true" />
        Elevated: {pctOf(ELEVATED_RATIO)}–{pctOf(OUTLIER_RATIO)}
      </li>
      <li className="flex items-center gap-1.5">
        <span className={cn('h-2 w-2 rounded-full', TONE_BAR.danger)} aria-hidden="true" />
        Critical outlier: above {pctOf(OUTLIER_RATIO)}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 bg-foreground/70" aria-hidden="true" />
        Fleet average
      </li>
    </ul>
  );
}

/**
 * Horizontal bar scaled honestly against `max` (zero draws no bar). Width animates with
 * transform, not layout, and only when the value changes.
 */
function Bar({
  value,
  max,
  tone = 'primary',
  reference,
  label,
}: {
  value: number;
  max: number;
  tone?: Tone;
  /** Optional marker (e.g. the fleet average) on the same scale. */
  reference?: number;
  label: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const refRatio =
    reference !== undefined && max > 0 ? Math.min(1, Math.max(0, reference / max)) : null;
  return (
    <div
      role="img"
      aria-label={label}
      className="relative h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn(
          'h-full w-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-[250ms] ease-out',
          TONE_BAR[tone],
        )}
        style={{ transform: `scaleX(${ratio})` }}
      />
      {refRatio !== null && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 w-0.5 bg-foreground/70"
          style={{ left: `calc(${refRatio * 100}% - 1px)` }}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  icon: Icon,
  value,
  unit,
  footnote,
  tone,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  value: React.ReactNode;
  unit?: string;
  footnote: React.ReactNode;
  tone?: Tone;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-2 flex items-center justify-between text-muted-foreground">
        <h3 className="text-xs font-medium">{label}</h3>
        <Icon className={cn('h-4 w-4', tone ? TONE_TEXT[tone] : 'text-muted-foreground')} aria-hidden="true" />
      </div>
      <p className="flex items-baseline gap-1.5">
        <span
          className={cn(
            'text-3xl font-semibold tracking-tight tabular-nums',
            tone ? TONE_TEXT[tone] : 'text-foreground',
          )}
        >
          {value}
        </span>
        {unit && <span className="text-xs font-medium text-muted-foreground">{unit}</span>}
      </p>
      <div className="mt-2 text-xs text-muted-foreground">{footnote}</div>
    </div>
  );
}

function ChartCard({
  title,
  icon: Icon,
  meta,
  description,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  meta: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          {title}
        </h2>
        <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>
      </div>
      <p className="mb-4 text-xs text-muted-foreground">{description}</p>
      {children}
    </section>
  );
}

const timeFormat = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' });

export function AnalyticsPage() {
  const toast = useToast();
  const [data, setData] = useState<FleetTcoSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [selectedRating, setSelectedRating] = useState('all');
  const [sortBy, setSortBy] = useState<'cpk_desc' | 'cpk_asc' | 'spend_desc' | 'km_desc' | 'plate'>(
    'cpk_desc',
  );

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Vehicle Drilldown Modal
  const [drilldownVehicleId, setDrilldownVehicleId] = useState<string | null>(null);
  const [drilldownDetail, setDrilldownDetail] = useState<VehicleDetailResponse | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [drilldownError, setDrilldownError] = useState<string | null>(null);

  // Fetch summary
  const fetchTcoData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/analytics/tco');
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      const summary: FleetTcoSummary = await res.json();
      setData(summary);
      setLoadedAt(new Date());
    } catch (err: unknown) {
      const e = err as Error;
      setError(e.message || 'Failed to load TCO analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTcoData();
  }, [fetchTcoData]);

  // Fetch drilldown detail when modal opens
  const loadDrilldown = useCallback(async (vehicleId: string) => {
    setDrilldownLoading(true);
    setDrilldownDetail(null);
    setDrilldownError(null);
    try {
      const res = await apiFetch(`/api/analytics/vehicles/${encodeURIComponent(vehicleId)}`);
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      const detail: VehicleDetailResponse = await res.json();
      setDrilldownDetail(detail);
    } catch (err: unknown) {
      setDrilldownError(
        (err as Error)?.message || "Couldn't load this vehicle's maintenance records.",
      );
    } finally {
      setDrilldownLoading(false);
    }
  }, []);

  const handleOpenDrilldown = useCallback(
    (vehicleId: string) => {
      setDrilldownVehicleId(vehicleId);
      void loadDrilldown(vehicleId);
    },
    [loadDrilldown],
  );

  // Filtered & Sorted vehicle list
  const filteredMetrics = useMemo(() => {
    if (!data?.metrics) return [];
    let list = [...data.metrics];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (m) =>
          m.plateNumber.toLowerCase().includes(q) ||
          m.model.toLowerCase().includes(q) ||
          (m.assignedDriver && m.assignedDriver.toLowerCase().includes(q)) ||
          (m.department && m.department.toLowerCase().includes(q)),
      );
    }

    if (selectedType !== 'all') {
      list = list.filter((m) => m.vehicleType === selectedType);
    }

    if (selectedRating !== 'all') {
      list = list.filter((m) => m.costRating === selectedRating);
    }

    list.sort((a, b) => {
      if (sortBy === 'cpk_desc') return b.costPerKm - a.costPerKm;
      if (sortBy === 'cpk_asc') return a.costPerKm - b.costPerKm;
      if (sortBy === 'spend_desc') return b.totalMaintenanceSpend - a.totalMaintenanceSpend;
      if (sortBy === 'km_desc') return b.currentKm - a.currentKm;
      return a.plateNumber.localeCompare(b.plateNumber);
    });

    return list;
  }, [data, searchQuery, selectedType, selectedRating, sortBy]);

  // Paginated vehicles
  const paginatedMetrics = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredMetrics.slice(start, start + pageSize);
  }, [filteredMetrics, currentPage, pageSize]);

  const hasFilters = searchQuery.trim() !== '' || selectedType !== 'all' || selectedRating !== 'all';
  const clearFilters = () => {
    setSearchQuery('');
    setSelectedType('all');
    setSelectedRating('all');
    setCurrentPage(1);
  };

  // CSV export of exactly the rows the register shows (current search/filters/sort).
  const handleExportCsv = useCallback(() => {
    if (filteredMetrics.length === 0) return;
    const headers = [
      'Plate Number',
      'Model',
      'Vehicle Type',
      'Department',
      'Assigned Driver',
      'Current KM',
      'Total Maintenance Spend (PHP)',
      'Repair Spend (PHP)',
      'PMS Spend (PHP)',
      'Work Orders Count',
      'Completed PMS Count',
      'Cost per KM (PHP/KM)',
      'Cost Rating',
      'Benchmark Comparison (%)',
    ];

    const rows = filteredMetrics.map((m) => [
      m.plateNumber,
      m.model,
      VEHICLE_TYPE_LABELS[m.vehicleType] || m.vehicleType,
      m.department || 'Fleet Operations',
      m.assignedDriver || 'Unassigned',
      m.currentKm,
      m.totalMaintenanceSpend,
      m.repairSpend,
      m.pmsSpend,
      m.workOrderCount,
      m.pmsCompletedCount,
      m.costPerKm.toFixed(2),
      m.costRating,
      `${m.benchmarkComparisonPct}%`,
    ]);

    downloadCsv(
      `fleet_tco_report_${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv([headers, ...rows]),
    );
    const total = data?.metrics.length ?? filteredMetrics.length;
    toast.success(
      filteredMetrics.length === total
        ? `Exported ${total} ${total === 1 ? 'vehicle' : 'vehicles'} to CSV.`
        : `Exported ${filteredMetrics.length} of ${total} vehicles (current filters) to CSV.`,
    );
  }, [data, filteredMetrics, toast]);

  const drilldownMetric = data?.metrics.find((m) => m.vehicleId === drilldownVehicleId);
  const drilldownPlate = drilldownDetail?.vehicle.plateNumber ?? drilldownMetric?.plateNumber;
  const drilldownModel = drilldownDetail?.vehicle.model ?? drilldownMetric?.model;
  const drilldownType = drilldownDetail?.vehicle.vehicleType ?? drilldownMetric?.vehicleType ?? '';

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Fleet TCO & Maintenance Cost-per-Kilometer"
        icon={TrendingUp}
        badge={<Badge variant="primary-soft">Executive Analytics</Badge>}
        description="Total cost of ownership benchmarks, repair spend by category and department, and high-cost vehicle outliers."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchTcoData()}
              disabled={loading}
              aria-busy={loading || undefined}
              className="gap-2"
            >
              <RotateCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={handleExportCsv}
              disabled={filteredMetrics.length === 0}
              className="gap-2"
              title={
                hasFilters
                  ? 'Exports the vehicles that match the current filters'
                  : 'Exports every vehicle in the register'
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {hasFilters ? `Export CSV (${filteredMetrics.length})` : 'Export CSV'}
            </Button>
          </>
        }
      />

      {/* First load */}
      {loading && !data && (
        <div role="status" className="space-y-6">
          <span className="sr-only">Loading fleet analytics…</span>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-3 w-40" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-56 rounded-xl" />
            ))}
          </div>
        </div>
      )}

      {/* Failed first load */}
      {error && !data && !loading && (
        <EmptyState
          tone="error"
          icon={AlertCircle}
          title="Couldn't load fleet analytics"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={() => void fetchTcoData()}>
              Retry
            </Button>
          }
        />
      )}

      {/* Refresh failed: keep showing the last good data, clearly marked as stale */}
      {error && data && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <span className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold">Couldn't refresh.</strong> Showing data from{' '}
              {loadedAt ? timeFormat.format(loadedAt) : 'the last successful load'}. ({error})
            </span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void fetchTcoData()} loading={loading}>
            Retry
          </Button>
        </div>
      )}

      {data && (
        <>
          {(data.unpricedMaintenanceCount ?? 0) > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg border border-info/30 bg-info/10 px-4 py-2.5 text-xs text-foreground">
              <Info className="h-4 w-4 shrink-0 text-info mt-0.5" aria-hidden="true" />
              <p>
                <strong>{data.unpricedMaintenanceCount}</strong> completed repair/PMS record(s) have
                no recorded cost yet (counted as ₱0; no estimated placeholders are added).
              </p>
            </div>
          )}
          {/* Executive KPIs */}
          <section aria-labelledby="analytics-kpis" className="space-y-3">
            <h2 id="analytics-kpis" className="sr-only">
              Key figures
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Fleet avg. cost / KM"
                icon={TrendingUp}
                value={pesoPerKm(data.fleetAverageCpk)}
                unit="/ km"
                footnote={
                  <span className="flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Across <span className="tabular-nums">{data.totalFleetKm.toLocaleString()}</span>{' '}
                      recorded KM
                    </span>
                  </span>
                }
              />
              <StatCard
                label="Total fleet spend"
                icon={DollarSign}
                value={peso(data.totalFleetSpend)}
                footnote="Approved PRs and completed PMS"
              />
              <StatCard
                label="Total tracked distance"
                icon={Gauge}
                value={data.totalFleetKm.toLocaleString()}
                unit="KM"
                footnote={
                  <span className="tabular-nums">
                    {data.activeVehicles} active / {data.totalVehicles} registered units
                  </span>
                }
              />
              <StatCard
                label="High-cost outliers"
                icon={ShieldAlert}
                value={data.criticalOutliersCount}
                unit={data.criticalOutliersCount === 1 ? 'unit flagged' : 'units flagged'}
                tone={data.criticalOutliersCount > 0 ? 'warning' : undefined}
                footnote={
                  data.criticalOutliersCount > 0 ? (
                    <span className="font-medium text-warning">
                      Above {pctOf(OUTLIER_RATIO)} of the fleet average cost/km
                    </span>
                  ) : (
                    <span className="font-medium text-success">All units within normal range</span>
                  )
                }
              />
            </div>
          </section>

          {/* Outlier watchlist */}
          {data.outlierWatchlist.length > 0 && (
            <section
              aria-labelledby="analytics-watchlist"
              className="space-y-3 rounded-xl border border-warning/30 bg-warning/5 p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
                  <div className="min-w-0">
                    <h2 id="analytics-watchlist" className="text-sm font-semibold text-foreground">
                      High-cost vehicle watchlist
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      These vehicles cost more than {pctOf(OUTLIER_RATIO)} of the fleet average per
                      kilometer. Review them for a mechanical overhaul or fleet renewal.
                    </p>
                  </div>
                </div>
                <Badge variant="warning-soft" className="tabular-nums">
                  {data.outlierWatchlist.length} monitored
                </Badge>
              </div>

              <ul className="grid grid-cols-1 gap-3 pt-1 md:grid-cols-2 lg:grid-cols-3">
                {data.outlierWatchlist.map((item) => (
                  <li
                    key={item.vehicleId}
                    className="flex flex-col justify-between rounded-lg border border-warning/20 bg-background p-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-mono text-sm font-bold text-foreground">
                          {item.plateNumber}
                        </h3>
                        <Badge variant="destructive-soft" className="tabular-nums">
                          {pesoPerKm(item.costPerKm)} / km
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.model}</p>
                      <dl className="mt-2.5 space-y-1 text-xs">
                        <div className="flex justify-between text-muted-foreground">
                          <dt>Total spend</dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {peso(item.totalMaintenanceSpend)}
                          </dd>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                          <dt>Recorded odometer</dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {item.currentKm.toLocaleString()} KM
                          </dd>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                          <dt>Benchmark gap</dt>
                          <dd className="flex items-center font-semibold text-warning tabular-nums">
                            <ArrowUpRight className="mr-0.5 h-3 w-3" aria-hidden="true" />+
                            {item.benchmarkComparisonPct}% vs avg
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleOpenDrilldown(item.vehicleId)}
                      className="mt-3 h-9 justify-between text-primary hover:bg-primary/10"
                      aria-label={`Inspect repair history for ${item.plateNumber}`}
                    >
                      <span>Inspect repair history</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Benchmarks and distribution */}
          <div className="space-y-3">
            <RatingLegend />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <ChartCard
                title="Cost/km by vehicle category"
                icon={Truck}
                meta="PHP / KM"
                description="Average cost per kilometer for each chassis type, against the fleet average."
              >
                {(() => {
                  const maxCpk = Math.max(
                    ...data.byVehicleType.map((t) => t.averageCostPerKm),
                    data.fleetAverageCpk,
                    0,
                  );
                  return (
                    <ul className="space-y-3.5">
                      {data.byVehicleType.map((type) => {
                        const label = VEHICLE_TYPE_LABELS[type.vehicleType] || type.vehicleType;
                        return (
                          <li key={type.vehicleType} className="space-y-1.5">
                            <div className="flex justify-between gap-2 text-xs">
                              <span className="font-medium text-foreground">{label}</span>
                              <span className="font-semibold text-foreground tabular-nums">
                                {pesoPerKm(type.averageCostPerKm)} / km
                              </span>
                            </div>
                            <Bar
                              value={type.averageCostPerKm}
                              max={maxCpk}
                              reference={data.fleetAverageCpk}
                              tone={cpkTone(type.averageCostPerKm, data.fleetAverageCpk)}
                              label={`${label}: ${pesoPerKm(type.averageCostPerKm)} per km; fleet average ${pesoPerKm(data.fleetAverageCpk)}`}
                            />
                            <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                              <span>
                                {type.vehicleCount} {type.vehicleCount === 1 ? 'vehicle' : 'vehicles'}
                              </span>
                              <span>{peso(type.totalSpend)} spend</span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  );
                })()}
              </ChartCard>

              <ChartCard
                title="Monthly maintenance spend"
                icon={Calendar}
                meta="Last 6 months"
                description="Approved repair PRs and routine PMS spend per month."
              >
                {(() => {
                  const maxMonthSpend = Math.max(...data.monthlyTrend.map((m) => m.totalSpend), 0);
                  return (
                    <ul className="space-y-3">
                      {data.monthlyTrend.map((m) => (
                        <li key={m.monthKey} className="space-y-1">
                          <div className="flex justify-between gap-2 text-xs">
                            <span className="font-medium text-foreground">{m.monthLabel}</span>
                            <span className="font-semibold text-foreground tabular-nums">
                              {peso(m.totalSpend)}
                            </span>
                          </div>
                          <Bar
                            value={m.totalSpend}
                            max={maxMonthSpend}
                            label={`${m.monthLabel}: ${peso(m.totalSpend)}`}
                          />
                          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                            <span>
                              {m.workOrderCount} work {m.workOrderCount === 1 ? 'order' : 'orders'}
                            </span>
                            <span>PMS: {peso(m.pmsSpend)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </ChartCard>

              <ChartCard
                title="Spend by department"
                icon={Building}
                meta="Share of total"
                description="Maintenance spend attributed to each requesting business unit."
              >
                <ul className="space-y-3">
                  {data.byDepartment.map((dept) => {
                    const totalAllSpend = Math.max(data.totalFleetSpend, 0);
                    const sharePct =
                      totalAllSpend > 0 ? Math.round((dept.totalSpend / totalAllSpend) * 100) : 0;
                    return (
                      <li
                        key={dept.department}
                        className="space-y-1.5 rounded-lg border border-border/60 bg-muted/30 p-2.5"
                      >
                        <div className="flex justify-between gap-2 text-xs font-semibold">
                          <span className="text-foreground">{dept.department}</span>
                          <span className="text-foreground tabular-nums">{peso(dept.totalSpend)}</span>
                        </div>
                        <Bar
                          value={dept.totalSpend}
                          max={totalAllSpend}
                          label={`${dept.department}: ${sharePct}% of total spend`}
                        />
                        <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                          <span>
                            {dept.vehicleCount} assigned {dept.vehicleCount === 1 ? 'unit' : 'units'}
                          </span>
                          <span>{sharePct}% of total</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </ChartCard>
            </div>
          </div>

          {/* Vehicle TCO register */}
          <section
            aria-labelledby="analytics-register"
            className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
          >
            <div className="space-y-4 border-b border-border/70 p-5">
              <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                <div>
                  <h2 id="analytics-register" className="text-base font-semibold text-foreground">
                    Vehicle cost of ownership register
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Lifecycle cost, distance driven, and cost-per-kilometer rating for each vehicle.
                  </p>
                </div>
                <p className="text-xs font-medium text-muted-foreground tabular-nums" aria-live="polite">
                  Showing {filteredMetrics.length} of {data.metrics.length} vehicles
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label="Search vehicles"
                    placeholder="Search plate, model, driver..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-9 pl-9 text-sm"
                  />
                </div>

                <Select
                  aria-label="Filter by vehicle type"
                  value={selectedType}
                  onChange={(e) => {
                    setSelectedType(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-9 text-sm"
                >
                  <option value="all">All vehicle types</option>
                  {Object.entries(VEHICLE_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>

                <Select
                  aria-label="Filter by cost rating"
                  value={selectedRating}
                  onChange={(e) => {
                    setSelectedRating(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-9 text-sm"
                >
                  <option value="all">All cost ratings</option>
                  <option value="optimal">Optimal (up to {pctOf(ELEVATED_RATIO)} of avg)</option>
                  <option value="elevated">
                    Elevated ({pctOf(ELEVATED_RATIO)}–{pctOf(OUTLIER_RATIO)} of avg)
                  </option>
                  <option value="critical_outlier">
                    Critical outlier (above {pctOf(OUTLIER_RATIO)} of avg)
                  </option>
                </Select>

                <Select
                  aria-label="Sort vehicles"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(
                      e.target.value as 'cpk_desc' | 'cpk_asc' | 'spend_desc' | 'km_desc' | 'plate',
                    );
                    setCurrentPage(1);
                  }}
                  className="h-9 text-sm"
                >
                  <option value="cpk_desc">Highest cost / KM first</option>
                  <option value="cpk_asc">Lowest cost / KM first</option>
                  <option value="spend_desc">Highest total spend first</option>
                  <option value="km_desc">Highest mileage first</option>
                  <option value="plate">Plate number (A–Z)</option>
                </Select>
              </div>
              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters} className="gap-1">
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
                </Button>
              )}
            </div>

            {filteredMetrics.length === 0 ? (
              <EmptyState
                className="m-5"
                icon={hasFilters ? SearchX : Wrench}
                title={hasFilters ? 'No vehicles match these filters' : 'No vehicles in the register yet'}
                description={
                  hasFilters
                    ? 'Try clearing the search or choosing a different category or rating.'
                    : 'Vehicles appear here once they have recorded mileage or maintenance spend.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Clear Filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-medium">Vehicle unit</th>
                        <th scope="col" className="px-4 py-3 font-medium">Type / department</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">Current KM</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">Total spend</th>
                        <th scope="col" className="px-4 py-3 text-center font-medium">Work orders / PMS</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">Cost / KM</th>
                        <th scope="col" className="px-4 py-3 text-center font-medium">Rating</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {paginatedMetrics.map((row) => (
                        <tr key={row.vehicleId} className="transition-colors hover:bg-muted/30">
                          <th scope="row" className="px-4 py-3 text-left font-normal">
                            <span className="block font-mono font-bold text-foreground">
                              {row.plateNumber}
                            </span>
                            <span className="block max-w-[160px] truncate text-xs text-muted-foreground">
                              {row.model}
                            </span>
                          </th>
                          <td className="px-4 py-3">
                            <span className="block font-medium text-foreground">
                              {VEHICLE_TYPE_LABELS[row.vehicleType] || row.vehicleType}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {row.department || 'Fleet Operations'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-foreground tabular-nums whitespace-nowrap">
                            {row.currentKm.toLocaleString()} KM
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-foreground tabular-nums whitespace-nowrap">
                            {peso(row.totalMaintenanceSpend)}
                          </td>
                          <td className="px-4 py-3 text-center text-muted-foreground tabular-nums whitespace-nowrap">
                            {row.workOrderCount} WOs · {row.pmsCompletedCount} PMS
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <span className="block font-mono font-bold text-foreground tabular-nums">
                              {pesoPerKm(row.costPerKm)}
                            </span>
                            <span
                              className={cn(
                                'block text-xs font-medium tabular-nums',
                                row.benchmarkComparisonPct > 0 ? 'text-warning' : 'text-success',
                              )}
                            >
                              {row.benchmarkComparisonPct > 0 ? '+' : ''}
                              {row.benchmarkComparisonPct}% vs avg
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <RatingBadge rating={row.costRating} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenDrilldown(row.vehicleId)}
                              className="text-primary hover:bg-primary/10"
                              aria-label={`Inspect ${row.plateNumber}`}
                            >
                              Inspect
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className="divide-y divide-border md:hidden">
                  {paginatedMetrics.map((row) => (
                    <li key={row.vehicleId} className="space-y-3 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-mono text-sm font-bold text-foreground">
                            {row.plateNumber}
                          </h3>
                          <p className="truncate text-xs text-muted-foreground">{row.model}</p>
                        </div>
                        <RatingBadge rating={row.costRating} short />
                      </div>

                      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                        <div>
                          <dt className="text-muted-foreground">Cost / KM</dt>
                          <dd className="font-mono text-sm font-bold text-foreground tabular-nums">
                            {pesoPerKm(row.costPerKm)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Total spend</dt>
                          <dd className="text-sm font-bold text-foreground tabular-nums">
                            {peso(row.totalMaintenanceSpend)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Current KM</dt>
                          <dd className="font-medium text-foreground tabular-nums">
                            {row.currentKm.toLocaleString()} KM
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Work orders</dt>
                          <dd className="font-medium text-foreground tabular-nums">
                            {row.workOrderCount} {row.workOrderCount === 1 ? 'repair' : 'repairs'}
                          </dd>
                        </div>
                      </dl>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenDrilldown(row.vehicleId)}
                        className="h-10 w-full justify-center gap-1.5"
                      >
                        <span>Inspect maintenance timeline</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-border bg-card p-4">
                  <Pagination
                    currentPage={currentPage}
                    totalItems={filteredMetrics.length}
                    itemsPerPage={pageSize}
                    itemsPerPageOptions={[5, 10, 25, 50]}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={(newSize: number) => {
                      setPageSize(newSize);
                      setCurrentPage(1);
                    }}
                  />
                </div>
              </>
            )}
          </section>
        </>
      )}

      {/* Drilldown: vehicle maintenance timeline and cost breakdown */}
      <Dialog
        open={Boolean(drilldownVehicleId)}
        onOpenChange={(open) => {
          if (!open) {
            setDrilldownVehicleId(null);
            setDrilldownDetail(null);
            setDrilldownError(null);
          }
        }}
        className="max-w-2xl max-h-[85vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wrench className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Maintenance history
              {drilldownPlate && (
                <>
                  : <span className="font-mono text-primary">{drilldownPlate}</span>
                </>
              )}
            </span>
          </DialogTitle>
          {(drilldownModel || drilldownType) && (
            <DialogDescription>
              {[drilldownModel, VEHICLE_TYPE_LABELS[drilldownType] || drilldownType]
                .filter(Boolean)
                .join(' · ')}
            </DialogDescription>
          )}
        </DialogHeader>

        {drilldownLoading && (
          <div role="status" className="space-y-4">
            <span className="sr-only">Loading vehicle expenditure records…</span>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
            <Skeleton className="h-24" />
            <Skeleton className="h-16" />
          </div>
        )}

        {drilldownError && !drilldownLoading && (
          <EmptyState
            tone="error"
            icon={AlertCircle}
            title="Couldn't load this vehicle's records"
            description={drilldownError}
            action={
              drilldownVehicleId ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadDrilldown(drilldownVehicleId)}
                >
                  Retry
                </Button>
              ) : undefined
            }
          />
        )}

        {drilldownDetail && (
          <div className="space-y-5 pt-2">
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/40 p-3.5 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">Current KM</dt>
                <dd className="text-base font-bold text-foreground tabular-nums">
                  {drilldownDetail.costSummary.currentKm.toLocaleString()} KM
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Cost / KM</dt>
                <dd className="font-mono text-base font-bold text-foreground tabular-nums">
                  {pesoPerKm(drilldownDetail.costSummary.costPerKm)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Total spend</dt>
                <dd className="text-base font-bold text-foreground tabular-nums">
                  {peso(drilldownDetail.costSummary.totalMaintenanceSpend)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Repairs / PMS</dt>
                <dd className="text-base font-bold text-foreground tabular-nums">
                  {drilldownDetail.costSummary.workOrderCount} /{' '}
                  {drilldownDetail.costSummary.completedPmsCount}
                </dd>
              </div>
            </dl>

            <section className="space-y-2.5">
              <h3 className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Repair work orders ({drilldownDetail.workOrders.length})</span>
                <span>Amount (PHP)</span>
              </h3>
              {drilldownDetail.workOrders.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  No repair work orders recorded for this unit.
                </p>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card text-xs">
                  {drilldownDetail.workOrders.map((wo) => (
                    <li key={wo.id} className="flex items-start justify-between gap-3 p-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold">{wo.workOrderNumber}</span>
                          <Badge variant="outline" className="capitalize">
                            {wo.status.replace(/_/g, ' ')}
                          </Badge>
                          {wo.prNumber && (
                            <span className="text-xs text-muted-foreground">
                              Linked: {wo.prNumber}
                              {wo.prStatus ? ` (${wo.prStatus})` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-muted-foreground">{wo.description}</p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold text-foreground tabular-nums">
                        {peso(wo.cost)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Preventive maintenance (PMS) history ({drilldownDetail.pmsHistory.length})
              </h3>
              {drilldownDetail.pmsHistory.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">No PMS intervals recorded yet.</p>
              ) : (
                <ul className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  {drilldownDetail.pmsHistory.map((pms) => (
                    <li
                      key={pms.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground tabular-nums">
                          {pms.pmsKm.toLocaleString()} KM
                        </span>
                        <span className="block max-w-[180px] truncate text-xs text-muted-foreground">
                          {pms.notes || 'Routine 5,000 KM service'}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge
                          variant={pms.status === 'completed' ? 'success-soft' : 'outline'}
                          className="capitalize"
                        >
                          {pms.status}
                        </Badge>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {pms.actualCost != null && pms.actualCost > 0
                            ? peso(pms.actualCost)
                            : 'Not recorded'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </Dialog>
    </div>
  );
}
export default AnalyticsPage;
