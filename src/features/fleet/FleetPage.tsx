import { Wrench } from 'lucide-react';
import { useAuth } from '@/features/auth';
import { useOperationsData } from '@/features/operations';
import { DataLoadNotice } from '@/components/layout/DataLoadNotice';
import { PageHeader } from '@/components/ui/page-header';
import { VehicleRegistryTable } from './VehicleRegistryTable';
import { IncidentReportModal } from './IncidentReportModal';

export function FleetPage() {
  const { currentUser } = useAuth();
  const {
    vehicles,
    vehicleLoad,
    retryVehicles,
    logMileage,
    schedulePms,
    requestRepair,
    incidentModalOpen,
    incidentVehicle,
    submitIncident,
    closeIncident,
  } = useOperationsData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fleet & KM Monitoring"
        description="Track vehicles, log mileage, and manage PMS schedules."
        icon={Wrench}
      />
      {/*
        First load: the table shows skeleton rows / an error with Retry itself.
        A failed refresh with vehicles already on screen keeps the banner so the stale list is flagged.
      */}
      {vehicleLoad.status === 'error' && vehicles.length > 0 && (
        <DataLoadNotice state={vehicleLoad} what="vehicles" onRetry={retryVehicles} />
      )}
      <VehicleRegistryTable
        vehicles={vehicles}
        loadState={vehicleLoad}
        onRetry={retryVehicles}
        onLogMileage={logMileage}
        onSchedulePms={schedulePms}
        onRequestRepair={requestRepair}
      />
      {incidentVehicle && (
        <IncidentReportModal
          key={incidentVehicle.id}
          open={incidentModalOpen}
          onClose={closeIncident}
          vehiclePlate={incidentVehicle.plateNumber}
          reporterName={currentUser?.name || 'System'}
          onSubmit={submitIncident}
        />
      )}
    </div>
  );
}
