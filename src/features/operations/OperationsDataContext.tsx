import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth';
import { useActivityLog } from '@/features/activity';
import { useToast } from '@/components/ui/toast';
import type { VehicleItem } from '@/features/fleet';
import type { IncidentReportInput } from '@/features/fleet/IncidentReportModal';
import type { PurchaseRequisitionItem, RepairWorkOrderItem } from '@/features/procurement';
import type { LoadState } from '@/components/layout/DataLoadNotice';
import { apiFetch, apiFetchAllPages } from '@/lib/api';
import { failureMessage, readApiError, sendJson } from '@/lib/apiWrite';
import { formatPeso } from '@/lib/format';

export type FulfillmentStatus = 'in_maintenance' | 'work_completed' | 'vehicle_operational';

/**
 * Vehicles, purchase requisitions and work orders, shared by the Fleet and Procurement
 * pages and the sidebar badge. They live together because a repair request on the Fleet
 * page creates a work order, and releasing a work order changes a vehicle's status.
 */
/** Outcome of a server-confirmed write; on failure carries the reason to show beside the form. */
export type WriteResult = { ok: true } | { ok: false; message: string };

export interface OperationsData {
  vehicles: VehicleItem[];
  vehicleLoad: LoadState;
  retryVehicles: () => void;
  prs: PurchaseRequisitionItem[];
  workOrders: RepairWorkOrderItem[];
  procurementLoad: LoadState;
  retryProcurement: () => void;
  /** Vehicles due for PMS plus PRs awaiting approval, for the sidebar badge. */
  notificationCount: number;
  logMileage: (vehicleId: string, km: number) => Promise<WriteResult>;
  schedulePms: (vehicle: VehicleItem) => Promise<void>;
  /** Creates a work order, or opens the incident report first when PMS is overdue. */
  requestRepair: (vehicle: VehicleItem) => Promise<void>;
  incidentModalOpen: boolean;
  incidentVehicle: VehicleItem | null;
  submitIncident: (data: IncidentReportInput) => Promise<WriteResult>;
  closeIncident: () => void;
  approvePr: (prId: string) => Promise<void>;
  unlockWorkOrder: (workOrderId: string, prId: string) => Promise<void>;
  updateFulfillment: (workOrderId: string, status: FulfillmentStatus) => Promise<void>;
  createPr: (department: string, purpose: string, amount: number) => Promise<boolean>;
}

const OperationsDataContext = createContext<OperationsData | null>(null);

export function OperationsDataProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, currentUser, hasPermission } = useAuth();
  const { addLog } = useActivityLog();
  const { success: toastSuccess, error: toastError } = useToast();

  // The server is the only source of truth: nothing is shown until it answers,
  // and a failed write never changes local state.
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [prs, setPrs] = useState<PurchaseRequisitionItem[]>([]);
  const [workOrders, setWorkOrders] = useState<RepairWorkOrderItem[]>([]);
  const [vehicleLoad, setVehicleLoad] = useState<LoadState>({ status: 'loading' });
  const [procurementLoad, setProcurementLoad] = useState<LoadState>({ status: 'loading' });
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [selectedIncidentVehicle, setSelectedIncidentVehicle] = useState<VehicleItem | null>(null);
  // A work order created for an incident report whose report failed to save; reused on retry.
  const [incidentWorkOrder, setIncidentWorkOrder] = useState<RepairWorkOrderItem | null>(null);

  const userName = currentUser?.name || 'System';
  const canViewFleet = isAuthenticated && hasPermission('view:fleet');
  const canViewProcurement = isAuthenticated && hasPermission('view:procurement');

  const reportFailure = useCallback(
    (action: string, err: unknown) => toastError(`${action}: ${failureMessage(err)}`),
    [toastError],
  );

  // ── Database Data Synchronization (TICKET-101 & TICKET-102) ───────────────
  const loadVehicles = useCallback(async () => {
    try {
      const res = await apiFetch('/api/vehicles');
      if (!res.ok) throw new Error(await readApiError(res, 'The server refused the request'));
      const data: unknown = await res.json();
      if (!Array.isArray(data)) throw new Error('The server sent an unexpected response.');
      setVehicles(data as VehicleItem[]);
      setVehicleLoad({ status: 'ready' });
    } catch (err) {
      setVehicleLoad({ status: 'error', message: failureMessage(err) });
    }
  }, []);

  const loadProcurement = useCallback(async () => {
    try {
      const [prData, woData] = await Promise.all([
        apiFetchAllPages<PurchaseRequisitionItem>('/api/procurement/pr'),
        apiFetchAllPages<RepairWorkOrderItem>('/api/procurement/orders'),
      ]);
      setPrs(prData);
      setWorkOrders(woData);
      setProcurementLoad({ status: 'ready' });
    } catch (err) {
      setProcurementLoad({ status: 'error', message: failureMessage(err) });
    }
  }, []);

  const retryVehicles = useCallback(() => {
    setVehicleLoad({ status: 'loading' });
    void loadVehicles();
  }, [loadVehicles]);

  const retryProcurement = useCallback(() => {
    setProcurementLoad({ status: 'loading' });
    void loadProcurement();
  }, [loadProcurement]);

  useEffect(() => {
    if (canViewFleet) void loadVehicles();
  }, [canViewFleet, loadVehicles]);

  useEffect(() => {
    if (canViewProcurement) void loadProcurement();
  }, [canViewProcurement, loadProcurement]);

  // ── Memoized notification count ───────────────────────────────────────────
  const notificationCount = useMemo(
    () =>
      vehicles.filter((v) => v.computedPmsStatus === 'pms_due').length +
      prs.filter((p) => p.status === 'pending').length,
    [vehicles, prs],
  );

  // ── Server-confirmed writes: success is reported only after the server accepts ──

  const handleLogMileage = useCallback(
    async (vehicleId: string, newKm: number): Promise<WriteResult> => {
      let updated: VehicleItem;
      try {
        updated = await sendJson<VehicleItem>(
          `/api/vehicles/${encodeURIComponent(vehicleId)}/mileage`,
          'POST',
          { endingKm: newKm },
          'Odometer update failed',
        );
      } catch (err) {
        reportFailure('Odometer not updated', err);
        return { ok: false, message: failureMessage(err) };
      }
      setVehicles((prev) => prev.map((v) => (v.id === vehicleId ? { ...v, ...updated } : v)));
      const isDue = updated.status === 'pms_due';
      addLog({
        module: 'Fleet',
        action: 'Updated',
        subject: `Vehicle ${updated.plateNumber || vehicleId}`,
        description: `Odometer updated to ${newKm.toLocaleString()} KM.${isDue ? ' PMS now due.' : ''}`,
        severity: isDue ? 'warning' : 'info',
        user: userName,
        metadata: { previous_km: updated.currentKm, new_km: newKm },
      });
      toastSuccess(`Odometer updated to ${newKm.toLocaleString()} KM.`);
      return { ok: true };
    },
    [addLog, userName, toastSuccess, reportFailure],
  );

  const handleSchedulePms = useCallback(
    async (vehicle: VehicleItem) => {
      try {
        await sendJson(
          '/api/maintenance/pms/schedule',
          'POST',
          {
            vehicleId: vehicle.id,
            pmsKm: vehicle.currentKm,
            notes: `Scheduled PMS order for ${vehicle.plateNumber}`,
          },
          'PMS scheduling failed',
        );
      } catch (err) {
        reportFailure(`PMS not scheduled for ${vehicle.plateNumber}`, err);
        return;
      }
      addLog({
        module: 'PMS',
        action: 'Dispatched',
        subject: `Vehicle ${vehicle.plateNumber}`,
        description: `PMS service order dispatched at ${vehicle.currentKm.toLocaleString()} KM.`,
        severity: 'success',
        user: userName,
      });
      toastSuccess(`PMS service order drafted for ${vehicle.plateNumber}.`);
    },
    [addLog, userName, toastSuccess, reportFailure],
  );

  const handleRequestRepair = useCallback(
    async (vehicle: VehicleItem) => {
      const isOverdue =
        vehicle.status === 'pms_due' ||
        vehicle.currentKm >= vehicle.lastPmsKm + vehicle.pmsIntervalKm;
      if (isOverdue) {
        setSelectedIncidentVehicle(vehicle);
        setIncidentModalOpen(true);
        return;
      }
      let order: RepairWorkOrderItem;
      try {
        ({ order } = await sendJson<{ order: RepairWorkOrderItem }>(
          '/api/maintenance/repair',
          'POST',
          { vehicleId: vehicle.id, description: 'Scheduled preventative overhaul' },
          'Work order creation failed',
        ));
      } catch (err) {
        reportFailure(`Work order not created for ${vehicle.plateNumber}`, err);
        return;
      }
      setWorkOrders((prev) => [{ ...order, vehiclePlate: vehicle.plateNumber }, ...prev]);
      void loadVehicles();
      addLog({
        module: 'Work Order',
        action: 'Created',
        subject: order.workOrderNumber,
        description: `Work order created for ${vehicle.plateNumber}: ${order.description}`,
        severity: 'info',
        user: userName,
      });
      toastSuccess(`Work order ${order.workOrderNumber} created.`);
    },
    [addLog, userName, toastSuccess, reportFailure, loadVehicles],
  );

  /**
   * Overdue-PMS repair: create the work order, then file the incident report
   * against it. The reporter is the signed-in user (the server records it).
   * If the report fails, the created work order is kept and reused on retry.
   */
  const handleIncidentSubmit = useCallback(
    async (data: IncidentReportInput): Promise<WriteResult> => {
      const vehicle = selectedIncidentVehicle;
      if (!vehicle) return { ok: false, message: 'No vehicle is selected for this report.' };

      let order =
        incidentWorkOrder && incidentWorkOrder.vehicleId === vehicle.id ? incidentWorkOrder : null;
      if (!order) {
        try {
          ({ order } = await sendJson<{ order: RepairWorkOrderItem }>(
            '/api/maintenance/repair',
            'POST',
            {
              vehicleId: vehicle.id,
              description: `Repair after overdue PMS: ${data.reason}`.slice(0, 500),
            },
            'Work order creation failed',
          ));
        } catch (err) {
          reportFailure('Work order not created', err);
          return { ok: false, message: `The work order was not created: ${failureMessage(err)}` };
        }
        const created = { ...order, vehiclePlate: vehicle.plateNumber };
        setIncidentWorkOrder(created);
        setWorkOrders((prev) => [created, ...prev]);
      }

      try {
        await sendJson(
          '/api/maintenance/incident-report',
          'POST',
          {
            vehicleId: vehicle.id,
            repairWorkOrderId: order.id,
            incidentDate: data.incidentDate,
            reason: data.reason,
            damagesDescription: data.damagesDescription,
            preventativeAction: data.preventativeAction || undefined,
          },
          'Incident report failed',
        );
      } catch (err) {
        toastError(
          `Work order ${order.workOrderNumber} was created, but the incident report was not saved: ${failureMessage(err)} The work order stays locked until the report is filed — correct the form and submit again.`,
        );
        return {
          ok: false,
          message: `Work order ${order.workOrderNumber} was created, but the report was not saved: ${failureMessage(err)}`,
        };
      }

      const orderId = order.id;
      setWorkOrders((prev) =>
        prev.map((w) => (w.id === orderId ? { ...w, incidentReportFiled: true } : w)),
      );
      setIncidentWorkOrder(null);
      setIncidentModalOpen(false);
      void loadVehicles();
      addLog({
        module: 'Incident Report',
        action: 'Submitted',
        subject: `Vehicle ${vehicle.plateNumber}`,
        description: `Incident report filed for ${order.workOrderNumber}: ${data.reason}`,
        severity: 'error',
        user: userName,
      });
      toastSuccess(`Incident report filed. Work order ${order.workOrderNumber} created.`);
      return { ok: true };
    },
    [
      selectedIncidentVehicle,
      incidentWorkOrder,
      addLog,
      userName,
      toastSuccess,
      toastError,
      reportFailure,
      loadVehicles,
    ],
  );

  const handleIncidentClose = useCallback(() => setIncidentModalOpen(false), []);

  const handleApprovePr = useCallback(
    async (prId: string) => {
      let updated: PurchaseRequisitionItem;
      try {
        updated = await sendJson<PurchaseRequisitionItem>(
          `/api/procurement/pr/${encodeURIComponent(prId)}/approve`,
          'PATCH',
          { approverName: userName },
          'Approval failed',
        );
      } catch (err) {
        reportFailure('PR not approved', err);
        return;
      }
      setPrs((prev) => prev.map((p) => (p.id === prId ? { ...p, ...updated } : p)));
      addLog({
        module: 'Purchase Requisition',
        action: 'Approved',
        subject: updated.prNumber || prId,
        description: `PR approved by ${userName}. Amount: ${formatPeso(updated.amount)}.`,
        severity: 'success',
        user: userName,
      });
      toastSuccess(updated.prNumber ? `PR ${updated.prNumber} approved.` : 'PR approved.');
    },
    [addLog, userName, toastSuccess, reportFailure],
  );

  const handleUnlockWorkOrder = useCallback(
    async (workOrderId: string, prId: string) => {
      let order: Partial<RepairWorkOrderItem> | undefined;
      try {
        ({ order } = await sendJson<{ order?: Partial<RepairWorkOrderItem> }>(
          `/api/maintenance/work-order/${encodeURIComponent(workOrderId)}/unlock`,
          'POST',
          { prId },
          'Unlock failed',
        ));
      } catch (err) {
        reportFailure('Work order not unlocked', err);
        return;
      }
      setWorkOrders((prevWos) =>
        prevWos.map((wo) => (wo.id === workOrderId ? { ...wo, ...order } : wo)),
      );
      addLog({
        module: 'Work Order',
        action: 'Approved',
        subject: order?.workOrderNumber || workOrderId,
        description: `Work order unlocked after PR was confirmed approved.`,
        severity: 'success',
        user: userName,
      });
      toastSuccess('Work order unlocked.');
    },
    [addLog, userName, toastSuccess, reportFailure],
  );

  const handleUpdateFulfillment = useCallback(
    async (
      workOrderId: string,
      status: 'in_maintenance' | 'work_completed' | 'vehicle_operational',
    ) => {
      let updated: RepairWorkOrderItem;
      try {
        updated = await sendJson<RepairWorkOrderItem>(
          `/api/procurement/orders/${encodeURIComponent(workOrderId)}/status`,
          'PATCH',
          { status },
          'Fulfillment update failed',
        );
      } catch (err) {
        reportFailure('Work order not updated', err);
        return;
      }
      setWorkOrders((prevWos) =>
        prevWos.map((w) => (w.id === workOrderId ? { ...w, ...updated } : w)),
      );
      if (status === 'vehicle_operational') {
        void loadVehicles();
        toastSuccess('Vehicle restored to operational.');
      } else {
        toastSuccess('Fulfillment updated.');
      }
      addLog({
        module: 'Work Order',
        action: 'Updated',
        subject: updated.workOrderNumber || workOrderId,
        description: `Fulfillment status updated to "${status.replace(/_/g, ' ')}".`,
        severity: 'info',
        user: userName,
      });
    },
    [addLog, userName, toastSuccess, reportFailure, loadVehicles],
  );

  const handleCreatePr = useCallback(
    async (department: string, purpose: string, amount: number) => {
      let created: PurchaseRequisitionItem;
      try {
        created = await sendJson<PurchaseRequisitionItem>(
          '/api/procurement/pr',
          'POST',
          { department, purpose, amount },
          'PR creation failed',
        );
      } catch (err) {
        reportFailure('PR not created', err);
        return false;
      }
      setPrs((prev) => [created, ...prev]);
      addLog({
        module: 'Purchase Requisition',
        action: 'Created',
        subject: created.prNumber,
        description: `PR created by ${department}: ${purpose}. Amount: ${formatPeso(amount)}.`,
        severity: 'info',
        user: userName,
      });
      toastSuccess(`PR ${created.prNumber} created.`);
      return true;
    },
    [addLog, userName, toastSuccess, reportFailure],
  );

  const value = useMemo<OperationsData>(
    () => ({
      vehicles,
      vehicleLoad,
      retryVehicles,
      prs,
      workOrders,
      procurementLoad,
      retryProcurement,
      notificationCount,
      logMileage: handleLogMileage,
      schedulePms: handleSchedulePms,
      requestRepair: handleRequestRepair,
      incidentModalOpen,
      incidentVehicle: selectedIncidentVehicle,
      submitIncident: handleIncidentSubmit,
      closeIncident: handleIncidentClose,
      approvePr: handleApprovePr,
      unlockWorkOrder: handleUnlockWorkOrder,
      updateFulfillment: handleUpdateFulfillment,
      createPr: handleCreatePr,
    }),
    [
      vehicles,
      vehicleLoad,
      retryVehicles,
      prs,
      workOrders,
      procurementLoad,
      retryProcurement,
      notificationCount,
      handleLogMileage,
      handleSchedulePms,
      handleRequestRepair,
      incidentModalOpen,
      selectedIncidentVehicle,
      handleIncidentSubmit,
      handleIncidentClose,
      handleApprovePr,
      handleUnlockWorkOrder,
      handleUpdateFulfillment,
      handleCreatePr,
    ],
  );

  return <OperationsDataContext.Provider value={value}>{children}</OperationsDataContext.Provider>;
}

export function useOperationsData(): OperationsData {
  const value = useContext(OperationsDataContext);
  if (!value) throw new Error('useOperationsData must be used inside OperationsDataProvider.');
  return value;
}
