// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowStageMatrix } from '../src/features/form-builder/components/WorkflowStageMatrix';
import { LovProvider } from '../src/features/lov';
import type { FormField, FormWorkflow } from '../src/features/form-builder/types';

const apiFetchMock = vi.fn();

vi.mock('@/lib/api', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'admin-1', name: 'Admin', role: 'admin' } }),
}));

const BASE_FIELDS: FormField[] = [
  { id: 'f-purpose', key: 'purpose', type: 'text', label: 'Purpose', section: 's1' },
];

const INITIAL_WORKFLOW: FormWorkflow = {
  initialStage: 'draft',
  stages: [
    { id: 'draft', label: 'Draft', statusCategory: 'draft' },
    { id: 'rejected', label: 'Rejected', statusCategory: 'rejected' },
  ],
  transitions: [
    {
      from: 'draft',
      to: 'rejected',
      roles: ['department_requester'],
      reasonRequired: true,
    },
  ],
  cutoff: { time: '12:00', timezone: 'Asia/Manila', latePolicy: 'flag' },
};

function StatefulWorkflowWrapper({ onChange }: { onChange?: (wf: FormWorkflow) => void }) {
  const [workflow, setWorkflow] = useState<FormWorkflow>(INITIAL_WORKFLOW);

  const updateWorkflow = (next: Partial<FormWorkflow>) => {
    setWorkflow((prev) => {
      const updated = { ...prev, ...next };
      onChange?.(updated);
      return updated;
    });
  };

  const updateStage = (index: number, next: Partial<FormWorkflow['stages'][number]>) => {
    setWorkflow((prev) => {
      const updated = {
        ...prev,
        stages: prev.stages.map((item, i) => (i === index ? { ...item, ...next } : item)),
      };
      onChange?.(updated);
      return updated;
    });
  };

  const updateTransition = (index: number, next: Partial<FormWorkflow['transitions'][number]>) => {
    setWorkflow((prev) => {
      const updated = {
        ...prev,
        transitions: prev.transitions.map((item, i) => (i === index ? { ...item, ...next } : item)),
      };
      onChange?.(updated);
      return updated;
    });
  };

  return (
    <WorkflowStageMatrix
      workflow={workflow}
      fields={BASE_FIELDS}
      updateWorkflow={updateWorkflow}
      updateStage={updateStage}
      updateTransition={updateTransition}
    />
  );
}

beforeEach(() => {
  apiFetchMock.mockImplementation(async (url: string) => {
    if (url === '/api/users') {
      return {
        ok: true,
        json: async () => [
          {
            id: 'user-ce-1',
            name: 'Chief Exec',
            email: 'ce@example.com',
            role: 'executive_approver',
            status: 'active',
          },
        ],
      };
    }
    return { ok: true, json: async () => [] };
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('WorkflowStageMatrix Add Stage & Add Transition modals', () => {
  it('opens Add Workflow Stage modal, validates required fields inline, and appends configured stage on submit', async () => {
    const onChange = vi.fn();
    render(<StatefulWorkflowWrapper onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add Stage' }));
    expect(onChange).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    const modal = within(dialog);
    expect(modal.getByText('Add Workflow Stage')).toBeTruthy();

    fireEvent.click(modal.getByRole('button', { name: 'Add Stage' }));
    expect(modal.getByText('Stage name is required.')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(modal.getByLabelText('Stage name'), {
      target: { value: 'Finance Review' },
    });
    expect(modal.getByText('finance_review')).toBeTruthy();

    fireEvent.change(modal.getByLabelText('Status shown to users'), {
      target: { value: 'in_progress' },
    });
    fireEvent.change(modal.getByLabelText('Who handles this stage?'), {
      target: { value: 'specific_user' },
    });

    fireEvent.click(modal.getByRole('button', { name: 'Add Stage' }));
    expect(modal.getByText('Select the person who handles this stage.')).toBeTruthy();

    const assigneeSelect = await modal.findByLabelText('Designated stage user');
    fireEvent.change(assigneeSelect, { target: { value: 'user-ce-1' } });
    fireEvent.click(modal.getByRole('button', { name: 'Add Stage' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    const updatedWorkflow = onChange.mock.calls[0][0] as FormWorkflow;
    expect(updatedWorkflow.stages).toHaveLength(3);
    expect(updatedWorkflow.stages[2]).toMatchObject({
      id: 'finance_review',
      label: 'Finance Review',
      statusCategory: 'in_progress',
      approverScope: 'specific_user',
      assignedUserId: 'user-ce-1',
    });
  });

  it('opens Add Workflow Transition modal, validates stages/roles inline, and appends configured transition on submit', () => {
    const onChange = vi.fn();
    render(<StatefulWorkflowWrapper onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add Transition' }));
    expect(onChange).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    const modal = within(dialog);
    expect(modal.getByText('Add Workflow Transition')).toBeTruthy();

    const reasonCheckbox = modal.getByLabelText(
      'Ask for a reason / justification',
    ) as HTMLInputElement;
    expect(reasonCheckbox.checked).toBe(true);

    fireEvent.change(modal.getByLabelText('To'), { target: { value: 'draft' } });
    fireEvent.click(modal.getByRole('button', { name: 'Add Transition' }));
    expect(modal.getByText('From and To must be different stages.')).toBeTruthy();
    expect(
      modal.getByText('Pick at least one role. Otherwise nobody can perform this step.'),
    ).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(modal.getByLabelText('To'), { target: { value: 'rejected' } });
    fireEvent.click(modal.getByLabelText('Who can do this?'));
    fireEvent.click(modal.getByRole('option', { name: /Department Requester/i }));

    fireEvent.click(modal.getByLabelText('Send email notification'));
    fireEvent.change(modal.getByLabelText('New transition email subject template'), {
      target: { value: '[TSRF] Rejected' },
    });

    fireEvent.click(modal.getByRole('button', { name: 'Add Transition' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    const updatedWorkflow = onChange.mock.calls[0][0] as FormWorkflow;
    expect(updatedWorkflow.transitions).toHaveLength(2);
    expect(updatedWorkflow.transitions[1]).toMatchObject({
      from: 'draft',
      to: 'rejected',
      roles: ['department_requester'],
      notifyByEmail: true,
      notifyTargets: ['requestor', 'target_stage_roles'],
      emailSubjectTemplate: '[TSRF] Rejected',
      reasonRequired: true,
    });
  });

  it('populates stage statuses from the selected LOV reference list (including custom lists)', async () => {
    const customLists = [
      {
        id: 'lov-ws',
        code: 'WORKFLOW_STATUSES',
        name: 'Workflow Statuses',
        description: 'Built-in workflow statuses',
        isSystem: true,
        supportsHierarchy: false,
        status: 'active',
      },
      {
        id: 'lov-custom',
        code: 'CUSTOM_STATUSES',
        name: 'Custom Trip Statuses',
        description: 'Custom statuses for trip requests',
        isSystem: false,
        supportsHierarchy: false,
        status: 'active',
      },
    ];
    const itemsByList: Record<string, Array<Record<string, unknown>>> = {
      WORKFLOW_STATUSES: [
        {
          id: 'ws-1',
          code: 'draft',
          label: 'Draft',
          sortOrder: 0,
          status: 'active',
          attrs: { color: 'slate' },
        },
        {
          id: 'ws-2',
          code: 'rejected',
          label: 'Rejected',
          sortOrder: 1,
          status: 'active',
          attrs: { color: 'red' },
        },
      ],
      CUSTOM_STATUSES: [
        {
          id: 'cs-1',
          code: 'queued',
          label: 'Queued for Dispatch',
          sortOrder: 0,
          status: 'active',
          attrs: { color: 'indigo' },
        },
        {
          id: 'cs-2',
          code: 'en_route',
          label: 'En Route',
          sortOrder: 1,
          status: 'active',
          attrs: { color: 'blue' },
        },
      ],
    };

    apiFetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/users') {
        return { ok: true, json: async () => [] };
      }
      // Older backend without the snapshot endpoint: exercises the per-list fallback.
      if (url === '/api/lov/snapshot') return { ok: false, status: 404, json: async () => ({}) };
      if (url === '/api/lov/lists') {
        return { ok: true, json: async () => customLists };
      }
      const listMatch = url.match(/^\/api\/lov\/lists\/([^/]+)$/);
      if (listMatch) {
        const list = customLists.find((item) => item.code === listMatch[1]);
        return { ok: true, json: async () => ({ ...list, attributes: [] }) };
      }
      const itemsMatch = url.match(/^\/api\/lov\/lists\/([^/]+)\/items$/);
      if (itemsMatch) {
        return { ok: true, json: async () => itemsByList[itemsMatch[1]] ?? [] };
      }
      return { ok: true, json: async () => [] };
    });

    const onChange = vi.fn();
    render(
      <LovProvider>
        <StatefulWorkflowWrapper onChange={onChange} />
      </LovProvider>,
    );

    const statusListSelect = (await screen.findByLabelText(
      'Status reference list',
    )) as HTMLSelectElement;
    expect(statusListSelect.value).toBe('WORKFLOW_STATUSES');
    expect(
      within(statusListSelect).getByRole('option', {
        name: 'Custom Trip Statuses (CUSTOM_STATUSES)',
      }),
    ).toBeTruthy();

    fireEvent.change(statusListSelect, { target: { value: 'CUSTOM_STATUSES' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ statusListCode: 'CUSTOM_STATUSES' }),
    );

    const draftStageStatusSelect = screen.getByLabelText('Status shown to users', {
      selector: '#stage-category-draft',
    }) as HTMLSelectElement;
    expect(
      within(draftStageStatusSelect).getByRole('option', { name: 'Queued for Dispatch' }),
    ).toBeTruthy();
    expect(within(draftStageStatusSelect).getByRole('option', { name: 'En Route' })).toBeTruthy();

    fireEvent.change(draftStageStatusSelect, { target: { value: 'en_route' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        stages: expect.arrayContaining([
          expect.objectContaining({ id: 'draft', statusCategory: 'en_route' }),
        ]),
      }),
    );

    // Also verify Add Stage modal uses the custom reference list statuses
    fireEvent.click(screen.getByRole('button', { name: 'Add Stage' }));
    const modal = within(screen.getByRole('dialog'));
    const modalStatusSelect = modal.getByLabelText('Status shown to users') as HTMLSelectElement;
    expect(
      within(modalStatusSelect).getByRole('option', { name: 'Queued for Dispatch' }),
    ).toBeTruthy();
    expect(within(modalStatusSelect).getByRole('option', { name: 'En Route' })).toBeTruthy();
  });
});
