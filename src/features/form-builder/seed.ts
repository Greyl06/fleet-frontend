import type { TSRFFormData } from '@/features/logistics/tsrfFormData';
import type { FormDefinition, FormField, FormValues, FormWorkflow } from './types';

const returnedRequestorFieldAccess = Object.fromEntries(
  [
    'projectName',
    'department',
    'purposeOfRequest',
    'contactPerson',
    'contactNumber',
    'departureDate',
    'timeNeeded',
    'callTime',
    'vehicleType',
    'vehicleQuantity',
    'allocationType',
    'assignedVehicleId',
    'truckerName',
    'specialInstructions',
    'origin',
    'destination',
    'stops',
    'stops.locationName',
    'stops.address',
    'stops.waitingTimeMinutes',
    'stops.notes',
    'passengers',
    'passengers.name',
    'passengers.department',
    'passengers.role',
    'cargo',
    'cargo.description',
    'cargo.quantity',
    'cargo.weightKg',
    'cargo.isFragile',
  ].map((path) => [path, { department_requester: 'edit' }]),
) as NonNullable<FormWorkflow['stages'][number]['fieldPermissions']>;

const FLEET_PLOTTING_FIELDS = [
  'allocationType',
  'assignedVehicleId',
  'assignedDriverName',
  'estimatedFuelBudget',
  'estimatedMealBudget',
  'estimatedAccommodationBudget',
  'truckerName',
  'vendorId',
  'rateCardAmount',
  'standardKm',
  'overtimeRatePerHour',
  'dispatchMode',
] as const;

const THREE_PL_FIELDS = [
  'truckerName',
  'vendorId',
  'rateCardAmount',
  'standardKm',
  'overtimeRatePerHour',
] as const;

const DISPATCH_FIELDS = [
  'assignedVehicleId',
  'assignedDriverName',
  'truckerName',
  'dispatchMode',
] as const;

function fieldRoleMap(
  fields: readonly string[],
  roles: Record<string, 'edit' | 'read' | 'hidden'>,
): NonNullable<FormWorkflow['stages'][number]['fieldPermissions']> {
  return Object.fromEntries(fields.map((key) => [key, roles]));
}

const ENTITY_READ_ACCESS = {
  department_requester: 'read',
  procurement: 'read',
} as const;

function withEntityReadAccess(stages: FormWorkflow['stages']): FormWorkflow['stages'] {
  return stages.map((stage) => {
    const { entity, ...otherFieldPermissions } = stage.fieldPermissions ?? {};
    const merged: NonNullable<FormWorkflow['stages'][number]['fieldPermissions']> = {
      ...Object.fromEntries(
        Object.keys(returnedRequestorFieldAccess).map((path) => [
          path,
          { department_requester: 'read' as const },
        ]),
      ),
    };
    for (const [key, access] of Object.entries(otherFieldPermissions)) {
      merged[key] = { ...(merged[key] ?? {}), ...access };
    }
    merged.entity = { ...ENTITY_READ_ACCESS, ...entity };
    merged.endingKm = {
      department_requester: 'hidden',
      ...stage.fieldPermissions?.endingKm,
    };
    return { ...stage, fieldPermissions: merged };
  });
}

export const TSRF_WORKFLOW: FormWorkflow = {
  initialStage: 'submitted',
  stages: withEntityReadAccess([
    { id: 'draft', label: 'Draft', statusCategory: 'draft' },
    {
      id: 'submitted',
      label: 'BU Head Pre-Approval',
      statusCategory: 'in_review',
      approverScope: 'department_head',
    },
    {
      id: 'fleet_pre_plotting',
      label: 'Fleet Pre-Plotting',
      statusCategory: 'in_review',
      fieldPermissions: fieldRoleMap(FLEET_PLOTTING_FIELDS, {
        fleet_team: 'edit',
        admin: 'edit',
      }),
    },
    {
      id: 'procurement_confirmation',
      label: 'Procurement 3PL Confirmation',
      statusCategory: 'in_review',
      fieldPermissions: fieldRoleMap(THREE_PL_FIELDS, {
        procurement: 'edit',
        fleet_team: 'edit',
        admin: 'edit',
      }),
    },
    { id: 'ce_approval', label: 'CE Approval', statusCategory: 'in_review' },
    { id: 'cfo_approval', label: 'CFO Approval', statusCategory: 'in_review' },
    {
      id: 'fleet_acknowledgement',
      label: 'Fleet Acknowledgement',
      statusCategory: 'approved',
    },
    {
      id: 'dispatch_assignment',
      label: 'Plotting & Dispatch',
      statusCategory: 'approved',
      fieldPermissions: fieldRoleMap(DISPATCH_FIELDS, {
        fleet_team: 'edit',
        admin: 'edit',
      }),
    },
    { id: 'confirmed', label: 'Confirmed for Dispatch', statusCategory: 'approved' },
    {
      id: 'in_progress',
      label: 'In Progress',
      statusCategory: 'in_progress',
      fieldPermissions: { endingKm: { fleet_team: 'edit', admin: 'edit' } },
    },
    { id: 'completed', label: 'Completed', statusCategory: 'completed' },
    {
      id: 'returned',
      label: 'Returned',
      statusCategory: 'returned',
      fieldPermissions: returnedRequestorFieldAccess,
    },
    { id: 'rejected', label: 'Rejected', statusCategory: 'rejected' },
    { id: 'cancelled', label: 'Cancelled', statusCategory: 'cancelled' },
  ]),
  transitions: [
    { from: 'draft', to: 'submitted', roles: ['department_requester', 'admin'] },
    {
      from: 'draft',
      to: 'cancelled',
      roles: ['department_requester', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'submitted',
      to: 'fleet_pre_plotting',
      roles: ['approver', 'admin'],
      action: 'bu_head_approved',
    },
    { from: 'submitted', to: 'returned', roles: ['approver', 'admin'], reasonRequired: true },
    { from: 'submitted', to: 'rejected', roles: ['approver', 'admin'], reasonRequired: true },
    {
      from: 'submitted',
      to: 'cancelled',
      roles: ['department_requester', 'admin'],
      reasonRequired: true,
      action: 'cancelled',
    },
    {
      from: 'fleet_pre_plotting',
      to: 'ce_approval',
      roles: ['fleet_team', 'admin'],
      action: 'pre_plotted_asset',
    },
    {
      from: 'fleet_pre_plotting',
      to: 'procurement_confirmation',
      roles: ['fleet_team', 'admin'],
      action: 'routed_to_procurement',
    },
    {
      from: 'fleet_pre_plotting',
      to: 'returned',
      roles: ['fleet_team', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'procurement_confirmation',
      to: 'ce_approval',
      roles: ['procurement', 'admin'],
      action: 'procurement_3pl_confirmed',
    },
    {
      from: 'procurement_confirmation',
      to: 'fleet_pre_plotting',
      roles: ['procurement', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'procurement_confirmation',
      to: 'returned',
      roles: ['procurement', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'ce_approval',
      to: 'cfo_approval',
      roles: ['executive_approver', 'admin'],
      action: 'ce_approved',
    },
    {
      from: 'ce_approval',
      to: 'returned',
      roles: ['executive_approver', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'ce_approval',
      to: 'rejected',
      roles: ['executive_approver', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'cfo_approval',
      to: 'fleet_acknowledgement',
      roles: ['finance', 'admin'],
      action: 'cfo_approved',
    },
    {
      from: 'cfo_approval',
      to: 'returned',
      roles: ['finance', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'cfo_approval',
      to: 'rejected',
      roles: ['finance', 'admin'],
      reasonRequired: true,
    },
    {
      from: 'fleet_acknowledgement',
      to: 'dispatch_assignment',
      roles: ['fleet_team', 'admin'],
      action: 'fleet_acknowledged',
    },
    { from: 'dispatch_assignment', to: 'confirmed', roles: ['fleet_team', 'admin'] },
    { from: 'confirmed', to: 'in_progress', roles: ['fleet_team', 'admin'] },
    { from: 'in_progress', to: 'completed', roles: ['fleet_team', 'admin'] },
    {
      from: 'returned',
      to: 'submitted',
      roles: ['department_requester', 'admin'],
      action: 'resubmitted',
    },
    {
      from: 'returned',
      to: 'cancelled',
      roles: ['department_requester', 'admin'],
      reasonRequired: true,
      action: 'cancelled',
    },
  ],
  cutoff: {
    time: '16:00',
    timezone: 'Asia/Manila',
    latePolicy: 'flag',
  },
};

export const TSRF_V1: FormDefinition = {
  key: 'tsrf',
  name: 'Transportation Service Request Form',
  version: 1,
  status: 'published',
  layout: { mode: 'wizard', showReviewStep: true, showProgress: true },
  sections: [
    {
      id: 'intake-notice',
      title: 'TSRF Intake',
      step: 'Trip Details',
      fields: [
        {
          id: 'cutoff-notice',
          key: 'cutoff_notice',
          type: 'notice',
          label: 'Cut-off Notice',
          section: 'intake-notice',
          content: 'Regular TSRF intake is available until the daily 4:00 PM cut-off.',
        },
      ],
    },
    {
      id: 'trip-details',
      title: '1. Transportation Service Request',
      step: 'Trip Details',
      description: 'Specify the project, schedule, and vehicle allocation requirements.',
      fields: [
        {
          id: 'entity',
          key: 'entity',
          type: 'lookup',
          label: 'Entity',
          section: 'trip-details',
          required: true,
          dataSource: { kind: 'lov', listCode: 'ENTITIES' },
          meta: { reportable: true, pii: false },
        },
        {
          id: 'pin-id',
          key: 'pinId',
          type: 'entity_lookup',
          label: 'Project PIN',
          section: 'trip-details',
          required: false,
          dataSource: { kind: 'entity', entity: 'pins', valueField: 'id', labelField: 'pinNumber' },
          meta: { reportable: true, pii: false },
        },
        {
          id: 'pin-budget-item-id',
          key: 'pinBudgetItemId',
          type: 'entity_lookup',
          label: 'TSRF Budget Line Item',
          section: 'trip-details',
          required: false,
          dataSource: {
            kind: 'entity',
            entity: 'pin_budget_items',
            valueField: 'id',
            labelField: 'description',
            filterByForm: 'TSRF',
            dependsOnField: 'pinId',
          },
          meta: { reportable: true, pii: false },
        },
        {
          id: 'project-name',
          key: 'projectName',
          type: 'text',
          label: 'Project Name',
          section: 'trip-details',
          required: true,
          defaultValue: 'Asset Retrieval and KE Biometric Project',
        },
        {
          id: 'department',
          key: 'department',
          type: 'lookup',
          label: 'Requesting Department',
          section: 'trip-details',
          required: true,
          dataSource: { kind: 'lov', listCode: 'DEPARTMENTS' },
          meta: { reportable: true, pii: false },
          options: [
            { value: 'IT', label: 'Information Technology' },
            { value: 'LOG', label: 'Logistics & Dispatch' },
          ],
        },
        {
          id: 'departure-date',
          key: 'departureDate',
          type: 'date',
          label: 'Departure Date',
          section: 'trip-details',
          required: true,
          meta: { reportable: true, pii: false },
        },
        {
          id: 'call-time',
          key: 'callTime',
          type: 'time',
          label: 'Expected Call Time',
          section: 'trip-details',
          required: true,
        },
        {
          id: 'vehicle-type',
          key: 'vehicleType',
          type: 'lookup',
          label: 'Vehicle Type / Allocation',
          section: 'trip-details',
          required: true,
          dataSource: { kind: 'lov', listCode: 'VEHICLE_TYPES' },
          meta: { reportable: true, pii: false },
          width: 'full',
          options: [
            { value: 'VAN', label: 'Commuter Van' },
            { value: 'TRUCK6W', label: '6-Wheeler Truck' },
            { value: 'TRUCK10W', label: '10-Wheeler Truck' },
          ],
        },
        {
          id: 'allocation-type',
          key: 'allocationType',
          type: 'select',
          label: 'Allocation Type',
          section: 'trip-details',
          required: true,
          defaultValue: 'fleet_asset',
          options: [
            { value: 'fleet_asset', label: 'Fleet Asset' },
            { value: 'third_party_trucker', label: '3rd Party Trucker' },
          ],
        },
        {
          id: 'assigned-vehicle',
          key: 'assignedVehicleId',
          type: 'entity_lookup',
          label: 'Fleet Vehicle',
          section: 'trip-details',
          required: false,
          defaultValue: '',
          dataSource: {
            kind: 'entity',
            entity: 'vehicles',
            valueField: 'id',
            labelField: 'plateNumber',
          },
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'third_party_trucker' },
              show: false,
            },
          ],
        },
        {
          id: 'ending-km',
          key: 'endingKm',
          type: 'number',
          label: 'Ending Odometer (km)',
          section: 'trip-details',
          required: false,
          meta: { reportable: true, pii: false },
          rules: [
            {
              when: { field: 'allocationType', operator: 'neq', value: 'fleet_asset' },
              show: false,
            },
          ],
        },
        {
          id: 'trucker-name',
          key: 'truckerName',
          type: 'text',
          label: 'Third-party Trucker',
          section: 'trip-details',
          required: true,
          defaultValue: '',
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'fleet_asset' },
              show: false,
            },
          ],
        },
        {
          id: 'purpose-of-request',
          key: 'purposeOfRequest',
          type: 'text',
          label: 'Purpose of Request',
          section: 'trip-details',
          required: false,
          meta: { reportable: true, pii: false },
        },
        {
          id: 'contact-person',
          key: 'contactPerson',
          type: 'text',
          label: 'Contact Person',
          section: 'trip-details',
          required: false,
        },
        {
          id: 'contact-number',
          key: 'contactNumber',
          type: 'text',
          label: 'Contact Number',
          section: 'trip-details',
          required: false,
        },
        {
          id: 'time-needed',
          key: 'timeNeeded',
          type: 'time',
          label: 'Time Needed',
          section: 'trip-details',
          required: false,
        },
        {
          id: 'vehicle-quantity',
          key: 'vehicleQuantity',
          type: 'number',
          label: 'Quantity',
          section: 'trip-details',
          required: false,
          defaultValue: 1,
        },
        {
          id: 'special-instructions',
          key: 'specialInstructions',
          type: 'textarea',
          label: 'Special Instructions',
          section: 'trip-details',
          required: false,
          width: 'full',
        },
      ],
    },
    {
      id: 'route',
      title: '2. Multi-Stop Route & Location Management',
      step: 'Route & Stops',
      fields: [
        {
          id: 'origin',
          key: 'origin',
          type: 'text',
          label: 'Primary Origin',
          section: 'route',
          required: true,
        },
        {
          id: 'destination',
          key: 'destination',
          type: 'text',
          label: 'Primary Destination',
          section: 'route',
          required: true,
        },
        {
          id: 'stops',
          key: 'stops',
          type: 'repeater',
          label: 'Waypoints & Stops',
          section: 'route',
          minRows: 1,
          maxRows: 10,
          defaultValue: [
            {
              stopOrder: 1,
              locationName: 'MMG Warehouse',
              address: 'Building 4, MMG Logistics Complex',
              waitingTimeMinutes: 15,
              notes: 'Initial cargo loading',
            },
            {
              stopOrder: 2,
              locationName: 'Kingston Excell Facility',
              address: 'Lot 12 Kingston Industrial Park',
              waitingTimeMinutes: 45,
              notes: 'Unloading biometric terminals',
            },
          ],
          rowFields: [
            {
              id: 'stop-location',
              key: 'locationName',
              type: 'text',
              label: 'Stop Name',
              section: 'stop',
              required: true,
            },
            {
              id: 'stop-address',
              key: 'address',
              type: 'text',
              label: 'Address',
              section: 'stop',
              required: true,
            },
            {
              id: 'stop-wait',
              key: 'waitingTimeMinutes',
              type: 'number',
              label: 'Waiting Time (minutes)',
              section: 'stop',
            },
            { id: 'stop-notes', key: 'notes', type: 'textarea', label: 'Notes', section: 'stop' },
          ],
        },
      ],
    },
    {
      id: 'passengers',
      title: '3. Passenger Manifest',
      step: 'Passengers & Cargo',
      description: 'Record each passenger travelling on the request.',
      fields: [
        {
          id: 'passengers',
          key: 'passengers',
          type: 'repeater',
          label: 'Passengers',
          section: 'passengers',
          required: true,
          minRows: 1,
          maxRows: 10,
          defaultValue: [
            { name: 'Juan Dela Cruz', department: 'IT Support', role: 'Lead Technician' },
            { name: 'Maria Santos', department: 'Asset Management', role: 'Auditor' },
          ],
          rowFields: [
            {
              id: 'passenger-name',
              key: 'name',
              type: 'text',
              label: 'Name',
              section: 'passenger',
              required: true,
              meta: { reportable: false, pii: true },
            },
            {
              id: 'passenger-department',
              key: 'department',
              type: 'text',
              label: 'Department',
              section: 'passenger',
              required: true,
            },
            {
              id: 'passenger-role',
              key: 'role',
              type: 'text',
              label: 'Role',
              section: 'passenger',
            },
          ],
        },
      ],
    },
    {
      id: 'cargo',
      title: '4. Cargo & Equipment Control',
      step: 'Passengers & Cargo',
      fields: [
        {
          id: 'cargo',
          key: 'cargo',
          type: 'repeater',
          label: 'Cargo Items',
          section: 'cargo',
          maxRows: 10,
          defaultValue: [
            {
              description: 'KE Biometric Scanners (Pack of 10)',
              quantity: 2,
              weightKg: 15,
              isFragile: true,
            },
          ],
          rowFields: [
            {
              id: 'cargo-description',
              key: 'description',
              type: 'text',
              label: 'Description',
              section: 'cargo-item',
              required: true,
            },
            {
              id: 'cargo-quantity',
              key: 'quantity',
              type: 'number',
              label: 'Quantity',
              section: 'cargo-item',
              required: true,
            },
            {
              id: 'cargo-weight',
              key: 'weightKg',
              type: 'number',
              label: 'Weight (kg)',
              section: 'cargo-item',
            },
            {
              id: 'cargo-fragile',
              key: 'isFragile',
              type: 'checkbox',
              label: 'Fragile',
              section: 'cargo-item',
            },
          ],
        },
      ],
    },
    {
      id: 'fleet-plotting',
      title: '5. Fleet Pre-Plotting & Dispatch Details',
      step: 'Fleet Plotting',
      description: 'Completed by Fleet Operations and Procurement during pre-plotting and dispatch.',
      styleVariant: 'shaded',
      badgeText: 'Filled by Fleet / Procurement',
      fields: [
        {
          id: 'assigned-driver-name',
          key: 'assignedDriverName',
          type: 'text',
          label: 'Assigned Driver Name',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'third_party_trucker' },
              show: false,
            },
          ],
        },
        {
          id: 'estimated-fuel-budget',
          key: 'estimatedFuelBudget',
          type: 'number',
          label: 'Estimated Diesel / Gas Budget (PHP)',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'third_party_trucker' },
              show: false,
            },
          ],
        },
        {
          id: 'estimated-meal-budget',
          key: 'estimatedMealBudget',
          type: 'number',
          label: 'Estimated Meal Budget (PHP)',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'third_party_trucker' },
              show: false,
            },
          ],
        },
        {
          id: 'estimated-accommodation-budget',
          key: 'estimatedAccommodationBudget',
          type: 'number',
          label: 'Estimated Accommodation Budget (PHP)',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'third_party_trucker' },
              show: false,
            },
          ],
        },
        {
          id: 'vendor-id',
          key: 'vendorId',
          type: 'text',
          label: 'Vendor ID (3PL / Rental)',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'fleet_asset' },
              show: false,
            },
          ],
        },
        {
          id: 'rate-card-amount',
          key: 'rateCardAmount',
          type: 'number',
          label: 'Rate Card Amount (PHP)',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'fleet_asset' },
              show: false,
            },
          ],
        },
        {
          id: 'standard-km',
          key: 'standardKm',
          type: 'number',
          label: 'Standard KM',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'fleet_asset' },
              show: false,
            },
          ],
        },
        {
          id: 'overtime-rate-per-hour',
          key: 'overtimeRatePerHour',
          type: 'number',
          label: 'Overtime Rate per Hour (PHP)',
          section: 'fleet-plotting',
          required: false,
          rules: [
            {
              when: { field: 'allocationType', operator: 'eq', value: 'fleet_asset' },
              show: false,
            },
          ],
        },
        {
          id: 'dispatch-mode',
          key: 'dispatchMode',
          type: 'select',
          label: 'Dispatch Mode',
          section: 'fleet-plotting',
          required: false,
          defaultValue: 'mmg_dispatch',
          options: [
            { value: 'mmg_dispatch', label: 'MMG Dispatch (Printed Ticket)' },
            { value: 'outside_dispatch', label: 'Outside Dispatch (Soft Copy)' },
          ],
        },
      ],
    },
  ],
};

function rowsFor(values: FormValues, key: string): FormValues[] {
  return Array.isArray(values[key]) ? (values[key] as FormValues[]) : [];
}

function isFormValues(value: unknown): value is FormValues {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function projectFieldValues(fields: FormField[], values: FormValues): FormValues {
  const projected: FormValues = {};
  fields.forEach((field) => {
    if (
      field.type === 'notice' ||
      field.type === 'heading' ||
      !Object.prototype.hasOwnProperty.call(values, field.key)
    )
      return;

    const value = values[field.key];
    projected[field.key] =
      field.type === 'repeater' && Array.isArray(value)
        ? value.map((row) =>
            isFormValues(row) ? projectFieldValues(field.rowFields ?? [], row) : row,
          )
        : value;
  });
  return projected;
}

export function projectFormValuesToDefinition(
  definition: FormDefinition,
  values: FormValues,
): FormValues {
  return projectFieldValues(
    definition.sections.flatMap((section) => section.fields),
    values,
  );
}

export function serializeTsrfValues(values: FormValues): TSRFFormData {
  return {
    projectName: String(values.projectName ?? ''),
    department: String(values.department ?? ''),
    origin: String(values.origin ?? ''),
    destination: String(values.destination ?? ''),
    departureDate: String(values.departureDate ?? ''),
    callTime: String(values.callTime ?? ''),
    vehicleType: String(values.vehicleType ?? ''),
    allocationType: String(
      values.allocationType ?? 'fleet_asset',
    ) as TSRFFormData['allocationType'],
    ...(values.assignedVehicleId ? { assignedVehicleId: String(values.assignedVehicleId) } : {}),
    ...(values.endingKm !== undefined && values.endingKm !== ''
      ? { endingKm: Number(values.endingKm) }
      : {}),
    ...(values.truckerName ? { truckerName: String(values.truckerName) } : {}),
    stops: rowsFor(values, 'stops').map((row, index) => ({
      stopOrder: Number(row.stopOrder ?? index + 1),
      locationName: String(row.locationName ?? ''),
      address: String(row.address ?? ''),
      waitingTimeMinutes: Number(row.waitingTimeMinutes ?? 0),
      ...(row.notes ? { notes: String(row.notes) } : {}),
    })),
    passengers: rowsFor(values, 'passengers').map((row) => ({
      name: String(row.name ?? ''),
      department: String(row.department ?? ''),
      ...(row.role ? { role: String(row.role) } : {}),
    })),
    cargo: rowsFor(values, 'cargo').map((row) => ({
      description: String(row.description ?? ''),
      quantity: Number(row.quantity ?? 0),
      ...(row.weightKg !== undefined ? { weightKg: Number(row.weightKg) } : {}),
      isFragile: Boolean(row.isFragile),
    })),
  };
}
