import { ClipboardCheck } from 'lucide-react';
import { useOperationsData } from '@/features/operations';
import { DataLoadNotice } from '@/components/layout/DataLoadNotice';
import { PageHeader } from '@/components/ui/page-header';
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

  const hasData = prs.length > 0 || workOrders.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="PR Gatekeeper & Procurement"
        icon={ClipboardCheck}
        description="Manage purchase requisitions and work order approvals."
      />
      {/* The lists show skeletons while loading and their own error state when empty, so the
          banner only appears when a refresh fails with data already on screen. */}
      {procurementLoad.status === 'error' && hasData && (
        <DataLoadNotice
          state={procurementLoad}
          what="purchase requisitions and work orders"
          onRetry={retryProcurement}
        />
      )}
      <PRGatingDashboard
        prs={prs}
        workOrders={workOrders}
        onApprovePr={approvePr}
        onUnlockWorkOrder={unlockWorkOrder}
        onUpdateFulfillment={updateFulfillment}
        onCreatePr={createPr}
        loadStatus={procurementLoad.status}
        onRetryLoad={retryProcurement}
      />
    </div>
  );
}
