import type { FormDefinition, FormWorkflow } from './types';
import { TSRF_V1, TSRF_WORKFLOW } from './seed';

export type NewFormTemplate = 'blank' | 'inspection' | 'tsrf';

export interface NewFormIdentity {
  key: string;
  title: string;
  /** Empty means the default "v1 Initial Release". */
  versionName?: string;
}

/** The starting schema and workflow for a form created from the "New Form" dialog. */
export function buildNewFormTemplate(
  template: NewFormTemplate,
  identity: NewFormIdentity,
  now = Date.now(),
): { schema: FormDefinition; workflow: FormWorkflow } {
  const { key, title } = identity;
  const versionName = identity.versionName?.trim() || 'v1 Initial Release';
  let schema: FormDefinition;
  let workflow: FormWorkflow;

  if (template === 'tsrf') {
    schema = {
      ...structuredClone(TSRF_V1),
      key,
      name: title,
      version: 1,
      versionName: versionName,
      status: 'draft',
    };
    workflow = structuredClone(TSRF_WORKFLOW);
  } else if (template === 'inspection') {
    schema = {
      key,
      name: title,
      version: 1,
      versionName: versionName,
      status: 'draft',
      sections: [
        {
          id: 'sec-vehicle',
          title: 'Vehicle & Inspection Information',
          description: 'Select the fleet vehicle and record the initial reading.',
          fields: [
            {
              id: `field-${now}-1`,
              key: 'assignedVehicleId',
              type: 'entity_lookup',
              label: 'Vehicle Plate Number',
              section: 'sec-vehicle',
              required: true,
              dataSource: {
                kind: 'entity',
                entity: 'vehicles',
                valueField: 'id',
                labelField: 'plateNumber',
              },
              width: 'half',
            },
            {
              id: `field-${now}-2`,
              key: 'odometerReading',
              type: 'number',
              label: 'Current Odometer (KM)',
              section: 'sec-vehicle',
              required: true,
              placeholder: 'e.g. 52000',
              width: 'half',
            },
          ],
        },
        {
          id: 'sec-checklist',
          title: 'Roadworthiness Checklist',
          description: 'Confirm physical checks before vehicle departure.',
          fields: [
            {
              id: `field-${now}-3`,
              key: 'brakesCheck',
              type: 'checkbox',
              label: 'Brakes & parking brake working properly',
              section: 'sec-checklist',
              required: true,
              width: 'half',
            },
            {
              id: `field-${now}-4`,
              key: 'tiresCheck',
              type: 'checkbox',
              label: 'Tires pressure and condition inspected',
              section: 'sec-checklist',
              required: true,
              width: 'half',
            },
            {
              id: `field-${now}-5`,
              key: 'lightsCheck',
              type: 'checkbox',
              label: 'All headlights, signals and hazards working',
              section: 'sec-checklist',
              required: true,
              width: 'half',
            },
            {
              id: `field-${now}-6`,
              key: 'fluidsCheck',
              type: 'checkbox',
              label: 'Engine oil, coolant, and brake fluid checked',
              section: 'sec-checklist',
              required: true,
              width: 'half',
            },
            {
              id: `field-${now}-7`,
              key: 'remarks',
              type: 'textarea',
              label: 'Inspector Remarks / Notes',
              section: 'sec-checklist',
              placeholder: 'Optional notes on vehicle condition or remarks...',
              width: 'full',
            },
          ],
        },
      ],
    };
    workflow = {
      initialStage: 'submitted',
      stages: [
        { id: 'draft', label: 'Draft', statusCategory: 'draft' },
        { id: 'submitted', label: 'Submitted', statusCategory: 'in_review' },
        { id: 'approved', label: 'Approved', statusCategory: 'approved' },
        { id: 'completed', label: 'Completed', statusCategory: 'completed' },
      ],
      transitions: [
        {
          from: 'draft',
          to: 'submitted',
          roles: ['driver', 'department_requester', 'admin'],
          action: 'Submit',
        },
        {
          from: 'submitted',
          to: 'approved',
          roles: ['fleet_manager', 'admin'],
          action: 'Approve',
        },
        {
          from: 'approved',
          to: 'completed',
          roles: ['logistics_officer', 'fleet_manager', 'admin'],
          action: 'Complete',
        },
      ],
      cutoff: {
        time: '16:00',
        timezone: 'Asia/Manila',
        latePolicy: 'flag',
      },
    };
  } else {
    // Blank starter
    schema = {
      key,
      name: title,
      version: 1,
      versionName: versionName,
      status: 'draft',
      sections: [
        {
          id: 'sec-general',
          title: 'General Information',
          description: 'Initial intake fields for this form.',
          fields: [
            {
              id: `field-${now}-1`,
              key: 'title',
              type: 'text',
              label: 'Form Title / Subject',
              section: 'sec-general',
              required: true,
              placeholder: 'Enter subject or title...',
              width: 'full',
            },
          ],
        },
      ],
    };
    workflow = {
      initialStage: 'submitted',
      stages: [
        { id: 'draft', label: 'Draft', statusCategory: 'draft' },
        { id: 'submitted', label: 'Submitted', statusCategory: 'in_review' },
        { id: 'approved', label: 'Approved', statusCategory: 'approved' },
        { id: 'completed', label: 'Completed', statusCategory: 'completed' },
      ],
      transitions: [
        {
          from: 'draft',
          to: 'submitted',
          roles: ['department_requester', 'admin'],
          action: 'Submit',
        },
        {
          from: 'submitted',
          to: 'approved',
          roles: ['approver', 'admin'],
          action: 'Approve',
        },
        {
          from: 'approved',
          to: 'completed',
          roles: ['logistics_officer', 'admin'],
          action: 'Complete',
        },
      ],
      cutoff: {
        time: '16:00',
        timezone: 'Asia/Manila',
        latePolicy: 'flag',
      },
    };
  }

  return { schema, workflow };
}
