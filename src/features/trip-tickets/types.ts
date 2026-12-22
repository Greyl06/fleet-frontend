export interface ItineraryRow {
  lineNo?: number;
  date: string;
  from: string;
  to: string;
  departureTime: string;
  arrivalTime: string;
  odoStart?: number | null;
  odoEnd?: number | null;
  rfidCost?: number | null;
  picName: string;
  signature: string;
}

export interface TripTicketOpex {
  fuel?: number;
  rfid?: number;
  parking?: number;
  meal?: number;
  accommodation?: number;
  others?: number;
  totalAmount?: number;
}

export interface TripTicketManpower {
  timeIn?: string;
  timeOut?: string;
  totalHours?: number | null;
  regularHours?: number | null;
  overtimeHours?: number | null;
}

export type DriverRating = 'excellent' | 'good' | 'average' | 'poor' | 'bad';

export interface TripTicket {
  id: string;
  ticketNumber: string;
  submissionId: string;
  tsrfNumber: string;
  allocationType: string;
  dispatchMode: 'mmg_dispatch' | 'outside_dispatch';
  status: 'issued' | 'in_transit' | 'completed' | 'cancelled';
  projectName: string;
  pinNumber: string | null;
  purpose: string | null;
  dateNeeded: string | null;
  callTime: string | null;
  departureTime: string | null;
  serviceProvider: string | null;
  vehicleType: string | null;
  assignedVehicleId: string | null;
  plateNumber: string | null;
  driverName: string | null;
  driverContact: string | null;
  specialInstructions: string | null;
  dropoffPoints: string[];
  itinerary: ItineraryRow[];
  odoStart: number | null;
  odoEnd: number | null;
  deliveredInFull: boolean | null;
  arrivedOnTime: boolean | null;
  opex: TripTicketOpex;
  manpower: TripTicketManpower;
  driverRating: DriverRating | null;
  customerFeedback: string | null;
  ratingRemarks: string | null;
  preparedByName: string;
  sgOnDutyName: string | null;
  receivedByName: string | null;
  issuedAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

