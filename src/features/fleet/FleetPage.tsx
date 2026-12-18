import { useAuth } from '@/features/auth';
import { useOperationsData } from '@/features/operations';
import { DataLoadNotice } from '@/components/layout/DataLoadNotice';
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
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Fleet & KM Monitoring</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Track vehicles, log mileage, and manage PMS schedules.
        </p>
      </div>
      <DataLoadNotice state={vehicleLoad} what="vehicles" onRetry={retryVehicles} />
      <VehicleRegistryTable
        vehicles={vehicles}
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
