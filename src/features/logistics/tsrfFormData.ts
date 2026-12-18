/** Shape of a TSRF request as the legacy TSRF endpoints and App's request log use it. */

export interface RouteStop {
  stopOrder: number;
  locationName: string;
  address: string;
  waitingTimeMinutes: number;
  notes?: string;
}

export interface Passenger {
  name: string;
  department: string;
  role?: string;
}

export interface CargoItem {
  description: string;
  quantity: number;
  weightKg?: number;
  isFragile: boolean;
}

export interface TSRFFormData {
  projectName: string;
  department: string;
  origin: string;
  destination: string;
  departureDate: string;
  callTime: string;
  vehicleType: string;
  allocationType?: 'fleet_asset' | 'third_party_trucker';
  assignedVehicleId?: string;
  endingKm?: number;
  truckerName?: string;
  stops: RouteStop[];
  passengers: Passenger[];
  cargo: CargoItem[];
}
