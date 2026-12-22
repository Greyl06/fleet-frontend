import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Gauge,
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Car,
  Send,
  Navigation,
  History,
  Trash2,
  ArrowRight,
  Delete,
  SearchX,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/features/auth/AuthContext';
import { apiFetch } from '@/lib/api';
import { isRetryableStatus, useOfflineQueue } from '@/lib/offlineQueue';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TONE_SOFT } from '@/lib/tones';
import { cn } from '@/lib/utils';
import type { VehicleItem } from '@/features/fleet/VehicleRegistryTable';

export interface AssignedTrip {
  id: string;
  requestNumber: string;
  department: string;
  projectName: string;
  origin: string;
  destination: string;
  departureDate: string;
  callTime: string;
  assignedVehicleId?: string;
  assignedDriver?: string;
  status: string;
  isFlaggedAfterCutoff?: boolean;
  source?: 'trip_ticket' | 'legacy';
}

/** A reading this far above the current odometer is more likely a typo than a trip: confirm it. */
const LARGE_JUMP_KM = 1500;
/** Longest odometer the keypad accepts (9,999,999 km). */
const MAX_DIGITS = 7;
const QUICK_ADD_KM = [5, 10, 25, 50, 100];

const KEYPAD_KEY =
  'h-14 rounded-2xl text-xl font-bold tabular-nums shadow-xs bg-card hover:bg-muted/60 active:bg-primary/15';

const VEHICLE_STATUS_BADGE: Record<string, 'success-soft' | 'destructive-soft' | 'outline'> = {
  active: 'success-soft',
  pms_due: 'destructive-soft',
};

type QueueItem = ReturnType<typeof useOfflineQueue>['queue'][number];

export function DriverQuickLogPage() {
  const { currentUser } = useAuth();
  const { success: toastSuccess, error: toastError, warning: toastWarning } = useToast();
  const {
    isOnline,
    queue,
    pendingCount,
    isSyncing,
    triggerSync,
    enqueueOdometer,
    enqueueCompleteTrip,
    removeItem,
    clearQueue,
  } = useOfflineQueue();

  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [vehicleSearch, setVehicleSearch] = useState<string>('');
  const [trips, setTrips] = useState<AssignedTrip[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  // A failed request must never look like "no vehicles" / "no trips".
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);
  const [tripsError, setTripsError] = useState<string | null>(null);

  // Odometer entry: empty until the driver types; the current reading is only a reference.
  const [odometerEntry, setOdometerEntry] = useState<string>('');
  const [odometerError, setOdometerError] = useState<string | null>(null);
  const [confirmLargeJump, setConfirmLargeJump] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState<boolean>(false);
  const [confirmClearQueue, setConfirmClearQueue] = useState<boolean>(false);
  const [queueItemToRemove, setQueueItemToRemove] = useState<QueueItem | null>(null);
  const [recentLogs, setRecentLogs] = useState<
    Array<{ id: string; plateNumber: string; km: number; time: string; offline: boolean }>
  >([]);

  // Trip completion modal state
  const [tripToComplete, setTripToComplete] = useState<AssignedTrip | null>(null);
  const [tripEndingKm, setTripEndingKm] = useState<string>('');
  const [tripError, setTripError] = useState<string | null>(null);
  // Last trip opened: keeps the dialog's content on screen while its exit animation plays.
  const [dialogTrip, setDialogTrip] = useState<AssignedTrip | null>(null);

  // Load vehicles & assigned trips
  const loadDriverData = useCallback(async () => {
    setLoading(true);
    setVehiclesError(null);
    setTripsError(null);
    try {
      const [vRes, ttRes, tRes] = await Promise.all([
        apiFetch('/api/vehicles').catch(() => null),
        apiFetch('/api/trip-tickets?status=issued,in_transit').catch(() => null),
        apiFetch('/api/tsrf').catch(() => null),
      ]);

      if (vRes && vRes.ok) {
        const vData: VehicleItem[] = await vRes.json();
        setVehicles(vData);

        // Pre-select only a vehicle we are sure about: the one assigned to this
        // driver by exact name, or the only vehicle listed. Never guess.
        const myName = currentUser?.name?.trim().toLowerCase();
        const mine = myName
          ? vData.filter((v) => v.assignedDriver?.trim().toLowerCase() === myName)
          : [];
        const initial = mine.length === 1 ? mine[0] : vData.length === 1 ? vData[0] : null;
        if (initial) {
          setSelectedVehicleId((prev) => prev || initial.id);
        }
      } else {
        setVehiclesError(
          vRes
            ? `The server couldn't load vehicles (HTTP ${vRes.status}).`
            : "Couldn't reach the server to load vehicles.",
        );
      }

      const combinedTrips: AssignedTrip[] = [];
      let loadedAnyTrips = false;

      if (ttRes && ttRes.ok) {
        loadedAnyTrips = true;
        const ticketRows = (await ttRes.json()) as Array<{
          id: string;
          ticketNumber: string;
          tsrfNumber: string;
          projectName: string;
          serviceProvider?: string | null;
          dateNeeded?: string | null;
          callTime?: string | null;
          assignedVehicleId?: string | null;
          driverName?: string | null;
          dropoffPoints?: string[];
          status: string;
        }>;
        for (const ticket of ticketRows) {
          combinedTrips.push({
            id: ticket.id,
            requestNumber: ticket.ticketNumber,
            department: ticket.serviceProvider || ticket.tsrfNumber,
            projectName: ticket.projectName,
            origin: 'Dispatch',
            destination: ticket.dropoffPoints?.[0] || ticket.tsrfNumber,
            departureDate: ticket.dateNeeded || '',
            callTime: ticket.callTime || '',
            assignedVehicleId: ticket.assignedVehicleId || undefined,
            assignedDriver: ticket.driverName || undefined,
            status: ticket.status,
            source: 'trip_ticket',
          });
        }
      }

      if (tRes && tRes.ok) {
        loadedAnyTrips = true;
        const tData: AssignedTrip[] = await tRes.json();
        // Filter to legacy trips that are still active / dispatched / in progress
        const active = tData
          .filter((t) =>
            ['dispatched', 'in_progress', 'approved', 'dept_approved'].includes(t.status),
          )
          .map((t) => ({ ...t, source: 'legacy' as const }));
        combinedTrips.push(...active);
      }

      if (loadedAnyTrips) {
        setTrips(combinedTrips);
      } else {
        setTripsError(
          ttRes
            ? `The server couldn't load trips (HTTP ${ttRes.status}).`
            : "Couldn't reach the server to load trips.",
        );
      }
    } catch {
      setVehiclesError((prev) => prev ?? 'The vehicle list could not be read.');
      setTripsError((prev) => prev ?? 'The trip list could not be read.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadDriverData();
  }, [loadDriverData]);

  // Selected vehicle object
  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId],
  );

  // Switching vehicles starts a fresh entry; the new vehicle's reading becomes the reference.
  const handleSelectVehicle = (vehicle: VehicleItem) => {
    setSelectedVehicleId(vehicle.id);
    setOdometerEntry('');
    setOdometerError(null);
  };

  // Filter vehicles by search
  const filteredVehicles = useMemo(() => {
    if (!vehicleSearch.trim()) return vehicles;
    const term = vehicleSearch.toLowerCase();
    return vehicles.filter(
      (v) =>
        v.plateNumber.toLowerCase().includes(term) ||
        v.model.toLowerCase().includes(term) ||
        (v.assignedDriver && v.assignedDriver.toLowerCase().includes(term)),
    );
  }, [vehicles, vehicleSearch]);

  // Filter trips for selected vehicle
  const relevantTrips = useMemo(() => {
    if (!selectedVehicle) return trips;
    return trips.filter(
      (t) =>
        t.assignedVehicleId === selectedVehicle.id ||
        (selectedVehicle.assignedDriver &&
          t.assignedDriver &&
          t.assignedDriver.toLowerCase() === selectedVehicle.assignedDriver.toLowerCase()),
    );
  }, [trips, selectedVehicle]);

  // Entered reading (null while empty) and the value the PMS preview is based on.
  const hasEntry = odometerEntry !== '';
  const enteredKm = hasEntry ? Number(odometerEntry) : null;
  const baseKm = selectedVehicle?.currentKm ?? 0;
  const previewKm = enteredKm ?? baseKm;

  // Differential and PMS metrics
  const kmDelta = selectedVehicle && enteredKm !== null ? enteredKm - selectedVehicle.currentKm : 0;
  const kmSinceLastPms = selectedVehicle ? previewKm - (selectedVehicle.lastPmsKm || 0) : 0;
  const pmsThreshold = selectedVehicle?.pmsIntervalKm || 5000;
  const pmsProgressPct = Math.min(100, Math.max(0, (kmSinceLastPms / pmsThreshold) * 100));
  const isPmsDue = kmSinceLastPms >= pmsThreshold;
  const canSubmit =
    !!selectedVehicle && enteredKm !== null && enteredKm !== selectedVehicle.currentKm;

  const updateEntry = (next: string) => {
    setOdometerEntry(next);
    setOdometerError(null);
  };

  // Quick-add is relative to the current reading when nothing has been typed yet.
  const handleAddKm = (delta: number) => {
    const from = enteredKm ?? baseKm;
    updateEntry(String(Math.max(0, from + delta)));
  };

  const handleKeypadDigit = (digit: string) => {
    if (odometerEntry === '' || odometerEntry === '0') {
      updateEntry(digit);
      return;
    }
    if (odometerEntry.length < MAX_DIGITS) updateEntry(`${odometerEntry}${digit}`);
  };

  const handleKeypadBackspace = () => {
    updateEntry(odometerEntry.slice(0, -1));
  };

  const handleKeypadClear = () => {
    updateEntry('');
  };

  // Validate, then ask before logging an implausibly large jump.
  const handleRequestSubmit = () => {
    if (!selectedVehicle) {
      setOdometerError('Select a vehicle first.');
      return;
    }
    if (enteredKm === null || enteredKm <= 0) {
      setOdometerError('Enter the reading shown on the dashboard odometer.');
      return;
    }
    if (enteredKm < selectedVehicle.currentKm) {
      // The server refuses readings below the current odometer; corrections go through fleet admin.
      setOdometerError(
        `${enteredKm.toLocaleString()} KM is lower than the current odometer (${selectedVehicle.currentKm.toLocaleString()} KM). Check the number; if the recorded odometer is wrong, ask fleet admin to correct it.`,
      );
      return;
    }
    if (enteredKm - selectedVehicle.currentKm > LARGE_JUMP_KM) {
      setConfirmLargeJump(true);
      return;
    }
    void handleSubmitMileage();
  };

  // Save / Log Mileage Handler (with automatic offline fallback)
  const handleSubmitMileage = async () => {
    if (!selectedVehicle || enteredKm === null) return;
    const odometerInput = enteredKm;

    setIsSubmitting(true);

    const logEntry = {
      id: `log_${Date.now()}`,
      plateNumber: selectedVehicle.plateNumber,
      km: odometerInput,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      offline: !isOnline,
    };

    if (isOnline) {
      try {
        const res = await apiFetch(
          `/api/vehicles/${encodeURIComponent(selectedVehicle.id)}/mileage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endingKm: odometerInput }),
          },
        );

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const message = errData.message || errData.error || `Server error (${res.status})`;
          if (!isRetryableStatus(res.status)) {
            // Refused, not a connectivity problem: queueing would retry it forever.
            setOdometerError(`Reading not saved: ${message}`);
            toastError(`Reading not saved: ${message}`);
            return;
          }
          throw new Error(message);
        }

        const updated: VehicleItem = await res.json();
        // Update local vehicles list
        setVehicles((prev) =>
          prev.map((v) => (v.id === selectedVehicle.id ? { ...v, ...updated } : v)),
        );

        setRecentLogs((prev) => [logEntry, ...prev.slice(0, 4)]);
        setOdometerEntry('');
        toastSuccess(`Odometer updated to ${odometerInput.toLocaleString()} KM (Live Synced).`);
      } catch {
        // Unreachable or temporary server error: keep the reading and retry later.
        enqueueOdometer(selectedVehicle.id, odometerInput, selectedVehicle.plateNumber);
        logEntry.offline = true;
        setRecentLogs((prev) => [logEntry, ...prev.slice(0, 4)]);
        // Optimistically update vehicle in memory
        setVehicles((prev) =>
          prev.map((v) => (v.id === selectedVehicle.id ? { ...v, currentKm: odometerInput } : v)),
        );
        setOdometerEntry('');
        toastWarning(
          `Couldn't reach the server. Reading queued on this device (${odometerInput.toLocaleString()} KM) and will sync automatically.`,
        );
      } finally {
        setIsSubmitting(false);
      }
    } else {
      // Offline mode: queue locally directly
      enqueueOdometer(selectedVehicle.id, odometerInput, selectedVehicle.plateNumber);
      setRecentLogs((prev) => [logEntry, ...prev.slice(0, 4)]);
      // Optimistically update vehicle in memory
      setVehicles((prev) =>
        prev.map((v) => (v.id === selectedVehicle.id ? { ...v, currentKm: odometerInput } : v)),
      );
      setOdometerEntry('');
      setIsSubmitting(false);
      toastSuccess(
        `Odometer queued locally (${odometerInput.toLocaleString()} KM). Auto-sync pending.`,
      );
    }
  };

  const openCompleteTrip = (trip: AssignedTrip) => {
    setTripToComplete(trip);
    setDialogTrip(trip);
    // Carry over a reading the driver already typed; never pre-fill a guess.
    setTripEndingKm(odometerEntry);
    setTripError(null);
  };

  const closeCompleteTrip = () => {
    if (isSubmitting) return;
    setTripToComplete(null);
    setTripError(null);
  };

  // Complete Trip Handler
  const handleConfirmCompleteTrip = async () => {
    if (!tripToComplete) return;
    const endingKm = Number(tripEndingKm);

    if (tripEndingKm.trim() === '' || !Number.isFinite(endingKm) || endingKm <= 0) {
      setTripError('Enter the ending odometer reading.');
      return;
    }

    if (selectedVehicle && endingKm < selectedVehicle.currentKm) {
      setTripError(
        `Ending KM (${endingKm.toLocaleString()}) can't be lower than the vehicle's current odometer (${selectedVehicle.currentKm.toLocaleString()} KM).`,
      );
      return;
    }

    setTripError(null);
    setIsSubmitting(true);

    if (isOnline) {
      try {
        const isTripTicket = tripToComplete.source === 'trip_ticket';
        const res = await apiFetch(
          isTripTicket
            ? `/api/trip-tickets/${encodeURIComponent(tripToComplete.id)}/actuals`
            : `/api/tsrf/${encodeURIComponent(tripToComplete.id)}/complete-trip`,
          {
            method: isTripTicket ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              isTripTicket
                ? {
                    status: 'completed',
                    odoEnd: endingKm,
                  }
                : {
                    endingKm,
                    assignedVehicleId: selectedVehicle?.id,
                  },
            ),
          },
        );

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const message = errData.message || errData.error || `Server error (${res.status})`;
          if (!isRetryableStatus(res.status)) {
            // Refused: keep the dialog open so the reading can be corrected.
            setTripError(`Trip not completed: ${message}`);
            toastError(`Trip not completed: ${message}`);
            setIsSubmitting(false);
            return;
          }
          throw new Error(message);
        }

        // Update local trips
        setTrips((prev) => prev.filter((t) => t.id !== tripToComplete.id));
        if (selectedVehicle) {
          setVehicles((prev) =>
            prev.map((v) => (v.id === selectedVehicle.id ? { ...v, currentKm: endingKm } : v)),
          );
        }
        setTripToComplete(null);
        toastSuccess(`Trip ${tripToComplete.requestNumber} completed and ending KM logged.`);
      } catch {
        // Unreachable or temporary server error: queue and retry later.
        enqueueCompleteTrip(
          tripToComplete.id,
          endingKm,
          selectedVehicle?.id,
          tripToComplete.requestNumber,
        );
        setTrips((prev) => prev.filter((t) => t.id !== tripToComplete.id));
        setTripToComplete(null);
        toastWarning(
          `Couldn't reach the server. Trip completion for ${tripToComplete.requestNumber} queued and will sync automatically.`,
        );
      } finally {
        setIsSubmitting(false);
      }
    } else {
      // Offline queue
      enqueueCompleteTrip(
        tripToComplete.id,
        endingKm,
        selectedVehicle?.id,
        tripToComplete.requestNumber,
      );
      setTrips((prev) => prev.filter((t) => t.id !== tripToComplete.id));
      setIsSubmitting(false);
      setTripToComplete(null);
      toastSuccess(`Trip completion for ${tripToComplete.requestNumber} queued offline.`);
    }
  };

  // Manual trigger sync with feedback
  const handleManualSync = async () => {
    const res = await triggerSync();
    if (!res) return;
    if (res.synced > 0) void loadDriverData();
    if (res.rejected > 0) {
      toastError(
        `${res.rejected} queued item(s) were refused by the server. Open the queue to review them.`,
      );
    } else if (res.failed > 0) {
      toastWarning(
        `${res.failed} item(s) still waiting: the server couldn't be reached. They will retry automatically.`,
      );
    }
    if (res.synced > 0) toastSuccess(`Synced ${res.synced} queued item(s).`);
    else if (res.total === 0) toastSuccess('Nothing left to sync.');
  };

  const queueItemLabel = (item: QueueItem) =>
    item.type === 'UPDATE_ODOMETER'
      ? `Odometer: ${item.plateNumber || item.vehicleId}`
      : `Trip: ${item.requestNumber || item.tsrfId}`;

  const retryButton = (
    <Button
      type="button"
      variant="outline"
      onClick={() => void loadDriverData()}
      className="gap-1.5"
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Retry
    </Button>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 px-2 sm:px-4">
      {/* ─── Header: driver identity & connectivity ─── */}
      <PageHeader
        title="Driver Quick-Log"
        icon={Gauge}
        badge={<Badge variant="neutral">In-cab PWA</Badge>}
        description={
          <>
            {currentUser?.name || 'Driver Console'}
            <span aria-hidden="true"> · </span>
            {currentUser?.department || 'Fleet Operations'}
          </>
        }
        actions={
          <>
            {/* Online / offline status: static, the banner below explains the offline state. */}
            <span
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors',
                isOnline ? TONE_SOFT.success : TONE_SOFT.warning,
              )}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isOnline ? 'Online' : 'Offline Mode'}</span>
            </span>

            {/* Pending sync queue */}
            <Button
              type="button"
              variant={pendingCount > 0 ? 'default' : 'outline'}
              onClick={() => setShowQueueDrawer(true)}
              className="h-9 gap-1.5"
              aria-label={
                pendingCount > 0 ? `Sync queue, ${pendingCount} pending` : 'Sync queue, empty'
              }
            >
              <RefreshCw
                className={cn('h-4 w-4', isSyncing && 'animate-spin')}
                aria-hidden="true"
              />
              <span>Queue</span>
              {pendingCount > 0 && (
                <span className="ml-0.5 rounded-full bg-warning px-1.5 text-xs font-bold tabular-nums text-warning-foreground">
                  {pendingCount}
                </span>
              )}
            </Button>
          </>
        }
      />

      {/* ─── Offline banner ─── */}
      {!isOnline && (
        <div
          role="status"
          className={cn(
            'flex flex-col gap-3 rounded-xl border p-4 text-sm sm:flex-row sm:items-start',
            TONE_SOFT.warning,
          )}
        >
          <div className="flex flex-1 items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold">Offline Field Queue Active</p>
              <p className="mt-0.5 text-foreground/80">
                No connection right now. Odometer readings and trip completions are saved on this
                device and sync automatically when the signal returns.
              </p>
            </div>
          </div>
          {pendingCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="touch"
              onClick={handleManualSync}
              loading={isSyncing}
              className="w-full shrink-0 border-warning/40 sm:h-9 sm:w-auto sm:px-4 sm:text-sm"
            >
              {isSyncing ? 'Syncing…' : 'Try Sync'}
            </Button>
          )}
        </div>
      )}

      {/*
        Main grid. On phones the column wrappers dissolve (`contents`) so the cards can be
        reordered: vehicle → odometer → trips → recent logs. From lg up: two columns.
      */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: vehicle selector + recent logs */}
        <div className="contents lg:block lg:col-span-5 lg:space-y-4">
          <Card className="order-1 lg:order-none border-border/70 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-3 bg-muted/20 border-b border-border">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Car className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>Assigned Vehicle</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Select the vehicle you are driving
                  </CardDescription>
                </div>
                {selectedVehicle && (
                  <Badge
                    variant={VEHICLE_STATUS_BADGE[selectedVehicle.status] ?? 'outline'}
                    className="capitalize"
                  >
                    {selectedVehicle.status.replace(/_/g, ' ')}
                  </Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3.5">
              <Input
                type="search"
                value={vehicleSearch}
                onChange={(e) => setVehicleSearch(e.target.value)}
                placeholder="Search plate, model or driver…"
                aria-label="Search vehicles by plate, model or driver"
                className="h-10"
              />

              {/* Vehicle list */}
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {loading ? (
                  <ListSkeleton rows={3} label="Loading vehicles…" />
                ) : vehiclesError ? (
                  <EmptyState
                    tone="error"
                    icon={AlertTriangle}
                    title="Vehicles couldn't be loaded"
                    description={vehiclesError}
                    action={retryButton}
                    className="py-6"
                  />
                ) : vehicles.length === 0 ? (
                  <EmptyState
                    icon={Car}
                    title="No vehicles available"
                    description="Ask fleet admin to register or assign a vehicle to you."
                    className="py-6"
                  />
                ) : filteredVehicles.length === 0 ? (
                  <EmptyState
                    icon={SearchX}
                    title="No vehicles match your search"
                    action={
                      <Button type="button" variant="outline" onClick={() => setVehicleSearch('')}>
                        Clear search
                      </Button>
                    }
                    className="py-6"
                  />
                ) : (
                  filteredVehicles.map((v) => {
                    const isSelected = v.id === selectedVehicleId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleSelectVehicle(v)}
                        className={cn(
                          'w-full min-h-[3.25rem] text-left p-3 rounded-xl border flex items-center justify-between gap-3 transition-[background-color,border-color,box-shadow] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isSelected
                            ? 'border-primary bg-primary/10 shadow-xs ring-1 ring-primary/40'
                            : 'border-border bg-card/60 hover:bg-muted/40',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="font-bold text-sm text-foreground">
                              {v.plateNumber}
                            </span>
                            <span className="text-xs text-muted-foreground truncate">
                              {v.model}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            Driver: {v.assignedDriver || 'Unassigned'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {v.currentKm.toLocaleString()} KM
                          </span>
                          {v.computedPmsStatus === 'pms_due' && (
                            <p className="text-xs text-destructive font-medium">PMS Due</p>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Selected vehicle PMS progress (previews the entered reading) */}
              {selectedVehicle && (
                <div className="pt-3 border-t border-border">
                  <div className="rounded-xl bg-muted/40 p-3 border border-border/60 space-y-2">
                    <div className="flex justify-between items-center gap-2 text-xs">
                      <span id="driver-pms-label" className="text-muted-foreground">
                        PMS cycle ({pmsThreshold.toLocaleString()} KM)
                      </span>
                      <span
                        className={cn(
                          'font-semibold tabular-nums',
                          isPmsDue ? 'text-destructive' : 'text-foreground',
                        )}
                      >
                        {kmSinceLastPms.toLocaleString()} / {pmsThreshold.toLocaleString()} KM
                      </span>
                    </div>

                    <div
                      role="progressbar"
                      aria-labelledby="driver-pms-label"
                      aria-valuemin={0}
                      aria-valuemax={pmsThreshold}
                      aria-valuenow={Math.max(0, Math.min(kmSinceLastPms, pmsThreshold))}
                      aria-valuetext={`${kmSinceLastPms.toLocaleString()} of ${pmsThreshold.toLocaleString()} KM`}
                      className="h-2 w-full rounded-full bg-muted overflow-hidden"
                    >
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-200 ease-out',
                          isPmsDue
                            ? 'bg-destructive'
                            : pmsProgressPct > 80
                              ? 'bg-warning'
                              : 'bg-primary',
                        )}
                        style={{ width: `${pmsProgressPct}%` }}
                      />
                    </div>

                    {isPmsDue ? (
                      <div className="flex items-center gap-1.5 text-xs text-destructive font-medium">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Threshold exceeded. Vehicle requires preventive service.</span>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {(pmsThreshold - kmSinceLastPms).toLocaleString()} KM remaining until next
                        maintenance cycle.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent logs (session only) */}
          <Card className="order-4 lg:order-none border-border/70 shadow-sm">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>Recent In-Cab Logs</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-2">
              {recentLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2 text-center">
                  No readings logged this session.
                </p>
              ) : (
                <ul className="space-y-2">
                  {recentLogs.map((log) => (
                    <li
                      key={log.id}
                      className="flex items-center justify-between gap-2 text-sm p-2.5 rounded-lg bg-muted/20 border border-border/50"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground">{log.plateNumber}</span>
                        <span className="text-xs text-muted-foreground ml-2 tabular-nums">
                          {log.time}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold tabular-nums text-primary">
                          {log.km.toLocaleString()} KM
                        </span>
                        {log.offline ? (
                          <Badge variant="warning-soft">Queued</Badge>
                        ) : (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                            <span className="sr-only">Synced</span>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column: odometer keypad + trips */}
        <div className="contents lg:block lg:col-span-7 lg:space-y-5">
          {/* ─── Odometer entry ─── */}
          <Card className="order-2 lg:order-none border-border shadow-md overflow-hidden">
            <CardContent className="p-4 sm:p-5 space-y-5">
              <div className="text-center space-y-1">
                <h2 id="odometer-heading" className="text-sm font-medium text-muted-foreground">
                  New odometer reading
                </h2>
                {/* Large, high-contrast display; announced as it changes */}
                <div
                  aria-live="polite"
                  aria-atomic="true"
                  className="flex items-baseline justify-center gap-2 py-2"
                >
                  {hasEntry ? (
                    <span className="font-mono tabular-nums text-5xl sm:text-6xl font-semibold tracking-tight text-foreground">
                      {Number(odometerEntry).toLocaleString()}
                    </span>
                  ) : (
                    <>
                      <span
                        aria-hidden="true"
                        className="font-mono tabular-nums text-5xl sm:text-6xl font-semibold tracking-tight text-muted-foreground/40"
                      >
                        {selectedVehicle ? baseKm.toLocaleString() : '0'}
                      </span>
                      <span className="sr-only">No reading entered</span>
                    </>
                  )}
                  <span className="text-lg font-bold text-primary">KM</span>
                </div>

                {selectedVehicle ? (
                  <p className="flex flex-wrap items-center justify-center gap-x-2 text-xs">
                    <span className="text-muted-foreground tabular-nums">
                      Current: {selectedVehicle.currentKm.toLocaleString()} KM
                    </span>
                    {hasEntry ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            kmDelta > 0
                              ? 'text-success'
                              : kmDelta < 0
                                ? 'text-warning'
                                : 'text-muted-foreground',
                          )}
                        >
                          {kmDelta >= 0
                            ? `+${kmDelta.toLocaleString()} KM`
                            : `${kmDelta.toLocaleString()} KM`}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        · Type the new reading or add distance
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Select a vehicle to start.</p>
                )}

                {odometerError && (
                  <p
                    id="odometer-error"
                    role="alert"
                    className="mx-auto flex max-w-sm items-start justify-center gap-1.5 pt-2 text-left text-sm font-medium text-destructive"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{odometerError}</span>
                  </p>
                )}
              </div>

              {/* Quick add (relative to the current reading when nothing is typed) */}
              <div
                role="group"
                aria-label="Add distance to the reading"
                className="grid grid-cols-5 gap-2"
              >
                {QUICK_ADD_KM.map((inc) => (
                  <Button
                    key={inc}
                    type="button"
                    variant="outline"
                    onClick={() => handleAddKm(inc)}
                    disabled={!selectedVehicle}
                    aria-label={`Add ${inc} KM`}
                    className="h-11 sm:h-10 rounded-xl px-0 text-sm font-bold tabular-nums bg-muted/40 hover:bg-primary/15"
                  >
                    +{inc}
                  </Button>
                ))}
              </div>

              {/* Touch keypad (1-9, Reset, 0, Backspace) */}
              <div
                role="group"
                aria-label="Odometer keypad"
                className="grid grid-cols-3 gap-2.5 max-w-sm mx-auto"
              >
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <Button
                    key={digit}
                    type="button"
                    variant="outline"
                    onClick={() => handleKeypadDigit(digit)}
                    className={KEYPAD_KEY}
                  >
                    {digit}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleKeypadClear}
                  disabled={!hasEntry}
                  aria-label="Reset reading"
                  className="h-14 rounded-2xl text-sm font-bold border-destructive/25 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                >
                  Reset
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleKeypadDigit('0')}
                  className={KEYPAD_KEY}
                >
                  0
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleKeypadBackspace}
                  disabled={!hasEntry}
                  aria-label="Backspace"
                  title="Backspace"
                  className="h-14 rounded-2xl bg-muted/60 hover:bg-muted"
                >
                  <Delete className="h-6 w-6" aria-hidden="true" />
                </Button>
              </div>

              <Button
                type="button"
                size="touch"
                onClick={handleRequestSubmit}
                loading={isSubmitting}
                disabled={!canSubmit}
                aria-describedby={odometerError ? 'odometer-error' : undefined}
                className="w-full h-14 rounded-2xl text-base font-semibold gap-2 shadow-sm"
              >
                {!isSubmitting && <Send className="h-5 w-5" aria-hidden="true" />}
                <span>
                  {isSubmitting
                    ? 'Saving reading…'
                    : enteredKm !== null
                      ? `Log odometer reading (${enteredKm.toLocaleString()} KM)`
                      : 'Enter a reading to log'}
                </span>
              </Button>
            </CardContent>
          </Card>

          {/* ─── Assigned trips (TSRF dispatch) ─── */}
          <Card className="order-3 lg:order-none border-border shadow-sm">
            <CardHeader className="p-4 pb-3 border-b border-border bg-muted/20">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Navigation className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>Active Dispatched Trips</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Approved trips ready to be completed
                  </CardDescription>
                </div>
                {!loading && !tripsError && (
                  <Badge variant="outline" className="tabular-nums">
                    {relevantTrips.length} Active
                  </Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3">
              {loading ? (
                <ListSkeleton rows={2} label="Loading trips…" />
              ) : tripsError ? (
                <EmptyState
                  tone="error"
                  icon={AlertTriangle}
                  title="Trips couldn't be loaded"
                  description={tripsError}
                  action={retryButton}
                />
              ) : relevantTrips.length === 0 ? (
                <EmptyState
                  icon={Navigation}
                  title="No active trips for this vehicle"
                  description="Approved service requests appear here for return-trip logging."
                />
              ) : (
                relevantTrips.map((trip) => (
                  <article
                    key={trip.id}
                    aria-label={`Trip ${trip.requestNumber}`}
                    className="p-4 rounded-xl border border-border bg-card space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-primary">{trip.requestNumber}</span>
                      <Badge variant="secondary" className="capitalize">
                        {trip.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                      <span>{trip.origin}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="sr-only">to</span>
                      <span>{trip.destination}</span>
                    </div>

                    <dl className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2 text-xs text-muted-foreground">
                      <div>
                        <dt className="inline">Dept: </dt>
                        <dd className="inline text-foreground">{trip.department}</dd>
                      </div>
                      <div>
                        <dt className="inline">Call time: </dt>
                        <dd className="inline text-foreground">{trip.callTime || 'TBD'}</dd>
                      </div>
                    </dl>

                    <div className="pt-2.5 border-t border-border/60 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-xs text-muted-foreground">
                        Date:{' '}
                        {trip.departureDate
                          ? new Date(trip.departureDate).toLocaleDateString()
                          : 'N/A'}
                      </span>
                      <Button
                        type="button"
                        size="touch"
                        className="w-full sm:h-9 sm:w-auto sm:px-4 sm:text-sm"
                        onClick={() => openCompleteTrip(trip)}
                      >
                        Complete Trip & Log KM
                      </Button>
                    </div>
                  </article>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ─── Complete trip dialog (bottom sheet on phones) ─── */}
      <Dialog
        open={!!tripToComplete}
        onOpenChange={(open) => {
          if (!open) closeCompleteTrip();
        }}
        placement="sheet"
        className="max-w-md"
        showCloseButton={!isSubmitting}
        closeOnBackdropClick={!isSubmitting}
        closeOnEscape={!isSubmitting}
      >
        {dialogTrip && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void handleConfirmCompleteTrip();
            }}
          >
            <DialogHeader>
              <DialogTitle>Complete Trip</DialogTitle>
              <DialogDescription>{dialogTrip.requestNumber}</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-sm">
              <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                <p className="font-semibold text-foreground">
                  {dialogTrip.origin} → {dialogTrip.destination}
                </p>
                <p className="text-xs text-muted-foreground">
                  Department: {dialogTrip.department} · Project: {dialogTrip.projectName}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="trip-ending-km">Ending Odometer (KM)</Label>
                <Input
                  id="trip-ending-km"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={tripEndingKm}
                  onChange={(e) => {
                    setTripEndingKm(e.target.value);
                    setTripError(null);
                  }}
                  placeholder={
                    selectedVehicle ? `Current: ${selectedVehicle.currentKm.toLocaleString()}` : ''
                  }
                  aria-invalid={!!tripError || undefined}
                  aria-describedby={tripError ? 'trip-ending-km-error' : 'trip-ending-km-hint'}
                  className="h-11 text-base font-bold tabular-nums"
                />
                {tripError ? (
                  <p
                    id="trip-ending-km-error"
                    role="alert"
                    className="text-xs font-medium text-destructive"
                  >
                    {tripError}
                  </p>
                ) : (
                  <p id="trip-ending-km-hint" className="text-xs text-muted-foreground">
                    The odometer reading when you returned from the trip.
                  </p>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="touch"
                className="sm:h-9 sm:px-4 sm:text-sm"
                onClick={closeCompleteTrip}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="touch"
                className="sm:h-9 sm:px-4 sm:text-sm"
                loading={isSubmitting}
                disabled={tripEndingKm.trim() === ''}
              >
                Confirm Completion
              </Button>
            </DialogFooter>
          </form>
        )}
      </Dialog>

      {/* ─── Offline queue (bottom sheet on phones) ─── */}
      <Dialog
        open={showQueueDrawer}
        onOpenChange={setShowQueueDrawer}
        placement="sheet"
        className="flex flex-col"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>Offline Sync Queue</DialogTitle>
            <Badge variant="secondary" className="tabular-nums">
              {queue.length} items
            </Badge>
          </div>
          <DialogDescription>
            Readings and trip completions saved on this device that haven't reached the server.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
          {queue.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Queue is completely synchronized"
              description="All in-cab readings and completed trips have been uploaded to the server."
            />
          ) : (
            <ul className="space-y-2.5">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="p-3 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{queueItemLabel(item)}</span>
                      <Badge variant="outline" className="tabular-nums">
                        {item.endingKm.toLocaleString()} KM
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Recorded at {new Date(item.timestamp).toLocaleTimeString()}
                    </p>
                    {item.rejected ? (
                      <p className="text-xs text-destructive mt-0.5">
                        Refused by the server: {item.error}. It won't be retried — remove it and log
                        the correct reading.
                      </p>
                    ) : (
                      item.error && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Waiting to retry: {item.error}
                        </p>
                      )
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive sm:h-9 sm:w-9"
                    onClick={() => setQueueItemToRemove(item)}
                    aria-label={`Remove ${queueItemLabel(item)} from queue`}
                    title="Remove from queue"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmClearQueue(true)}
            disabled={queue.length === 0}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            Clear Queue
          </Button>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:gap-3">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setShowQueueDrawer(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              size="touch"
              onClick={handleManualSync}
              disabled={isSyncing || queue.length === 0}
              className="gap-1.5 sm:h-9 sm:px-4 sm:text-sm"
            >
              <RefreshCw
                className={cn('h-4 w-4', isSyncing && 'animate-spin')}
                aria-hidden="true"
              />
              <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
            </Button>
          </div>
        </DialogFooter>
      </Dialog>

      <ConfirmDialog
        open={confirmLargeJump}
        onOpenChange={setConfirmLargeJump}
        variant="warning"
        icon={AlertTriangle}
        title={`Log a jump of +${kmDelta.toLocaleString()} KM?`}
        description={
          selectedVehicle && enteredKm !== null
            ? `${enteredKm.toLocaleString()} KM is ${kmDelta.toLocaleString()} KM above the current ${selectedVehicle.currentKm.toLocaleString()} KM for ${selectedVehicle.plateNumber}. Check the dashboard odometer: a typo here changes PMS due dates and cost per KM.`
            : undefined
        }
        confirmText="Log reading"
        cancelText="Check again"
        onConfirm={() => {
          setConfirmLargeJump(false);
          void handleSubmitMileage();
        }}
      />

      <ConfirmDialog
        open={!!queueItemToRemove}
        onOpenChange={(open) => {
          if (!open) setQueueItemToRemove(null);
        }}
        title="Remove this queued item?"
        description={
          queueItemToRemove
            ? queueItemToRemove.rejected
              ? `${queueItemLabel(queueItemToRemove)} (${queueItemToRemove.endingKm.toLocaleString()} KM) was refused by the server. Removing it discards it from this device.`
              : `${queueItemLabel(queueItemToRemove)} (${queueItemToRemove.endingKm.toLocaleString()} KM) hasn't reached the server yet. Removing it discards it for good.`
            : undefined
        }
        confirmText="Remove"
        onConfirm={() => {
          if (queueItemToRemove) removeItem(queueItemToRemove.id);
          setQueueItemToRemove(null);
        }}
      />

      <ConfirmDialog
        open={confirmClearQueue}
        onOpenChange={setConfirmClearQueue}
        title="Discard all queued items?"
        description={`${queue.length} reading(s) and trip completion(s) saved on this device have not reached the server. Discarding them cannot be undone.`}
        confirmText="Discard all"
        onConfirm={() => {
          clearQueue();
          setConfirmClearQueue(false);
        }}
      />
    </div>
  );
}
