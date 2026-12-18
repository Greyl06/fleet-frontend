import { useEffect, useState, useCallback } from 'react';
import { apiFetch } from './api';

export interface OdometerMutation {
  id: string;
  type: 'UPDATE_ODOMETER';
  vehicleId: string;
  plateNumber?: string;
  endingKm: number;
  timestamp: string;
  synced?: boolean;
  error?: string;
  /** The server refused it (4xx): it will not be retried; the driver must re-enter or discard it. */
  rejected?: boolean;
}

export interface CompleteTripMutation {
  id: string;
  type: 'COMPLETE_TRIP';
  tsrfId: string;
  requestNumber?: string;
  endingKm: number;
  assignedVehicleId?: string;
  timestamp: string;
  synced?: boolean;
  error?: string;
  /** The server refused it (4xx): it will not be retried; the driver must re-enter or discard it. */
  rejected?: boolean;
}

export type OfflineMutation = OdometerMutation | CompleteTripMutation;

export interface OfflineSyncResult {
  total: number;
  synced: number;
  /** Still queued: the server was unreachable or had a temporary error. */
  failed: number;
  /** Refused by the server; kept for the driver to review, never retried. */
  rejected: number;
  errors: Array<{ id: string; error: string }>;
}

/** Statuses worth retrying later; any other 4xx means the server refused the data itself. */
export function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

class SyncHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const STORAGE_KEY = 'hulma_fleet_offline_queue_v1';
const LISTENERS = new Set<(queue: OfflineMutation[]) => void>();
const MEMORY_STORAGE = new Map<string, string>();

function getStorageItem(key: string): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      // Ignore security/restricted access errors
    }
  }
  return MEMORY_STORAGE.get(key) ?? null;
}

function setStorageItem(key: string, value: string): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota/security errors
    }
  }
  MEMORY_STORAGE.set(key, value);
}

function notifyListeners(queue: OfflineMutation[]) {
  LISTENERS.forEach((listener) => {
    try {
      listener(queue);
    } catch {
      // Ignore listener error
    }
  });
}

export function getOfflineQueue(): OfflineMutation[] {
  try {
    const raw = getStorageItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineMutation[]): void {
  try {
    setStorageItem(STORAGE_KEY, JSON.stringify(queue));
    notifyListeners(queue);
  } catch {
    // Storage quota or serialization issue
  }
}

export function enqueueOfflineMutation(
  mutation:
    Omit<OdometerMutation, 'id' | 'timestamp'> | Omit<CompleteTripMutation, 'id' | 'timestamp'>,
): OfflineMutation {
  const queue = getOfflineQueue();
  const id = `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const timestamp = new Date().toISOString();
  const fullMutation: OfflineMutation = {
    ...mutation,
    id,
    timestamp,
  } as OfflineMutation;

  // If there's an existing pending odometer update for the same vehicle, supersede it with the newer reading
  let nextQueue: OfflineMutation[];
  if (fullMutation.type === 'UPDATE_ODOMETER') {
    const filtered = queue.filter(
      (item) => !(item.type === 'UPDATE_ODOMETER' && item.vehicleId === fullMutation.vehicleId),
    );
    nextQueue = [...filtered, fullMutation];
  } else {
    nextQueue = [...queue, fullMutation];
  }

  saveOfflineQueue(nextQueue);
  return fullMutation;
}

export function removeOfflineMutation(id: string): void {
  const queue = getOfflineQueue();
  const nextQueue = queue.filter((item) => item.id !== id);
  saveOfflineQueue(nextQueue);
}

export function clearOfflineQueue(): void {
  saveOfflineQueue([]);
}

function mutationRequest(mutation: OfflineMutation): { path: string; body: unknown } {
  if (mutation.type === 'UPDATE_ODOMETER') {
    return {
      path: `/api/vehicles/${encodeURIComponent(mutation.vehicleId)}/mileage`,
      body: { endingKm: mutation.endingKm },
    };
  }
  return {
    path: `/api/tsrf/${encodeURIComponent(mutation.tsrfId)}/complete-trip`,
    body: { endingKm: mutation.endingKm, assignedVehicleId: mutation.assignedVehicleId },
  };
}

let activeSync: Promise<OfflineSyncResult> | null = null;

/**
 * Sends queued mutations in order. Only items sent in this run are removed or
 * updated afterwards, so anything queued while the sync was running is kept.
 * Concurrent calls share the run already in progress.
 */
export function syncOfflineQueue(fetcher: typeof apiFetch = apiFetch): Promise<OfflineSyncResult> {
  if (!activeSync) {
    activeSync = runSync(fetcher).finally(() => {
      activeSync = null;
    });
  }
  return activeSync;
}

async function runSync(fetcher: typeof apiFetch): Promise<OfflineSyncResult> {
  const pending = getOfflineQueue().filter((mutation) => !mutation.rejected);
  const result: OfflineSyncResult = {
    total: pending.length,
    synced: 0,
    failed: 0,
    rejected: 0,
    errors: [],
  };
  if (pending.length === 0) return result;

  const syncedIds = new Set<string>();
  const updates = new Map<string, Partial<OfflineMutation>>();

  for (const mutation of pending) {
    const { path, body } = mutationRequest(mutation);
    try {
      const res = await fetcher(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new SyncHttpError(
          errData.message || errData.error || `HTTP ${res.status}`,
          res.status,
        );
      }
      result.synced++;
      syncedIds.add(mutation.id);
    } catch (err: unknown) {
      const refused = err instanceof SyncHttpError && !isRetryableStatus(err.status);
      const message =
        err instanceof SyncHttpError
          ? err.message
          : 'Could not reach the server; will retry when online.';
      if (refused) result.rejected++;
      else result.failed++;
      result.errors.push({ id: mutation.id, error: message });
      updates.set(mutation.id, { error: message, rejected: refused || undefined });
    }
  }

  // Re-read: the driver may have queued or removed items while requests were in flight.
  const latest = getOfflineQueue();
  saveOfflineQueue(
    latest
      .filter((mutation) => !syncedIds.has(mutation.id))
      .map((mutation) => {
        const update = updates.get(mutation.id);
        return update ? ({ ...mutation, ...update } as OfflineMutation) : mutation;
      }),
  );

  return result;
}

export function subscribeToOfflineQueue(callback: (queue: OfflineMutation[]) => void): () => void {
  LISTENERS.add(callback);
  return () => {
    LISTENERS.delete(callback);
  };
}

/**
 * React hook for managing network connectivity and offline mutation queue.
 */
export function useOfflineQueue() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queue, setQueue] = useState<OfflineMutation[]>(() => getOfflineQueue());
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncResult, setLastSyncResult] = useState<OfflineSyncResult | null>(null);

  const triggerSync = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await syncOfflineQueue();
      setLastSyncResult(result);
      return result;
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Auto-trigger sync when transitioning back online
      void triggerSync();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const unsubscribe = subscribeToOfflineQueue((updatedQueue) => {
      setQueue(updatedQueue);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribe();
    };
  }, [triggerSync]);

  const enqueueOdometer = useCallback(
    (vehicleId: string, endingKm: number, plateNumber?: string) => {
      return enqueueOfflineMutation({
        type: 'UPDATE_ODOMETER',
        vehicleId,
        endingKm,
        plateNumber,
      });
    },
    [],
  );

  const enqueueCompleteTrip = useCallback(
    (tsrfId: string, endingKm: number, assignedVehicleId?: string, requestNumber?: string) => {
      return enqueueOfflineMutation({
        type: 'COMPLETE_TRIP',
        tsrfId,
        endingKm,
        assignedVehicleId,
        requestNumber,
      });
    },
    [],
  );

  const removeItem = useCallback((id: string) => {
    removeOfflineMutation(id);
  }, []);

  const clearQueue = useCallback(() => {
    clearOfflineQueue();
  }, []);

  return {
    isOnline,
    queue,
    pendingCount: queue.length,
    isSyncing,
    lastSyncResult,
    triggerSync,
    enqueueOdometer,
    enqueueCompleteTrip,
    removeItem,
    clearQueue,
  };
}
