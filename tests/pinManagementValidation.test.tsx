// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LovProvider } from '../src/features/lov';
import { PinManagementPanel } from '../src/features/maintenance/PinManagementPanel';

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockApiFetch = vi.fn();

vi.mock('@/lib/api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'admin-1', name: 'Admin', role: 'admin' } }),
}));

vi.mock('@/features/activity', () => ({
  useActivityLog: () => ({ addLog: vi.fn() }),
}));

vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    warning: vi.fn(),
  }),
}));

const LOV_LISTS = [
  {
    id: 'l-bt',
    code: 'BUDGET_TYPES',
    name: 'Budget Types',
    description: '',
    isSystem: true,
    supportsHierarchy: false,
    status: 'active',
  },
  {
    id: 'l-uom',
    code: 'UOM',
    name: 'Units of Measure',
    description: '',
    isSystem: true,
    supportsHierarchy: false,
    status: 'active',
  },
  {
    id: 'l-bf',
    code: 'BUDGET_FORMS',
    name: 'Budget Forms',
    description: '',
    isSystem: true,
    supportsHierarchy: false,
    status: 'active',
  },
  {
    id: 'l-gl',
    code: 'GL_ACCOUNTS',
    name: 'GL Accounts',
    description: '',
    isSystem: true,
    supportsHierarchy: false,
    status: 'active',
  },
  {
    id: 'l-li',
    code: 'LINE_ITEMS',
    name: 'Line Items',
    description: '',
    isSystem: true,
    supportsHierarchy: false,
    status: 'active',
  },
];

const LOV_ITEMS: Record<string, Array<Record<string, unknown>>> = {
  BUDGET_TYPES: [
    {
      id: 'bt-1',
      code: 'INITIAL_BUDGET',
      label: 'Initial Budget',
      sortOrder: 0,
      status: 'active',
      attrs: {},
    },
    {
      id: 'bt-2',
      code: 'BUDGET_ADDITION',
      label: 'Budget Addition',
      sortOrder: 1,
      status: 'active',
      attrs: {},
    },
  ],
  UOM: [
    { id: 'u-1', code: 'unit', label: 'unit', sortOrder: 0, status: 'active', attrs: {} },
    { id: 'u-2', code: 'liters', label: 'liters', sortOrder: 1, status: 'active', attrs: {} },
  ],
  BUDGET_FORMS: [
    { id: 'f-1', code: 'TSRF', label: 'TSRF', sortOrder: 0, status: 'active', attrs: {} },
    { id: 'f-2', code: 'MRF', label: 'MRF', sortOrder: 1, status: 'active', attrs: {} },
  ],
  GL_ACCOUNTS: [
    { id: 'g-1', code: '504010', label: 'Rentals', sortOrder: 0, status: 'active', attrs: {} },
    { id: 'g-2', code: '507010', label: 'Meals', sortOrder: 1, status: 'active', attrs: {} },
  ],
  LINE_ITEMS: [
    {
      id: 'li-1',
      code: 'VEHICLE_COMMUTER_VAN',
      label: 'Vehicle - Commuter Van',
      sortOrder: 0,
      status: 'active',
      attrs: {
        budget_type: 'Initial Budget',
        uom: 'unit',
        unit_cost: 3500,
        gl_number: '504010',
        gl_category: 'Rentals',
        forms: 'TSRF',
        remarks: '',
      },
    },
  ],
};

function mockLovAndPinFetch(customPinHandler?: (url: string, init?: RequestInit) => unknown) {
  mockApiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (customPinHandler) {
      const handled = customPinHandler(url, init);
      if (handled) return handled;
    }
    // Older backend without the snapshot endpoint: exercises the per-list fallback.
    if (url === '/api/lov/snapshot') return { ok: false, status: 404, json: async () => ({}) };
    if (url === '/api/lov/lists') {
      return { ok: true, json: async () => LOV_LISTS };
    }
    const listMatch = url.match(/^\/api\/lov\/lists\/([^/]+)$/);
    if (listMatch) {
      const list = LOV_LISTS.find((item) => item.code === listMatch[1]);
      return { ok: true, json: async () => ({ ...list, attributes: [] }) };
    }
    const itemsMatch = url.match(/^\/api\/lov\/lists\/([^/]+)\/items$/);
    if (itemsMatch) {
      return { ok: true, json: async () => LOV_ITEMS[itemsMatch[1]] ?? [] };
    }
    return { ok: true, json: async () => [] };
  });
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mockLovAndPinFetch();
});

describe('PinManagementPanel 2-step PIN wizard & LOV-driven budget item form', () => {
  it('omits PO Number and Project Duration and validates Step 1 inline before advancing to Step 2', async () => {
    render(
      <LovProvider>
        <PinManagementPanel sidebarCollapsed={false} onToggleSidebar={vi.fn()} />
      </LovProvider>,
    );

    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledWith('/api/pins?includeItems=true'));

    // Directory table should not show PO Number or Project Duration columns
    expect(screen.queryByRole('columnheader', { name: /po number/i })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /project duration/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /create pin/i }));

    const modal = within(screen.getByRole('dialog'));

    // Step 1 should NOT show PO Number, Project Duration, or inline Add Budget Item inputs
    expect(modal.queryByLabelText(/po number/i)).toBeNull();
    expect(modal.queryByLabelText(/project duration/i)).toBeNull();
    expect(modal.queryByLabelText(/items \/ description/i)).toBeNull();

    // Trying to advance Step 1 with empty required fields shows inline errors
    fireEvent.click(modal.getByRole('button', { name: /next: add budget items/i }));

    const projectNameInput = modal.getByLabelText(/project name/i);
    const pinNumberInput = modal.getByLabelText(/pin number/i);
    expect(projectNameInput.getAttribute('aria-invalid')).toBe('true');
    expect(pinNumberInput.getAttribute('aria-invalid')).toBe('true');
    expect(modal.getByText('Project Name is required.')).toBeTruthy();
    expect(modal.getByText('Pin Number is required.')).toBeTruthy();
    expect(mockToastError).not.toHaveBeenCalled();

    // Fill Step 1 and advance to Step 2
    fireEvent.change(projectNameInput, { target: { value: 'Festival Fleet Support' } });
    fireEvent.change(pinNumberInput, { target: { value: '2100.PMFT.2026-001' } });
    expect(projectNameInput.getAttribute('aria-invalid')).toBe('false');
    expect(pinNumberInput.getAttribute('aria-invalid')).toBe('false');

    fireEvent.click(modal.getByRole('button', { name: /next: add budget items/i }));

    expect(modal.getByText('No budget items added yet')).toBeTruthy();
    expect(modal.getByRole('button', { name: /^create pin$/i })).toBeTruthy();
  });

  it('uses LOV dropdowns, supports LINE_ITEMS pick-or-create, auto-syncs GL Category and GL Number, and creates a PIN', async () => {
    mockLovAndPinFetch((url, init) => {
      if (url === '/api/lov/lists/LINE_ITEMS/items' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return {
          ok: true,
          json: async () => ({
            id: 'li-created-1',
            ...body,
            parentId: null,
            sortOrder: 1,
          }),
        };
      }
      if (url === '/api/pins' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return {
          ok: true,
          json: async () => ({
            id: 'pin-new-1',
            pinNumber: body.pinNumber,
            projectName: body.projectName,
            totalBudget: 25000,
            status: body.status,
            itemCount: body.items.length,
            tsrfItemCount: 1,
            items: body.items.map((item: Record<string, unknown>, index: number) => ({
              ...item,
              id: `item-${index + 1}`,
              pinId: 'pin-new-1',
              totalCost: Number(item.quantity) * Number(item.noOfDays) * Number(item.unitCost),
              sortOrder: index,
            })),
          }),
        };
      }
      return undefined;
    });

    render(
      <LovProvider>
        <PinManagementPanel sidebarCollapsed={false} onToggleSidebar={vi.fn()} />
      </LovProvider>,
    );
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        '/api/lov/lists/LINE_ITEMS/items',
        expect.any(Object),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /create pin/i }));
    const modal = within(screen.getByRole('dialog'));

    fireEvent.change(modal.getByLabelText(/project name/i), {
      target: { value: 'Regional Logistics Rollout' },
    });
    fireEvent.change(modal.getByLabelText(/pin number/i), {
      target: { value: '2100.PMFT.2026-002' },
    });
    fireEvent.click(modal.getByRole('button', { name: /next: add budget items/i }));

    // Open focused composer
    fireEvent.click(modal.getByRole('button', { name: /add budget item/i }));
    expect(modal.queryByRole('button', { name: /^create pin/i })).toBeNull();

    // Verify dropdowns vs text input
    const budgetTypeSelect = modal.getByLabelText(/budget type/i) as HTMLSelectElement;
    const budgetIdInput = modal.getByLabelText(/budget id/i) as HTMLInputElement;
    const formsSelect = modal.getByLabelText(/forms/i) as HTMLSelectElement;
    const uomSelect = modal.getByLabelText(/uom/i) as HTMLSelectElement;
    const glCategorySelect = modal.getByLabelText(/gl category/i) as HTMLSelectElement;
    const glNumberSelect = modal.getByLabelText(/gl number/i) as HTMLSelectElement;

    expect(budgetTypeSelect.tagName).toBe('SELECT');
    expect(budgetIdInput.tagName).toBe('INPUT');
    expect(formsSelect.tagName).toBe('SELECT');
    expect(uomSelect.tagName).toBe('SELECT');
    expect(glCategorySelect.tagName).toBe('SELECT');
    expect(glNumberSelect.tagName).toBe('SELECT');

    // Custom LOV item ('liters') from mocked UOM LOV is present
    expect(within(uomSelect).getByRole('option', { name: 'liters' })).toBeTruthy();

    // Inline validation inside composer
    fireEvent.click(modal.getByRole('button', { name: /^save item$/i }));
    const descriptionInput = modal.getByLabelText(/items \/ description/i);
    expect(descriptionInput.getAttribute('aria-invalid')).toBe('true');
    expect(modal.getByText('Items / Description is required.')).toBeTruthy();

    // Typing clears the error
    fireEvent.change(descriptionInput, { target: { value: 'Vehicle - Commuter Van' } });
    expect(descriptionInput.getAttribute('aria-invalid')).toBe('false');

    // Selecting a LINE_ITEMS catalog entry auto-fills all item fields
    const catalogSelect = modal.getByLabelText(/line item catalog/i) as HTMLSelectElement;
    fireEvent.change(catalogSelect, { target: { value: 'VEHICLE_COMMUTER_VAN' } });
    expect((modal.getByLabelText(/items \/ description/i) as HTMLInputElement).value).toBe(
      'Vehicle - Commuter Van',
    );
    expect((modal.getByLabelText(/unit cost/i) as HTMLInputElement).value).toBe('3500');
    expect(glCategorySelect.value).toBe('Rentals');
    expect(glNumberSelect.value).toBe('504010');
    expect(formsSelect.value).toBe('TSRF');

    // Switching back to Create new line item lets user enter a brand-new item and save to catalog
    fireEvent.change(catalogSelect, { target: { value: '' } });
    fireEvent.change(modal.getByLabelText(/items \/ description/i), {
      target: { value: 'Custom Shuttle Van' },
    });

    // Selecting GL Category auto-fills GL Number
    fireEvent.change(glCategorySelect, { target: { value: 'Rentals' } });
    expect(glNumberSelect.value).toBe('504010');

    // Selecting GL Number auto-fills GL Category
    fireEvent.change(glNumberSelect, { target: { value: '507010' } });
    expect(glCategorySelect.value).toBe('Meals');

    // Save & Add Another on custom item persists to LINE_ITEMS catalog
    fireEvent.change(glCategorySelect, { target: { value: 'Rentals' } });
    fireEvent.change(formsSelect, { target: { value: 'TSRF' } });
    fireEvent.change(uomSelect, { target: { value: 'liters' } });
    fireEvent.change(modal.getByLabelText(/quantity/i), { target: { value: '2' } });
    fireEvent.change(modal.getByLabelText(/no\. of days/i), { target: { value: '5' } });
    fireEvent.change(modal.getByLabelText(/unit cost/i), { target: { value: '2000' } });

    // Save & Add Another
    fireEvent.click(modal.getByRole('button', { name: /save & add another/i }));
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        '/api/lov/lists/LINE_ITEMS/items',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    expect(modal.getByText('Added BUDGET01 — Custom Shuttle Van')).toBeTruthy();
    expect((modal.getByLabelText(/budget id/i) as HTMLInputElement).value).toBe('BUDGET02');

    // Add second item with Budget Addition -> auto-suggests VAR01
    fireEvent.change(modal.getByLabelText(/budget type/i), {
      target: { value: 'Budget Addition' },
    });
    expect((modal.getByLabelText(/budget id/i) as HTMLInputElement).value).toBe('VAR01');
    fireEvent.change(modal.getByLabelText(/items \/ description/i), {
      target: { value: 'Fuel Allowance' },
    });
    fireEvent.change(modal.getByLabelText(/unit cost/i), { target: { value: '5000' } });
    fireEvent.click(modal.getByRole('button', { name: /^save item$/i }));

    // List mode shows both items and total
    expect(modal.getByText('Added Budget Items (2)')).toBeTruthy();
    expect(modal.getByText('₱25,000.00')).toBeTruthy();

    // Edit first item
    fireEvent.click(modal.getAllByRole('button', { name: /^edit$/i })[0]);
    fireEvent.change(modal.getByLabelText(/items \/ description/i), {
      target: { value: 'Vehicle - Commuter Van (Updated)' },
    });
    fireEvent.click(modal.getByRole('button', { name: /update item/i }));
    expect(modal.getByText('Vehicle - Commuter Van (Updated)')).toBeTruthy();

    // Submit Create PIN
    fireEvent.click(modal.getByRole('button', { name: /create pin \(2 items\)/i }));

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        '/api/pins',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    expect(mockToastSuccess).toHaveBeenCalledWith('PIN "2100.PMFT.2026-002" created.');
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it('badges already-added catalog items, blocks same Budget Type + FORMS duplicates, and allows Budget Addition variations', async () => {
    render(
      <LovProvider>
        <PinManagementPanel sidebarCollapsed={false} onToggleSidebar={vi.fn()} />
      </LovProvider>,
    );
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith(
        '/api/lov/lists/LINE_ITEMS/items',
        expect.any(Object),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /create pin/i }));
    const modal = within(screen.getByRole('dialog'));

    fireEvent.change(modal.getByLabelText(/project name/i), {
      target: { value: 'Duplicate Guard Test' },
    });
    fireEvent.change(modal.getByLabelText(/pin number/i), {
      target: { value: '2100.PMFT.2026-099' },
    });
    fireEvent.click(modal.getByRole('button', { name: /next: add budget items/i }));

    // 1. Add Vehicle - Commuter Van from catalog as BUDGET01 (Initial Budget · TSRF)
    fireEvent.click(modal.getByRole('button', { name: /add budget item/i }));
    const catalogSelect = modal.getByLabelText(/line item catalog/i) as HTMLSelectElement;
    fireEvent.change(catalogSelect, { target: { value: 'VEHICLE_COMMUTER_VAN' } });
    fireEvent.click(modal.getByRole('button', { name: /save & add another/i }));
    expect(modal.getByText('Added BUDGET01 — Vehicle - Commuter Van')).toBeTruthy();

    // 2. Catalog dropdown now badges Vehicle - Commuter Van as already added (BUDGET01)
    const updatedCatalogSelect = modal.getByLabelText(/line item catalog/i) as HTMLSelectElement;
    expect(
      within(updatedCatalogSelect).getByRole('option', {
        name: /Vehicle - Commuter Van.*✓ Added \(BUDGET01\)/,
      }),
    ).toBeTruthy();

    // 3. Picking it again under Initial Budget + TSRF and clicking Save Item blocks with inline error
    fireEvent.change(updatedCatalogSelect, { target: { value: 'VEHICLE_COMMUTER_VAN' } });
    fireEvent.click(modal.getByRole('button', { name: /^save item$/i }));

    const descriptionInput = modal.getByLabelText(/items \/ description/i);
    expect(descriptionInput.getAttribute('aria-invalid')).toBe('true');
    expect(
      modal.getByText(
        /"Vehicle - Commuter Van" is already added under Initial Budget \(TSRF\) as BUDGET01\./,
      ),
    ).toBeTruthy();

    // 4. Switching Budget Type to Budget Addition clears the error, updates ID to VAR01, and saves cleanly
    fireEvent.change(modal.getByLabelText(/budget type/i), {
      target: { value: 'Budget Addition' },
    });
    expect(descriptionInput.getAttribute('aria-invalid')).toBe('false');
    expect((modal.getByLabelText(/budget id/i) as HTMLInputElement).value).toBe('VAR01');

    fireEvent.click(modal.getByRole('button', { name: /^save item$/i }));
    expect(modal.getByText('Added Budget Items (2)')).toBeTruthy();
    expect(modal.getByText('VAR01')).toBeTruthy();
  });
});
