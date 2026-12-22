import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton, Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import type { LoadState } from '@/components/layout/DataLoadNotice';
import { cn } from '@/lib/utils';
import type { WriteResult } from '@/features/operations/OperationsDataContext';
import {
  Gauge,
  Wrench,
  AlertTriangle,
  CheckCircle,
  Clock,
  Navigation,
  Plus,
  Car,
  Search,
  Filter,
  RotateCcw,
  X,
} from 'lucide-react';

export interface VehicleItem {
  id: string;
  plateNumber: string;
  model: string;
  vehicleType: string;
  assignedDriver?: string | null;
  currentKm: number;
  lastPmsKm: number;
  pmsIntervalKm: number;
  status: 'active' | 'pms_due' | 'in_maintenance' | 'decommissioned';
  computedPmsStatus?: 'active' | 'pms_approaching' | 'pms_due';
}

interface VehicleRegistryTableProps {
  vehicles: VehicleItem[];
  /** Resolves true once the server has saved the reading. */
  onLogMileage: (vehicleId: string, newKm: number) => Promise<WriteResult>;
  onRequestRepair: (vehicle: VehicleItem) => void;
  onSchedulePms: (vehicle: VehicleItem) => void;
  /** Server load state: shows skeleton rows while loading and an error with Retry on failure. */
  loadState?: LoadState;
  onRetry?: () => void;
}

type SortKey = 'plate_asc' | 'plate_desc' | 'km_desc' | 'km_asc' | 'pms_urgency';

/** Within this many km of the next PMS a vehicle counts as "approaching". */
const APPROACHING_WINDOW_KM = 500;

interface PmsInfo {
  nextPmsKm: number;
  kmSinceLastPms: number;
  progressPct: number;
  isDue: boolean;
  isApproaching: boolean;
}

/** One place for the due / approaching rules used by the filter, the bar and the badge. */
function getPmsInfo(v: VehicleItem): PmsInfo {
  const nextPmsKm = v.lastPmsKm + v.pmsIntervalKm;
  const kmSinceLastPms = v.currentKm - v.lastPmsKm;
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((kmSinceLastPms / v.pmsIntervalKm) * 100)),
  );
  const isDue = v.status === 'pms_due' || v.currentKm >= nextPmsKm;
  const isApproaching = !isDue && kmSinceLastPms >= v.pmsIntervalKm - APPROACHING_WINDOW_KM;
  return { nextPmsKm, kmSinceLastPms, progressPct, isDue, isApproaching };
}

function VehicleStatusBadge({ vehicle, pms }: { vehicle: VehicleItem; pms: PmsInfo }) {
  if (vehicle.status === 'decommissioned') return <Badge variant="neutral">Decommissioned</Badge>;
  if (vehicle.status === 'in_maintenance') return <Badge variant="info-soft">In Maintenance</Badge>;
  if (pms.isDue)
    return (
      <Badge variant="destructive-soft">
        <AlertTriangle aria-hidden="true" /> Overdue
      </Badge>
    );
  if (pms.isApproaching)
    return (
      <Badge variant="warning-soft">
        <Clock aria-hidden="true" /> Approaching
      </Badge>
    );
  return (
    <Badge variant="success-soft">
      <CheckCircle aria-hidden="true" /> Active
    </Badge>
  );
}

function PmsProgress({ vehicle, pms }: { vehicle: VehicleItem; pms: PmsInfo }) {
  const labelId = `pms-progress-${vehicle.id}`;
  return (
    <div className="min-w-[11rem] space-y-1.5">
      <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span id={labelId}>
          {pms.kmSinceLastPms.toLocaleString()} / {vehicle.pmsIntervalKm.toLocaleString()} KM
        </span>
        <span>Due: {pms.nextPmsKm.toLocaleString()}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`PMS interval used for ${vehicle.plateNumber}`}
        aria-describedby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pms.progressPct}
        aria-valuetext={`${pms.progressPct}% (${pms.kmSinceLastPms.toLocaleString()} of ${vehicle.pmsIntervalKm.toLocaleString()} KM)`}
        className="w-full bg-secondary h-2 rounded-full overflow-hidden"
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width,background-color] duration-200 ease-out',
            pms.isDue ? 'bg-destructive' : pms.isApproaching ? 'bg-warning' : 'bg-primary',
          )}
          style={{ width: `${pms.progressPct}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Inline odometer editor, opened under its vehicle. Starts empty (never a guessed value),
 * shows the current reading as the reference and only accepts a higher reading.
 */
function MileageEditor({
  vehicle,
  onSave,
  onCancel,
  layout,
  className,
}: {
  vehicle: VehicleItem;
  onSave: (km: number) => Promise<WriteResult>;
  onCancel: () => void;
  /** The table row and the mobile card both render an editor; ids must stay unique. */
  layout: 'row' | 'card';
  className?: string;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputId = `mileage-${layout}-${vehicle.id}`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const km = Number(value);
    if (value.trim() === '' || !Number.isFinite(km)) {
      setError('Enter the new odometer reading.');
      return;
    }
    if (km <= vehicle.currentKm) {
      setError(`Must be higher than the current ${vehicle.currentKm.toLocaleString()} KM.`);
      return;
    }
    setSaving(true);
    try {
      // The caller shows the success toast; on failure the editor stays open to retry.
      const result = await onSave(km);
      if (!result.ok) setError(`Not saved: ${result.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !saving) {
          e.stopPropagation();
          onCancel();
        }
      }}
      className={cn(
        'animate-fade-in rounded-lg border border-primary/30 bg-primary/5 p-3 sm:p-4',
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor={inputId}>New odometer for {vehicle.plateNumber}</Label>
          <Input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={vehicle.currentKm + 1}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            placeholder={`Current: ${vehicle.currentKm.toLocaleString()}`}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? errorId : hintId}
            className="h-10 bg-background font-mono tabular-nums sm:max-w-xs"
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button type="submit" loading={saving} className="h-10">
            Save Reading
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-10"
            onClick={onCancel}
            disabled={saving}
          >
            Cancel
          </Button>
        </div>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-2 text-xs font-medium text-destructive">
          {error}
        </p>
      ) : (
        <p id={hintId} className="mt-2 text-xs text-muted-foreground">
          Current {vehicle.currentKm.toLocaleString()} KM. PMS is flagged automatically at{' '}
          {(vehicle.lastPmsKm + vehicle.pmsIntervalKm).toLocaleString()} KM (every{' '}
          {vehicle.pmsIntervalKm.toLocaleString()} KM).
        </p>
      )}
    </form>
  );
}

function RegistrySkeleton() {
  return (
    <>
      <div className="hidden md:block" role="status" aria-live="polite">
        <span className="sr-only">Loading vehicles…</span>
        <Table>
          <TableBody>
            {Array.from({ length: 5 }, (_, i) => (
              <TableRow key={i} className="hover:bg-transparent">
                <TableCell>
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="mt-1.5 h-3 w-32 opacity-70" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-24" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-20" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-2 w-44" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-16" />
                </TableCell>
                <TableCell>
                  <Skeleton className="ml-auto h-8 w-48" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ListSkeleton rows={4} label="Loading vehicles…" className="md:hidden" />
    </>
  );
}

export function VehicleRegistryTable({
  vehicles,
  onLogMileage,
  onRequestRepair,
  onSchedulePms,
  loadState,
  onRetry,
}: VehicleRegistryTableProps) {
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);

  // ─── Filtering, Sorting & Pagination State ──────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('plate_asc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const isLoading = loadState?.status === 'loading' && vehicles.length === 0;
  const loadFailed = loadState?.status === 'error' && vehicles.length === 0;

  // Extract distinct vehicle types for filter
  const vehicleTypes = useMemo(() => {
    const types = new Set<string>();
    vehicles.forEach((v) => {
      if (v.vehicleType) types.add(v.vehicleType);
    });
    return Array.from(types).sort();
  }, [vehicles]);

  // The fleet's PMS interval when every vehicle shares one; null when they differ.
  const sharedIntervalKm = useMemo(() => {
    const intervals = new Set(vehicles.map((v) => v.pmsIntervalKm));
    return intervals.size === 1 ? vehicles[0].pmsIntervalKm : null;
  }, [vehicles]);

  const pmsDueCount = useMemo(
    () => vehicles.filter((v) => v.computedPmsStatus === 'pms_due').length,
    [vehicles],
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    sortBy !== 'plate_asc';

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setTypeFilter('all');
    setSortBy('plate_asc');
    setCurrentPage(1);
  };

  // Reset to page 1 whenever any filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, typeFilter, sortBy]);

  // Filtered & Sorted Vehicles
  const filteredVehicles = useMemo(() => {
    return vehicles
      .filter((v) => {
        // Search filter: plate, model, driver
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchPlate = v.plateNumber?.toLowerCase().includes(q);
          const matchModel = v.model?.toLowerCase().includes(q);
          const matchDriver = v.assignedDriver?.toLowerCase().includes(q);
          if (!matchPlate && !matchModel && !matchDriver) return false;
        }

        // Status filter
        if (statusFilter !== 'all') {
          const { isDue, isApproaching } = getPmsInfo(v);
          if (statusFilter === 'pms_due' && !isDue) return false;
          if (statusFilter === 'pms_approaching' && !isApproaching) return false;
          if (statusFilter === 'active' && (isDue || v.status !== 'active')) return false;
          if (statusFilter === 'in_maintenance' && v.status !== 'in_maintenance') return false;
          if (statusFilter === 'decommissioned' && v.status !== 'decommissioned') return false;
        }

        // Vehicle type filter
        if (typeFilter !== 'all' && v.vehicleType !== typeFilter) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'plate_asc') return a.plateNumber.localeCompare(b.plateNumber);
        if (sortBy === 'plate_desc') return b.plateNumber.localeCompare(a.plateNumber);
        if (sortBy === 'km_desc') return b.currentKm - a.currentKm;
        if (sortBy === 'km_asc') return a.currentKm - b.currentKm;
        if (sortBy === 'pms_urgency') {
          const pctA = (a.currentKm - a.lastPmsKm) / a.pmsIntervalKm;
          const pctB = (b.currentKm - b.lastPmsKm) / b.pmsIntervalKm;
          return pctB - pctA;
        }
        return 0;
      });
  }, [vehicles, searchQuery, statusFilter, typeFilter, sortBy]);

  // Paginated Slice
  const paginatedVehicles = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredVehicles.slice(startIndex, startIndex + pageSize);
  }, [filteredVehicles, currentPage, pageSize]);

  const handleOpenMileage = (v: VehicleItem) => {
    setSelectedVehicleId((prev) => (prev === v.id ? null : v.id));
  };

  const handleSaveMileage = async (vehicleId: string, km: number) => {
    // Keep the editor open on failure so the reading can be corrected and resent.
    const result = await onLogMileage(vehicleId, km);
    if (result.ok) setSelectedVehicleId(null);
    return result;
  };

  const renderActions = (v: VehicleItem, layout: 'row' | 'card') => {
    const isEditing = selectedVehicleId === v.id;
    const editorId = `mileage-editor-${layout}-${v.id}`;
    const btn = layout === 'card' ? 'w-full h-10' : undefined;
    return (
      <>
        <Button
          variant={isEditing ? 'secondary' : 'outline'}
          size={layout === 'card' ? 'default' : 'sm'}
          className={btn}
          onClick={() => handleOpenMileage(v)}
          aria-expanded={isEditing}
          aria-controls={isEditing ? editorId : undefined}
          aria-label={`Log KM for ${v.plateNumber}`}
        >
          <Navigation className="h-3.5 w-3.5 mr-1" aria-hidden="true" /> Log KM
        </Button>
        <Button
          variant="secondary"
          size={layout === 'card' ? 'default' : 'sm'}
          className={btn}
          onClick={() => onSchedulePms(v)}
          aria-label={`Schedule PMS for ${v.plateNumber}`}
        >
          <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" /> PMS
        </Button>
        <Button
          variant="outline"
          size={layout === 'card' ? 'default' : 'sm'}
          className={btn}
          onClick={() => onRequestRepair(v)}
          aria-label={`Request repair for ${v.plateNumber}`}
        >
          <Wrench className="h-3.5 w-3.5 mr-1" aria-hidden="true" /> Repair
        </Button>
      </>
    );
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="border-b border-border/40 pb-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Gauge className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle>Vehicle Registry</CardTitle>
            </div>
            <CardDescription className="mt-1">
              Odometer readings and PMS interval tracking for every registered unit.
            </CardDescription>
          </div>
          {vehicles.length > 0 && (
            <Badge variant="outline" className="w-max tabular-nums">
              {sharedIntervalKm !== null
                ? `${sharedIntervalKm.toLocaleString()} KM PMS interval`
                : 'Per-vehicle PMS intervals'}
            </Badge>
          )}
        </div>
      </CardHeader>

      {/* ─── Search, Filter & Sort Toolbar ─────────────────────────────────── */}
      <div className="p-4 bg-muted/20 border-b border-border/40 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search plate, model, or driver…"
              aria-label="Search vehicles by plate, model or driver"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-10 bg-background [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery && (
              <button
                aria-label="Clear search"
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Quick Filters & Sorting Controls */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by vehicle status"
              className="sm:w-auto bg-background"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Units</option>
              <option value="pms_due">PMS Overdue</option>
              <option value="pms_approaching">Approaching PMS</option>
              <option value="in_maintenance">In Maintenance</option>
              <option value="decommissioned">Decommissioned</option>
            </Select>

            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by vehicle type"
              className="sm:w-auto bg-background capitalize"
            >
              <option value="all">All Vehicle Types</option>
              {vehicleTypes.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>

            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sort vehicles"
              className="sm:w-auto bg-background"
            >
              <option value="plate_asc">Sort: Plate (A → Z)</option>
              <option value="plate_desc">Sort: Plate (Z → A)</option>
              <option value="km_desc">Sort: Highest Odometer</option>
              <option value="km_asc">Sort: Lowest Odometer</option>
              <option value="pms_urgency">Sort: PMS Urgency</option>
            </Select>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                onClick={handleResetFilters}
                className="text-muted-foreground hover:text-foreground px-3"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" /> Reset
              </Button>
            )}
          </div>
        </div>

        {/* Status / Count Summary */}
        {!isLoading && !loadFailed && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
            <span role="status" className="flex items-center gap-2">
              <span>
                Showing{' '}
                <strong className="text-foreground tabular-nums">{filteredVehicles.length}</strong>{' '}
                of <strong className="text-foreground tabular-nums">{vehicles.length}</strong>{' '}
                registered units
              </span>
              {hasActiveFilters && <Badge variant="primary-soft">Filtered</Badge>}
            </span>
            {pmsDueCount > 0 && (
              <span className="text-destructive font-medium flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {pmsDueCount} units need PMS
              </span>
            )}
          </div>
        )}
      </div>

      <CardContent className="pt-6">
        {isLoading ? (
          <RegistrySkeleton />
        ) : loadFailed ? (
          <EmptyState
            tone="error"
            icon={AlertTriangle}
            title="Couldn't load vehicles"
            description={loadState?.message || 'The vehicle registry could not be loaded.'}
            action={
              onRetry && (
                <Button variant="outline" onClick={onRetry}>
                  <RotateCcw className="h-4 w-4 mr-1.5" aria-hidden="true" /> Retry
                </Button>
              )
            }
          />
        ) : vehicles.length === 0 ? (
          <EmptyState
            icon={Car}
            title="No Vehicles in Registry"
            description="No vehicle units have been added or synchronized yet. Registered fleet assets will appear here."
          />
        ) : filteredVehicles.length === 0 ? (
          <EmptyState
            icon={Filter}
            title="No Matching Vehicles"
            description="No vehicles match your search or filters."
            action={
              <Button variant="outline" onClick={handleResetFilters}>
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" /> Clear All Filters
              </Button>
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Vehicle / Unit</TableHead>
                    <TableHead>Driver</TableHead>
                    <TableHead>Current KM</TableHead>
                    <TableHead>PMS Interval Usage</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedVehicles.map((v) => {
                    const pms = getPmsInfo(v);
                    const isEditing = selectedVehicleId === v.id;
                    return (
                      <React.Fragment key={v.id}>
                        <TableRow
                          className={cn(isEditing && 'border-b-0 bg-primary/5 hover:bg-primary/5')}
                        >
                          <TableCell>
                            <div className="font-semibold text-foreground">{v.plateNumber}</div>
                            <div className="text-xs text-muted-foreground">
                              {v.model} · {v.vehicleType}
                            </div>
                          </TableCell>
                          <TableCell className="text-foreground/80">
                            {v.assignedDriver || (
                              <span className="text-muted-foreground">Unassigned</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono font-medium tabular-nums whitespace-nowrap">
                            {v.currentKm.toLocaleString()} KM
                          </TableCell>
                          <TableCell>
                            <PmsProgress vehicle={v} pms={pms} />
                          </TableCell>
                          <TableCell>
                            <VehicleStatusBadge vehicle={v} pms={pms} />
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {renderActions(v, 'row')}
                            </div>
                          </TableCell>
                        </TableRow>
                        {isEditing && (
                          <TableRow className="bg-primary/5 hover:bg-primary/5">
                            <TableCell colSpan={6} className="pt-0">
                              <div id={`mileage-editor-row-${v.id}`}>
                                <MileageEditor
                                  layout="row"
                                  vehicle={v}
                                  onSave={(km) => handleSaveMileage(v.id, km)}
                                  onCancel={() => setSelectedVehicleId(null)}
                                />
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile cards */}
            <ul className="md:hidden space-y-3.5">
              {paginatedVehicles.map((v) => {
                const pms = getPmsInfo(v);
                return (
                  <li
                    key={v.id}
                    className="p-4 rounded-xl border border-border bg-card/60 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-base text-foreground tracking-tight">
                          {v.plateNumber}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {v.model} · {v.vehicleType}
                        </p>
                      </div>
                      <VehicleStatusBadge vehicle={v} pms={pms} />
                    </div>

                    <dl className="grid grid-cols-2 gap-2 text-xs py-2 border-y border-border/50">
                      <div>
                        <dt className="text-muted-foreground">Driver</dt>
                        <dd className="font-medium text-foreground">
                          {v.assignedDriver || (
                            <span className="text-muted-foreground">Unassigned</span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Odometer</dt>
                        <dd className="font-mono font-medium tabular-nums text-foreground">
                          {v.currentKm.toLocaleString()} KM
                        </dd>
                      </div>
                    </dl>

                    <PmsProgress vehicle={v} pms={pms} />

                    <div className="grid grid-cols-3 gap-2 pt-1">{renderActions(v, 'card')}</div>

                    {selectedVehicleId === v.id && (
                      <div id={`mileage-editor-card-${v.id}`}>
                        <MileageEditor
                          layout="card"
                          vehicle={v}
                          onSave={(km) => handleSaveMileage(v.id, km)}
                          onCancel={() => setSelectedVehicleId(null)}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {/* Pagination Controls */}
            {filteredVehicles.length > 0 && (
              <div className="pt-4 border-t border-border/40 mt-4">
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredVehicles.length}
                  itemsPerPage={pageSize}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(newSize) => {
                    setPageSize(newSize);
                    setCurrentPage(1);
                  }}
                  itemsPerPageOptions={[5, 10, 25, 50]}
                />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
