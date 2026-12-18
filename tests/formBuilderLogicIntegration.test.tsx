// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TSRF_WORKFLOW } from '../src/features/form-builder/seed';
import type { FormDefinition } from '../src/features/form-builder/types';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  notify: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ apiFetch: mocks.apiFetch }));
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'editor' } }),
}));
vi.mock('@/features/lov', () => ({
  useLov: () => ({ lists: [], getActiveItems: () => [] }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: mocks.notify, warning: mocks.notify, error: mocks.notify }),
}));

import { FormBuilderPage } from '../src/features/form-builder/FormBuilderPage';
import {
  collectEditableFormChanges,
  FormRenderer,
} from '../src/features/form-builder/FormRenderer';
import { FormPrintView } from '../src/features/form-builder/FormPrintView';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('form builder data and logic', () => {
  it('shows live stage and parent diagnostics without exposing answer values', () => {
    const definition: FormDefinition = {
      key: 'debug',
      name: 'Debug',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'details',
          title: 'Details',
          fields: [
            {
              id: 'purpose',
              key: 'purpose',
              type: 'text',
              label: 'Purpose',
              section: 'details',
              required: true,
              rules: [{ when: { field: 'entity', operator: 'exists' }, enabled: true }],
            },
          ],
        },
      ],
    };
    const { rerender } = render(
      <FormRenderer
        definition={definition}
        validationOnly
        fieldAccess={{ purpose: 'edit', '@section:details': 'hidden' }}
        initialValues={{ purpose: 'private answer', entity: 'GVE' }}
      />,
    );
    expect(screen.queryByLabelText(/Purpose/)).toBeNull();
    const trace = screen.getByLabelText('Evaluation trace');
    expect(within(trace).getByText('purpose: Hidden')).toBeTruthy();
    expect(trace.textContent).not.toContain('private answer');
    rerender(
      <FormRenderer definition={definition} validationOnly fieldAccess={{ purpose: 'read' }} />,
    );
    expect(within(trace).getByText('purpose: Read-Only')).toBeTruthy();
    expect((screen.getByLabelText('Purpose') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Test validation' }));
    expect(screen.getByText('Validation passed')).toBeTruthy();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });
  const companyForm: FormDefinition = {
    key: 'company',
    name: 'Company',
    version: 1,
    status: 'draft',
    sections: [
      {
        id: 'company',
        title: 'Choose Company',
        fields: [
          {
            id: 'entity',
            key: 'entity',
            type: 'select',
            label: 'Entity',
            section: 'company',
            options: [
              { value: 'GVE', label: 'Green Ventures' },
              { value: 'OTHER', label: 'Other' },
            ],
          },
        ],
      },
      {
        id: 'details',
        title: 'Project Details',
        visibility: {
          mode: 'show_when',
          match: 'all',
          conditions: [{ field: 'entity', operator: 'eq', value: 'GVE' }],
        },
        fields: [
          {
            id: 'purpose',
            key: 'purpose',
            type: 'text',
            label: 'Purpose',
            section: 'details',
            required: true,
          },
        ],
      },
      {
        id: 'notice-section',
        title: 'Company notice',
        fields: [
          {
            id: 'notice',
            key: 'notice',
            type: 'notice',
            label: 'Notice',
            section: 'notice-section',
            content: 'Company-specific guidance',
            visibility: {
              mode: 'show_when',
              match: 'all',
              conditions: [{ field: 'entity', operator: 'eq', value: 'GVE' }],
            },
          },
        ],
      },
    ],
  };

  it('tests validation without submitting and clears stale results as company visibility changes', () => {
    render(<FormRenderer definition={companyForm} validationOnly />);
    const test = screen.getByRole('button', { name: 'Test validation' });
    expect(screen.queryByText('Project Details')).toBeNull();
    expect(screen.queryByText('Company-specific guidance')).toBeNull();
    fireEvent.click(test);
    expect(screen.getByText('Validation passed')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'GVE' } });
    expect(screen.queryByText('Validation passed')).toBeNull();
    expect(screen.getByText('Project Details')).toBeTruthy();
    expect(screen.getByText('Company-specific guidance')).toBeTruthy();
    fireEvent.click(test);
    // Shown under the field and in the footer summary.
    expect(screen.getAllByText('Purpose is required.')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText(/Purpose/), { target: { value: 'Test visit' } });
    fireEvent.click(test);
    expect(screen.getByText('Validation passed')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'OTHER' } });
    expect(screen.queryByText('Project Details')).toBeNull();
    expect(screen.queryByText('Company-specific guidance')).toBeNull();
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: '' } });
    expect(screen.queryByText('Project Details')).toBeNull();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('validates a dynamically loaded entity selection without refetching on each edit', async () => {
    mocks.apiFetch.mockResolvedValue({
      ok: true,
      json: async () => [{ id: 'vehicle-1', plateNumber: 'TEST', model: 'Van', status: 'active' }],
    });
    const definition: FormDefinition = {
      key: 'lookup',
      name: 'Lookup',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'input',
          title: 'Input',
          fields: [
            {
              id: 'vehicle',
              key: 'vehicle',
              type: 'entity_lookup',
              label: 'Vehicle',
              section: 'input',
              dataSource: {
                kind: 'entity',
                entity: 'vehicles',
                valueField: 'id',
                labelField: 'plateNumber',
              },
            },
          ],
        },
      ],
    };
    render(<FormRenderer definition={definition} validationOnly />);
    await screen.findByRole('option', { name: /TEST/ });
    fireEvent.change(screen.getByLabelText('Vehicle'), { target: { value: 'vehicle-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test validation' }));
    expect(screen.getByText('Validation passed')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Vehicle'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Vehicle'), { target: { value: 'vehicle-1' } });
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(mocks.apiFetch).toHaveBeenCalledWith('/api/vehicles');
  });

  it('omits hidden field edits in patches, including row-local conditions', () => {
    const fields: FormDefinition['sections'][number]['fields'] = [
      { id: 'flag', key: 'flag', type: 'checkbox', label: 'Flag', section: 'input' },
      {
        id: 'note',
        key: 'note',
        type: 'text',
        label: 'Note',
        section: 'input',
        visibility: {
          mode: 'show_when',
          match: 'all',
          conditions: [{ field: 'flag', operator: 'eq', value: true }],
        },
      },
      {
        id: 'rows',
        key: 'rows',
        type: 'repeater',
        label: 'Rows',
        section: 'input',
        rowFields: [
          { id: 'local', key: 'local', type: 'checkbox', label: 'Local', section: 'input' },
          {
            id: 'answer',
            key: 'answer',
            type: 'text',
            label: 'Answer',
            section: 'input',
            visibility: {
              mode: 'show_when',
              match: 'all',
              conditions: [{ field: 'local', operator: 'eq', value: true }],
            },
          },
        ],
      },
    ];
    const before = { flag: true, note: 'saved', rows: [{ local: true, answer: 'saved' }] };
    const after = { flag: false, note: 'unsent', rows: [{ local: false, answer: 'unsent' }] };
    expect(
      collectEditableFormChanges(fields, before, after, {
        flag: 'edit',
        note: 'edit',
        rows: 'edit',
        'rows.local': 'edit',
        'rows.answer': 'edit',
      }),
    ).toEqual({ flag: false, rows: [{ local: false }] });
  });

  it('omits hidden sections and field answers when printing', () => {
    const { rerender } = render(
      <FormPrintView
        definition={companyForm}
        values={{ entity: 'OTHER', purpose: 'Secret purpose' }}
        submissionNumber="TEST"
        labelSnapshots={{}}
      />,
    );
    expect(screen.queryByText('Project Details')).toBeNull();
    expect(screen.queryByText('Secret purpose')).toBeNull();
    const definition = structuredClone(companyForm);
    definition.sections[1].fields[0].visibility = {
      mode: 'hide_when',
      match: 'all',
      conditions: [{ field: 'entity', operator: 'eq', value: 'GVE' }],
    };
    definition.sections[1].fields[0].rules = [];
    definition.sections[1].fields.push({
      id: 'rows',
      key: 'rows',
      type: 'repeater',
      label: 'Rows',
      section: 'details',
      rowFields: [
        { id: 'flag', key: 'flag', type: 'checkbox', label: 'Flag', section: 'details' },
        {
          id: 'answer',
          key: 'answer',
          type: 'text',
          label: 'Answer',
          section: 'details',
          visibility: {
            mode: 'show_when',
            match: 'all',
            conditions: [{ field: 'flag', operator: 'eq', value: true }],
          },
        },
      ],
    });
    rerender(
      <FormPrintView
        definition={definition}
        values={{
          entity: 'GVE',
          purpose: 'Secret purpose',
          rows: [
            { flag: false, answer: 'Hidden row' },
            { flag: true, answer: 'Visible row' },
          ],
        }}
        submissionNumber="TEST"
        labelSnapshots={{}}
      />,
    );
    expect(screen.getByText('Project Details')).toBeTruthy();
    expect(screen.queryByText('Secret purpose')).toBeNull();
    expect(screen.queryByText('Hidden row')).toBeNull();
    expect(screen.getByText('Visible row')).toBeTruthy();
  });

  it('saves section rules and previews them without bypassing stage permissions', async () => {
    const schema: FormDefinition = {
      key: 'section-test',
      name: 'Section test',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'input',
          title: 'Input',
          fields: [
            { id: 'count', key: 'count', label: 'Source count', type: 'number', section: 'input' },
          ],
        },
        {
          id: 'details',
          title: 'Details',
          fields: [
            { id: 'note', key: 'note', label: 'Details note', type: 'text', section: 'details' },
          ],
        },
      ],
    };
    const workflow = {
      ...TSRF_WORKFLOW,
      initialStage: 'read',
      stages: [
        {
          id: 'read',
          label: 'Read stage',
          statusCategory: 'in_review',
          fieldPermissions: {
            count: { department_requester: 'read' },
            note: { department_requester: 'edit' },
          },
        },
        {
          id: 'edit',
          label: 'Edit stage',
          statusCategory: 'in_review',
          fieldPermissions: {
            count: { department_requester: 'edit' },
            note: { department_requester: 'edit' },
          },
        },
        {
          id: 'hidden',
          label: 'Hidden stage',
          statusCategory: 'in_review',
          fieldPermissions: {
            count: { department_requester: 'hidden' },
            note: { department_requester: 'edit' },
          },
        },
      ],
    };
    mocks.apiFetch.mockImplementation(async (url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => {
        if (init?.method === 'PUT') return { id: 'draft-id', version: 1 };
        if (url === '/api/forms') return [];
        return {
          id: 'definition-id',
          name: schema.name,
          versions: [{ id: 'draft-id', version: 1, status: 'draft', schema, workflow }],
        };
      },
    }));
    render(
      <MemoryRouter initialEntries={['/form-builder/forms/section-test']}>
        <FormBuilderPage />
      </MemoryRouter>,
    );
    await screen.findByText('Section test', { selector: 'h1' });
    const section = document.getElementById('details');
    if (!section) throw new Error('Details section not found');
    const sectionUi = within(section);
    fireEvent.click(sectionUi.getByText('Section visibility rules'));
    fireEvent.change(sectionUi.getByLabelText('Visibility'), { target: { value: 'show_when' } });
    fireEvent.change(sectionUi.getByLabelText('Condition'), { target: { value: 'eq' } });
    fireEvent.change(sectionUi.getByLabelText('Match Value'), { target: { value: '10' } });
    await waitFor(
      () => {
        expect(mocks.apiFetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
      },
      { timeout: 5000 },
    );
    const save = mocks.apiFetch.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(String(save?.[1].body)).schema.sections[1].visibility).toEqual({
      mode: 'show_when',
      match: 'all',
      conditions: [{ field: 'count', operator: 'eq', value: 10 }],
    });

    fireEvent.click(screen.getByRole('button', { name: /^Preview$/ }));
    const count = (await screen.findByLabelText('Source count')) as HTMLInputElement;
    expect(count.disabled).toBe(true);
    expect(screen.getByText(/Source count \(read-only\)/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Workflow stage'), { target: { value: 'edit' } });
    expect((screen.getByLabelText('Source count') as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByText('Details', { selector: 'h3' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Source count'), { target: { value: '10' } });
    expect(screen.getByLabelText('Details note')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Source count'), { target: { value: '5' } });
    expect(screen.queryByLabelText('Details note')).toBeNull();
    fireEvent.change(screen.getByLabelText('Source count'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Workflow stage'), { target: { value: 'hidden' } });
    expect(screen.queryByLabelText('Source count')).toBeNull();
    expect(screen.getByText(/Source count \(hidden\)/)).toBeTruthy();
    expect(screen.queryByLabelText('Details note')).toBeNull();
  }, 20000);

  it('saves dropdown options and comma-separated rule values without losing typing', async () => {
    const schema = {
      key: 'test',
      name: 'Test form',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'general',
          title: 'General',
          fields: [
            {
              id: 'target',
              key: 'target',
              label: 'Target',
              type: 'select',
              section: 'general',
              options: [{ value: 'one', label: 'One' }],
            },
            { id: 'source', key: 'source', label: 'Source', type: 'text', section: 'general' },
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
          name: 'Test form',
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
    const { unmount } = render(
      <MemoryRouter initialEntries={['/form-builder/forms/test']}>
        <FormBuilderPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Data & Logic/ }));

    const options = screen.getByLabelText('Options (one per line)') as HTMLTextAreaElement;
    fireEvent.change(options, { target: { value: 'one:One\n' } });
    expect(options.value).toBe('one:One\n');
    fireEvent.change(options, { target: { value: 'one:One\ntwo:Two' } });

    fireEvent.change(screen.getByLabelText('Visibility', { selector: '#target-visibility-mode' }), {
      target: { value: 'hide_when' },
    });
    fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'in' } });
    const match = screen.getByLabelText('Match Value') as HTMLInputElement;
    fireEvent.change(match, { target: { value: 'a,' } });
    expect(match.value).toBe('a,');
    fireEvent.change(match, { target: { value: 'a, b' } });

    await waitFor(
      () => {
        expect(mocks.apiFetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
      },
      { timeout: 5000 },
    );
    const saves = mocks.apiFetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
    expect(saves).toHaveLength(1);
    const body = JSON.parse(String(saves[0][1].body));
    expect(body.schema.sections[0].fields[0]).toMatchObject({
      options: [
        { value: 'one', label: 'One' },
        { value: 'two', label: 'Two' },
      ],
      visibility: {
        mode: 'hide_when',
        match: 'all',
        conditions: [{ field: 'source', operator: 'in', value: ['a', 'b'] }],
      },
    });
    unmount();
    render(
      <MemoryRouter initialEntries={['/form-builder/forms/test']}>
        <FormBuilderPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Data & Logic/ }));
    expect((screen.getByLabelText('Options (one per line)') as HTMLTextAreaElement).value).toBe(
      'one:One\ntwo:Two',
    );
    expect((screen.getByLabelText('Match Value') as HTMLInputElement).value).toBe('a, b');
  }, 15000);

  it('omits a hidden answer from a new submission while retaining it if shown again', async () => {
    const definition: FormDefinition = {
      key: 'test',
      name: 'Test form',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'general',
          title: 'General',
          fields: [
            { id: 'source', key: 'source', label: 'Source', type: 'text', section: 'general' },
            {
              id: 'target',
              key: 'target',
              label: 'Target',
              type: 'text',
              section: 'general',
              rules: [{ when: { field: 'source', operator: 'exists' }, show: false }],
            },
          ],
        },
      ],
    };
    const onSubmit = vi.fn();
    render(<FormRenderer definition={definition} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Target'), { target: { value: 'answer' } });
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'hide' } });
    expect(screen.queryByLabelText('Target')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ source: 'hide' }));

    fireEvent.change(screen.getByLabelText('Source'), { target: { value: '' } });
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('answer');
  });

  it('applies checkbox section rules and skips required fields in a hidden section', async () => {
    const definition: FormDefinition = {
      key: 'checkbox',
      name: 'Checkbox',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'input',
          title: 'Input',
          fields: [
            { id: 'enabled', key: 'enabled', label: 'Enabled', type: 'checkbox', section: 'input' },
          ],
        },
        {
          id: 'details',
          title: 'Details',
          rules: [{ when: { field: 'enabled', operator: 'eq', value: false }, show: false }],
          fields: [
            {
              id: 'note',
              key: 'note',
              label: 'Note',
              type: 'text',
              section: 'details',
              required: true,
            },
          ],
        },
      ],
    };
    const onSubmit = vi.fn();
    render(<FormRenderer definition={definition} onSubmit={onSubmit} />);
    expect(screen.queryByLabelText(/Note/)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /Enabled/ }));
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'answer' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Enabled/ }));
    expect(screen.queryByLabelText(/Note/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ enabled: false }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Enabled/ }));
    expect((screen.getByLabelText(/Note/) as HTMLInputElement).value).toBe('answer');
  });

  it('uses the parent field for repeater rules when rendering and submitting', async () => {
    const definition: FormDefinition = {
      key: 'nested',
      name: 'Nested',
      version: 1,
      status: 'draft',
      sections: [
        {
          id: 'general',
          title: 'General',
          fields: [
            { id: 'source', key: 'source', label: 'Source', type: 'text', section: 'general' },
            {
              id: 'rows',
              key: 'rows',
              label: 'Rows',
              type: 'repeater',
              section: 'general',
              rowFields: [
                {
                  id: 'target',
                  key: 'target',
                  label: 'Target',
                  type: 'text',
                  section: 'general',
                  rules: [{ when: { field: 'source', operator: 'exists' }, show: false }],
                },
              ],
            },
          ],
        },
      ],
    };
    const onSubmit = vi.fn();
    render(
      <FormRenderer
        definition={definition}
        initialValues={{ rows: [{ target: 'answer' }] }}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByLabelText('Target')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'hide' } });
    expect(screen.queryByLabelText('Target')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ source: 'hide', rows: [{}] }));
  });
});
