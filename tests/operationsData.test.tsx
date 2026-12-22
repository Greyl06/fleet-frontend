// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VehicleItem } from '../src/features/fleet';
import type { PurchaseRequisitionItem } from '../src/features/procurement';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiFetchAllPages: vi.fn(),
  addLog: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiFetch: mocks.apiFetch,
  apiFetchAllPages: mocks.apiFetchAllPages,
}));
vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    currentUser: { id: 'u1', name: 'Fiona Finance', role: 'finance' },
    hasPermission: () => true,
  }),
}));
vi.mock('@/features/activity', () => ({ useActivityLog: () => ({ addLog: mocks.addLog }) }));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: mocks.toastSuccess, error: mocks.toastError }),
}));

import {
  OperationsDataProvider,
  useOperationsData,
  type WriteResult,
} from '../src/features/operations';

const dueVehicle: VehicleItem = {
  id: 'v1',
  plateNumber: 'ABC-123',
  model: 'Hilux',
  vehicleType: 'Pickup',
  currentKm: 12_000,
  lastPmsKm: 5_000,
  pmsIntervalKm: 5_000,
  status: 'pms_due',
  computedPmsStatus: 'pms_due',
};
const pendingPr: PurchaseRequisitionItem = {
  id: 'pr1',
  prNumber: 'PR-1',
  department: 'Fleet',
  amount: 1000,
  status: 'pending',
  purpose: 'Tyres',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderData() {
  return renderHook(() => useOperationsData(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <OperationsDataProvider>{children}</OperationsDataProvider>
    ),
  });
}

beforeEach(() => {
  mocks.apiFetchAllPages.mockImplementation(async (path: string) =>
    path === '/api/procurement/pr' ? [pendingPr] : [],
  );
  mocks.apiFetch.mockImplementation(async (path: string) =>
    path === '/api/vehicles' ? json([dueVehicle]) : json({ message: 'unexpected' }, 500),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('OperationsDataProvider', () => {
  it('loads vehicles and PRs and counts what needs attention', async () => {
    const { result } = renderData();
    await waitFor(() => expect(result.current.vehicleLoad.status).toBe('ready'));
    await waitFor(() => expect(result.current.procurementLoad.status).toBe('ready'));
    expect(result.current.vehicles).toHaveLength(1);
    expect(result.current.notificationCount).toBe(2);
  });

  it('keeps a PR pending and shows the server reason when approval is refused', async () => {
    const { result } = renderData();
    await waitFor(() => expect(result.current.prs).toHaveLength(1));
    mocks.apiFetch.mockResolvedValueOnce(json({ message: 'Only finance may approve.' }, 403));

    await act(() => result.current.approvePr('pr1'));

    expect(result.current.prs[0].status).toBe('pending');
    expect(mocks.toastError).toHaveBeenCalledWith('PR not approved: Only finance may approve.');
    expect(mocks.addLog).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('reuses the work order when an overdue-PMS incident report has to be retried', async () => {
    const { result } = renderData();
    await waitFor(() => expect(result.current.vehicles).toHaveLength(1));

    await act(() => result.current.requestRepair(dueVehicle));
    expect(result.current.incidentModalOpen).toBe(true);
    expect(result.current.incidentVehicle?.id).toBe('v1');

    const order = { id: 'wo1', workOrderNumber: 'WO-1', vehicleId: 'v1', description: 'x' };
    mocks.apiFetch
      .mockResolvedValueOnce(json({ order }))
      .mockResolvedValueOnce(json({ message: 'Damages are required.' }, 400));
    const report = {
      incidentDate: '2026-12-01',
      reason: 'Missed PMS',
      damagesDescription: '',
      preventativeAction: '',
    };

    let saved: WriteResult | undefined;
    await act(async () => {
      saved = await result.current.submitIncident(report);
    });
    expect(saved).toEqual({
      ok: false,
      message: 'Work order WO-1 was created, but the report was not saved: Damages are required.',
    });
    expect(result.current.workOrders.map((w) => w.id)).toEqual(['wo1']);
    expect(result.current.incidentModalOpen).toBe(true);

    mocks.apiFetch.mockImplementation(async (path: string) =>
      path === '/api/vehicles' ? json([dueVehicle]) : json({ ok: true }),
    );
    await act(async () => {
      saved = await result.current.submitIncident({ ...report, damagesDescription: 'Brakes' });
    });
    expect(saved).toEqual({ ok: true });
    const repairCalls = mocks.apiFetch.mock.calls.filter(
      ([path]) => path === '/api/maintenance/repair',
    );
    expect(repairCalls).toHaveLength(1);
    expect(result.current.workOrders[0]).toMatchObject({ id: 'wo1', incidentReportFiled: true });
    expect(result.current.incidentModalOpen).toBe(false);
  });
});
