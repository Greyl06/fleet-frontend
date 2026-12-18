// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TSRF_WORKFLOW } from '../src/features/form-builder/seed';
import type { FormDefinition, FormWorkflow } from '../src/features/form-builder/types';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  notify: vi.fn(),
}));

vi.mock('@/lib/api', () => ({ apiFetch: mocks.apiFetch }));
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'user-1' } }),
}));
vi.mock('@/features/lov', () => ({
  useLov: () => ({
    lists: [
      { id: 'list-entities', code: 'ENTITIES', name: 'Entities' },
      { id: 'list-vendors', code: 'VENDORS', name: 'Vendors' },
      { id: 'list-pickup', code: 'PICKUP_POINT', name: 'Pickup Point' },
    ],
    getAttributes: () => [],
    getActiveItems: (listCode: string) => {
      if (listCode === 'ENTITIES') {
        return [
          { id: 'e1', code: 'GVE', label: 'GVE' },
          { id: 'e2', code: 'GVI', label: 'GVI' },
          { id: 'e3', code: 'HULMA', label: 'HULMA' },
        ];
      }
      if (listCode === 'VENDORS') {
        return [
          {
            id: 'v1',
            code: 'VND-001',
            label: 'Hulma Manila',
            attrs: { rate_card: 18500 },
          },
        ];
      }
      if (listCode === 'PICKUP_POINT') {
        return [
          { id: 'p1', code: 'MAKATI_HUB', label: 'Makati Hub' },
          { id: 'p2', code: 'BGC_DEPOT', label: 'BGC Depot' },
        ];
      }
      return [];
    },
  }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: mocks.notify, warning: mocks.notify, error: mocks.notify }),
}));

import {
  applyCalculatedFields,
  computeCalculatedFieldValue,
} from '../src/features/form-builder/calculations';
import { FormBuilderPage } from '../src/features/form-builder/FormBuilderPage';
import { FormPrintView } from '../src/features/form-builder/FormPrintView';
import { FormRenderer } from '../src/features/form-builder/FormRenderer';
import {
  validateFormDefinition,
  validateFormWorkflow,
} from '../src/features/form-builder/validation';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('dynamic form & workflow capabilities', () => {
  it('computes sum, multiply, and subtract formulas safely', () => {
    expect(
      computeCalculatedFieldValue('sum', ['a', 'b', 'c'], { a: 1200, b: '350.5', c: null }),
    ).toBe(1550.5);
    expect(computeCalculatedFieldValue('multiply', ['qty', 'rate'], { qty: 3, rate: 2500 })).toBe(
      7500,
    );
    expect(
      computeCalculatedFieldValue('subtract', ['budget', 'spent'], { budget: 10000, spent: 2750 }),
    ).toBe(7250);
  });

  it('validates radio LOV/custom choices, signature, calculation, autoFillFrom, and executive_approver workflow', () => {
    const definition: FormDefinition = {
      key: 'tsrf-dynamic',
      name: 'Dynamic TSRF',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'req',
          title: 'Requestor Details',
          columnSpan: 'half',
          styleVariant: 'default',
          fields: [
            {
              id: 'entity',
              key: 'entity',
              type: 'radio',
              label: 'Entity',
              section: 'req',
              choiceLayout: 'horizontal',
              dataSource: { kind: 'lov', listCode: 'ENTITIES' },
            },
            {
              id: 'vendor',
              key: 'vendor',
              type: 'lookup',
              label: 'Vendor',
              section: 'req',
              dataSource: { kind: 'lov', listCode: 'VENDORS' },
            },
            {
              id: 'rateCard',
              key: 'rateCard',
              type: 'number',
              label: 'Rate Card',
              section: 'req',
              autoFillFrom: { sourceField: 'vendor', attributeKey: 'rate_card' },
            },
          ],
        },
        {
          id: 'fleet',
          title: 'Plotting Details',
          columnSpan: 'half',
          styleVariant: 'shaded',
          badgeText: 'To be filled up by FLEET',
          fields: [
            { id: 'diesel', key: 'diesel', type: 'number', label: 'Diesel/Gas', section: 'fleet' },
            { id: 'meal', key: 'meal', type: 'number', label: 'Meal', section: 'fleet' },
            {
              id: 'estimatedBudget',
              key: 'estimatedBudget',
              type: 'number',
              label: 'Estimated Budget',
              section: 'fleet',
              calculation: { operation: 'sum', sourceFields: ['diesel', 'meal'] },
            },
            {
              id: 'sig',
              key: 'sig',
              type: 'signature',
              label: 'Signature',
              section: 'fleet',
            },
          ],
        },
      ],
    };

    expect(validateFormDefinition(definition, new Set(['ENTITIES', 'VENDORS']))).toEqual([]);

    const computed = applyCalculatedFields(definition, { diesel: 1500, meal: 600 });
    expect(computed.estimatedBudget).toBe(2100);

    const workflow: FormWorkflow = {
      initialStage: 'draft',
      stages: [
        { id: 'draft', label: 'Draft', statusCategory: 'draft' },
        {
          id: 'ce',
          label: 'CE Approval',
          statusCategory: 'in_review',
          approverScope: 'specific_user',
          assignedUserId: 'user-ce-1',
        },
        { id: 'approved', label: 'Approved', statusCategory: 'approved' },
      ],
      transitions: [
        {
          from: 'draft',
          to: 'ce',
          roles: ['department_requester'],
          notifyByEmail: true,
          notifyTargets: ['target_stage_roles', 'requestor'],
        },
        {
          from: 'ce',
          to: 'approved',
          roles: ['executive_approver'],
        },
      ],
      cutoff: { time: '12:00', timezone: 'Asia/Manila', latePolicy: 'flag' },
    };

    const allFields = definition.sections.flatMap((section) => section.fields);
    expect(validateFormWorkflow(workflow, allFields, ['req', 'fleet'])).toEqual([]);
  });

  it('renders radio choices, shaded section badges, auto-filled attributes, and live calculations in FormRenderer', () => {
    const definition: FormDefinition = {
      key: 'tsrf-render',
      name: 'TSRF Render Test',
      version: 1,
      status: 'published',
      sections: [
        {
          id: 'req',
          title: 'Request Details',
          columnSpan: 'half',
          styleVariant: 'default',
          fields: [
            {
              id: 'entity',
              key: 'entity',
              type: 'radio',
              label: 'Entity',
              section: 'req',
              choiceLayout: 'horizontal',
              dataSource: { kind: 'lov', listCode: 'ENTITIES' },
            },
            {
              id: 'vendor',
              key: 'vendor',
              type: 'lookup',
              label: 'Vendor ID',
              section: 'req',
              dataSource: { kind: 'lov', listCode: 'VENDORS' },
            },
            {
              id: 'rateCard',
              key: 'rateCard',
              type: 'number',
              label: 'Rate Card',
              section: 'req',
              autoFillFrom: { sourceField: 'vendor', attributeKey: 'rate_card' },
            },
          ],
        },
        {
          id: 'fleet',
          title: 'Fleet Section',
          columnSpan: 'half',
          styleVariant: 'shaded',
          badgeText: 'To be filled up by FLEET',
          fields: [
            { id: 'diesel', key: 'diesel', type: 'number', label: 'Diesel/Gas', section: 'fleet' },
            { id: 'meal', key: 'meal', type: 'number', label: 'Meal', section: 'fleet' },
            {
              id: 'estimatedBudget',
              key: 'estimatedBudget',
              type: 'number',
              label: 'Estimated Budget',
              section: 'fleet',
              calculation: { operation: 'sum', sourceFields: ['diesel', 'meal'] },
            },
          ],
        },
      ],
    };

    render(<FormRenderer definition={definition} validationOnly />);

    expect(screen.getByText('To be filled up by FLEET')).toBeTruthy();
    expect(screen.getByText('GVE')).toBeTruthy();
    expect(screen.getByText('GVI')).toBeTruthy();
    expect(screen.getByText('HULMA')).toBeTruthy();

    const vendorSelect = screen.getByLabelText('Vendor ID') as HTMLSelectElement;
    fireEvent.change(vendorSelect, { target: { value: 'VND-001' } });
    const rateCardInput = screen.getByLabelText('Rate Card') as HTMLInputElement;
    expect(rateCardInput.value).toBe('18500');

    const dieselInput = screen.getByLabelText('Diesel/Gas') as HTMLInputElement;
    const mealInput = screen.getByLabelText('Meal') as HTMLInputElement;
    const totalInput = screen.getByLabelText(/Estimated Budget/) as HTMLInputElement;

    fireEvent.change(dieselInput, { target: { value: '1200' } });
    fireEvent.change(mealInput, { target: { value: '450' } });
    expect(totalInput.value).toBe('1650');
    expect(totalInput.disabled).toBe(true);
  });

  it('validates LOV lookup columns inside repeaters', () => {
    const validDef: FormDefinition = {
      key: 'loading-valid',
      name: 'Loading Valid',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'main',
          title: 'Main',
          fields: [
            {
              id: 'loading_list',
              key: 'loading_list',
              type: 'repeater',
              label: 'Loading List',
              section: 'main',
              rowFields: [
                {
                  id: 'pickup-col',
                  key: 'pickup_point',
                  type: 'lookup',
                  label: 'Pickup Point',
                  section: 'main',
                  dataSource: { kind: 'lov', listCode: 'PICKUP_POINT' },
                },
              ],
            },
          ],
        },
      ],
    };

    expect(validateFormDefinition(validDef, new Set(['PICKUP_POINT']))).toEqual([]);
    expect(validateFormDefinition(validDef, new Set(['ENTITIES']))).toContain(
      'Field "Pickup Point" references unknown LOV list "PICKUP_POINT".',
    );

    const missingLovDef = structuredClone(validDef);
    delete missingLovDef.sections[0].fields[0].rowFields![0].dataSource;
    expect(validateFormDefinition(missingLovDef, new Set(['PICKUP_POINT']))).toContain(
      'Lookup field "Pickup Point" needs a Reference Data List (LOV).',
    );
  });

  it('renders and submits LOV lookup columns inside a repeater', async () => {
    const definition: FormDefinition = {
      key: 'loading-render',
      name: 'Loading Render',
      version: 1,
      status: 'published',
      sections: [
        {
          id: 'main',
          title: 'Main',
          fields: [
            {
              id: 'loading_list',
              key: 'loading_list',
              type: 'repeater',
              label: 'Loading List',
              section: 'main',
              rowFields: [
                {
                  id: 'pickup-col',
                  key: 'pickup_point',
                  type: 'lookup',
                  label: 'Pickup Point',
                  section: 'main',
                  dataSource: { kind: 'lov', listCode: 'PICKUP_POINT' },
                },
              ],
            },
          ],
        },
      ],
    };

    const onSubmit = vi.fn();
    render(<FormRenderer definition={definition} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: /Add Loading List/ }));
    const pickupSelect = screen.getByLabelText('Pickup Point') as HTMLSelectElement;
    expect(screen.getByRole('option', { name: 'Makati Hub' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'BGC Depot' })).toBeTruthy();

    fireEvent.change(pickupSelect, { target: { value: 'MAKATI_HUB' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        loading_list: [{ pickup_point: 'MAKATI_HUB' }],
      }),
    );
  });

  it('allows adding and configuring LOV row fields in FormBuilderPage', async () => {
    const schema = {
      key: 'loading-test',
      name: 'Loading Test',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'general',
          title: 'General',
          fields: [
            {
              id: 'loading_list',
              key: 'loading_list',
              type: 'repeater',
              label: 'Loading List',
              section: 'general',
              minRows: 0,
              rowFields: [
                {
                  id: 'row-1',
                  key: 'item_1',
                  type: 'text',
                  label: 'New row field',
                  section: 'general',
                },
              ],
            },
          ],
        },
      ],
    };
    let savedSchema = schema;
    mocks.apiFetch.mockImplementation(async (url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => {
        if (init?.method === 'PUT') {
          savedSchema = JSON.parse(String(init.body)).schema;
          return { id: 'draft-id', version: 1 };
        }
        if (url === '/api/forms') return [];
        return {
          id: 'definition-id',
          name: 'Loading Test',
          versions: [
            {
              id: 'draft-id',
              version: 1,
              status: 'draft',
              schema: savedSchema,
              workflow: TSRF_WORKFLOW,
            },
          ],
        };
      },
    }));

    render(
      <MemoryRouter initialEntries={['/form-builder/forms/loading-test']}>
        <FormBuilderPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Data & Logic/ }));
    fireEvent.click(screen.getByRole('button', { name: /Add LOV Field/ }));

    const lovSelect = screen.getByLabelText('Repeater field 2 LOV list') as HTMLSelectElement;
    fireEvent.change(lovSelect, { target: { value: 'PICKUP_POINT' } });

    const lovLabelInput = screen.getByLabelText('Repeater field 2 label') as HTMLInputElement;
    expect(lovLabelInput.value).toBe('Pickup Point');

    const row1TypeSelect = screen.getByLabelText('Repeater field 1 type') as HTMLSelectElement;
    fireEvent.change(row1TypeSelect, { target: { value: 'lookup' } });
    const row1LovSelect = screen.getByLabelText('Repeater field 1 LOV list') as HTMLSelectElement;
    fireEvent.change(row1LovSelect, { target: { value: 'ENTITIES' } });

    await waitFor(
      () => {
        expect(mocks.apiFetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
      },
      { timeout: 5000 },
    );

    const saves = mocks.apiFetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
    const lastSavedBody = JSON.parse(String(saves[saves.length - 1][1].body));
    const savedRowFields = lastSavedBody.schema.sections[0].fields[0].rowFields;

    expect(savedRowFields).toHaveLength(2);
    expect(savedRowFields[0]).toMatchObject({
      type: 'lookup',
      label: 'Entities',
      dataSource: { kind: 'lov', listCode: 'ENTITIES' },
    });
    expect(savedRowFields[1]).toMatchObject({
      type: 'lookup',
      label: 'Pickup Point',
      key: 'pickup_point',
      dataSource: { kind: 'lov', listCode: 'PICKUP_POINT' },
    });
  }, 15000);

  it('allows dragging a field from one section into an empty target section', async () => {
    const schema = {
      key: 'drag-section-test',
      name: 'Drag Section Test',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'trip-details',
          title: 'Trip Request Details',
          fields: [
            {
              id: 'driver_name',
              key: 'driver_name',
              type: 'text',
              label: 'Driver Name',
              section: 'trip-details',
            },
            {
              id: 'special_instruction',
              key: 'special_instruction',
              type: 'textarea',
              label: 'Special Instruction',
              section: 'trip-details',
            },
          ],
        },
        {
          id: 'plotting-details',
          title: 'Plotting Details',
          fields: [],
        },
      ],
    };
    let savedSchema = schema;
    mocks.apiFetch.mockImplementation(async (url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => {
        if (init?.method === 'PUT') {
          savedSchema = JSON.parse(String(init.body)).schema;
          return { id: 'draft-id', version: 1 };
        }
        if (url === '/api/forms') return [];
        return {
          id: 'definition-id',
          name: 'Drag Section Test',
          versions: [
            {
              id: 'draft-id',
              version: 1,
              status: 'draft',
              schema: savedSchema,
              workflow: TSRF_WORKFLOW,
            },
          ],
        };
      },
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/form-builder/forms/drag-section-test']}>
        <FormBuilderPage />
      </MemoryRouter>,
    );

    const driverLabel = await screen.findByText('Driver Name', { selector: 'span' });
    const driverCard = driverLabel.closest('[draggable="true"]') as HTMLElement;
    const targetSection = container.querySelector('#plotting-details') as HTMLElement;
    expect(driverCard).toBeTruthy();
    expect(targetSection).toBeTruthy();

    const dataStore = new Map<string, string>();
    const dataTransfer = {
      setData: (k: string, v: string) => dataStore.set(k, v),
      getData: (k: string) => dataStore.get(k) ?? '',
      effectAllowed: 'move',
    };

    fireEvent.dragStart(driverCard, { dataTransfer });
    fireEvent.dragOver(targetSection, { dataTransfer });
    fireEvent.drop(targetSection, { dataTransfer });

    await waitFor(
      () => {
        expect(mocks.apiFetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
      },
      { timeout: 5000 },
    );

    const saves = mocks.apiFetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
    const lastSavedBody = JSON.parse(String(saves[saves.length - 1][1].body));
    expect(lastSavedBody.schema.sections[0].fields.map((f: { id: string }) => f.id)).toEqual([
      'special_instruction',
    ]);
    expect(lastSavedBody.schema.sections[1].fields).toEqual([
      expect.objectContaining({
        id: 'driver_name',
        section: 'plotting-details',
      }),
    ]);
  }, 15000);

  it('supports display-only heading fields for visual sub-groupings without submitting values', async () => {
    const definition: FormDefinition = {
      key: 'plotting-headings',
      name: 'Plotting Headings',
      version: 1,
      status: 'published',
      sections: [
        {
          id: 'plotting',
          title: 'Plotting Details',
          fields: [
            {
              id: 'allocation',
              key: 'allocation',
              type: 'select',
              label: 'Allocation',
              section: 'plotting',
              options: [
                { value: 'asset', label: 'Fleet Asset' },
                { value: 'rental', label: 'Rental' },
              ],
            },
            {
              id: 'budget_heading',
              key: 'budget_heading',
              type: 'heading',
              label: 'Estimated Budget (as needed)',
              content: 'Fill in fuel, meal, and accommodation estimates.',
              section: 'plotting',
              visibility: {
                mode: 'show_when',
                match: 'all',
                conditions: [{ field: 'allocation', operator: 'eq', value: 'asset' }],
              },
            },
            {
              id: 'diesel',
              key: 'diesel',
              type: 'number',
              label: 'Diesel/Gas',
              section: 'plotting',
            },
          ],
        },
      ],
    };

    expect(validateFormDefinition(definition, new Set())).toEqual([]);

    const invalidRef = structuredClone(definition);
    invalidRef.sections[0].fields[2].visibility = {
      mode: 'show_when',
      match: 'all',
      conditions: [{ field: 'budget_heading', operator: 'exists' }],
    };
    expect(validateFormDefinition(invalidRef, new Set())).toContain(
      'Field "Diesel/Gas" visibility references an unavailable source field.',
    );

    const onSubmit = vi.fn();
    render(<FormRenderer definition={definition} onSubmit={onSubmit} />);

    expect(screen.queryByText('Estimated Budget (as needed)')).toBeNull();
    fireEvent.change(screen.getByLabelText('Allocation'), { target: { value: 'asset' } });
    expect(screen.getByText('Estimated Budget (as needed)')).toBeTruthy();
    expect(screen.getByText('Fill in fuel, meal, and accommodation estimates.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Diesel/Gas'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        allocation: 'asset',
        diesel: 1500,
      }),
    );

    cleanup();
    render(
      <FormPrintView
        definition={definition}
        values={{ allocation: 'asset', diesel: 1500 }}
        submissionNumber="TSRF-2026-001"
        labelSnapshots={{}}
      />,
    );
    expect(screen.getByText('Estimated Budget (as needed)')).toBeTruthy();
    expect(screen.getByText('Fill in fuel, meal, and accommodation estimates.')).toBeTruthy();
  });
});
