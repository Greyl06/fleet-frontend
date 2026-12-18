import { useOperationsData } from '@/features/operations';
import { DataLoadNotice } from '@/components/layout/DataLoadNotice';
import { PRGatingDashboard } from './PRGatingDashboard';

export function ProcurementPage() {
  const {
    prs,
    workOrders,
    procurementLoad,
    retryProcurement,
    approvePr,
    unlockWorkOrder,
    updateFulfillment,
    createPr,
  } = useOperationsData();

  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-foreground">PR Gatekeeper & Procurement</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Manage purchase requisitions and work order approvals.
        </p>
      </div>
      <DataLoadNotice
        state={procurementLoad}
        what="purchase requisitions and work orders"
        onRetry={retryProcurement}
      />
      <PRGatingDashboard
        prs={prs}
        workOrders={workOrders}
        onApprovePr={approvePr}
        onUnlockWorkOrder={unlockWorkOrder}
        onUpdateFulfillment={updateFulfillment}
        onCreatePr={createPr}
      />
    </div>
  );
}
