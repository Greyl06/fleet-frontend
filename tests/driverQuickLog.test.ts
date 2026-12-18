import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getOfflineQueue,
  enqueueOfflineMutation,
  removeOfflineMutation,
  clearOfflineQueue,
  syncOfflineQueue,
} from '../src/lib/offlineQueue';

describe('TICKET-112: Driver Mobile Quick-Log & Offline Queue', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    clearOfflineQueue();
  });

  it('should initialize with an empty queue', () => {
    expect(getOfflineQueue()).toEqual([]);
  });

  it('should enqueue an odometer mutation with unique ID and ISO timestamp', () => {
    const mutation = enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-123',
      endingKm: 45200,
      plateNumber: 'ABC-1234',
    });

    expect(mutation.id).toBeDefined();
    expect(mutation.timestamp).toBeDefined();
    expect(mutation.type).toBe('UPDATE_ODOMETER');
    expect(mutation.endingKm).toBe(45200);

    const queue = getOfflineQueue();
    expect(queue.length).toBe(1);
    expect(queue[0].id).toBe(mutation.id);
  });

  it('should supersede previous pending odometer reading for the same vehicle', () => {
    enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-123',
      endingKm: 45000,
      plateNumber: 'ABC-1234',
    });

    enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-123',
      endingKm: 45150,
      plateNumber: 'ABC-1234',
    });

    const queue = getOfflineQueue();
    expect(queue.length).toBe(1);
    expect(queue[0].endingKm).toBe(45150);
  });

  it('should allow multiple different vehicles to have queued readings', () => {
    enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-1',
      endingKm: 12000,
      plateNumber: 'ABC-111',
    });

    enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-2',
      endingKm: 24000,
      plateNumber: 'XYZ-222',
    });

    const queue = getOfflineQueue();
    expect(queue.length).toBe(2);
  });

  it('should enqueue trip completion mutations independently', () => {
    enqueueOfflineMutation({
      type: 'COMPLETE_TRIP',
      tsrfId: 'tsrf-001',
      requestNumber: 'TSRF-2026-001',
      endingKm: 35050,
      assignedVehicleId: 'veh-1',
    });

    const queue = getOfflineQueue();
    expect(queue.length).toBe(1);
    expect(queue[0].type).toBe('COMPLETE_TRIP');
  });

  it('should remove a mutation by ID', () => {
    const item1 = enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-1',
      endingKm: 10000,
    });
    const item2 = enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-2',
      endingKm: 20000,
    });

    expect(getOfflineQueue().length).toBe(2);

    removeOfflineMutation(item1.id);

    const remaining = getOfflineQueue();
    expect(remaining.length).toBe(1);
    expect(remaining[0].id).toBe(item2.id);
  });

  it('should sync successfully queued requests with the server and empty the queue', async () => {
    enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-1',
      endingKm: 55000,
    });
    enqueueOfflineMutation({
      type: 'COMPLETE_TRIP',
      tsrfId: 'tsrf-100',
      endingKm: 55000,
    });

    expect(getOfflineQueue().length).toBe(2);

    const mockFetcher = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as Response);

    const result = await syncOfflineQueue(mockFetcher as unknown as typeof fetch);

    expect(result.total).toBe(2);
    expect(result.synced).toBe(2);
    expect(result.failed).toBe(0);
    expect(getOfflineQueue().length).toBe(0);
    expect(mockFetcher).toHaveBeenCalledTimes(2);
  });

  it('should retain failed mutations in queue with error message recorded', async () => {
    enqueueOfflineMutation({
      type: 'UPDATE_ODOMETER',
      vehicleId: 'veh-fail',
      endingKm: 99999,
    });

    const mockFetcher = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Database unavailable' }),
    } as Response);

    const result = await syncOfflineQueue(mockFetcher as unknown as typeof fetch);

    expect(result.total).toBe(1);
    expect(result.synced).toBe(0);
    expect(result.failed).toBe(1);

    const queue = getOfflineQueue();
    expect(queue.length).toBe(1);
    expect(queue[0].error).toContain('Database unavailable');
  });

  it('marks a refused (4xx) mutation as rejected and never retries it', async () => {
    enqueueOfflineMutation({ type: 'UPDATE_ODOMETER', vehicleId: 'veh-low', endingKm: 100 });

    const refuse = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'Ending KM (100) cannot be less than current odometer reading' }),
    } as Response);

    const first = await syncOfflineQueue(refuse as unknown as typeof fetch);
    expect(first.rejected).toBe(1);
    expect(first.failed).toBe(0);
    const [item] = getOfflineQueue();
    expect(item.rejected).toBe(true);
    expect(item.error).toContain('cannot be less');

    const second = await syncOfflineQueue(refuse as unknown as typeof fetch);
    expect(second.total).toBe(0);
    expect(refuse).toHaveBeenCalledTimes(1);
  });

  it('keeps items queued while a sync is in flight', async () => {
    enqueueOfflineMutation({ type: 'UPDATE_ODOMETER', vehicleId: 'veh-a', endingKm: 1000 });

    let release: () => void = () => undefined;
    const slow = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, status: 200, json: async () => ({}) } as Response);
        }),
    );

    const running = syncOfflineQueue(slow as unknown as typeof fetch);
    await Promise.resolve();
    const late = enqueueOfflineMutation({
      type: 'COMPLETE_TRIP',
      tsrfId: 'tsrf-late',
      endingKm: 1200,
    });
    release();
    const result = await running;

    expect(result.synced).toBe(1);
    const queue = getOfflineQueue();
    expect(queue.map((m) => m.id)).toEqual([late.id]);
  });

  it('shares one run between concurrent sync calls', async () => {
    enqueueOfflineMutation({ type: 'UPDATE_ODOMETER', vehicleId: 'veh-b', endingKm: 2000 });
    const ok = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as Response);

    const [a, b] = await Promise.all([
      syncOfflineQueue(ok as unknown as typeof fetch),
      syncOfflineQueue(ok as unknown as typeof fetch),
    ]);
    expect(a).toBe(b);
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
