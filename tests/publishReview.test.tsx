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
  useAuth: () => ({ currentUser: { id: 'admin-1', role: 'system_admin' } }),
}));
vi.mock('@/features/lov', () => ({
  useLov: () => ({ lists: [], getAttributes: () => [], getActiveItems: () => [] }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: mocks.notify, warning: mocks.notify, error: mocks.notify }),
}));

import { FormBuilderPage } from '../src/features/form-builder/FormBuilderPage';
import { describePublishProblems } from '../src/features/form-builder/publishProblems';
import { historyShortcut } from '../src/features/form-builder/editorHistory';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function schema(purposeLabel: string, options = [{ value: 'a', label: 'A' }]): FormDefinition {
  return {
    key: 'publish-test',
    name: 'Publish Test',
    version: 1,
    status: 'draft',
    sections: [
      {
        id: 'general',
        title: 'General',
        fields: [
          { id: 'purpose', key: 'purpose', type: 'text', label: purposeLabel, section: 'general' },
          {
            id: 'priority',
            key: 'priority',
            type: 'select',
            label: 'Priority',
            section: 'general',
            options,
          },
        ],
      },
    ],
  };
}

function mockFormApi(draft: FormDefinition, live: FormDefinition) {
  mocks.apiFetch.mockImplementation(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () => {
      if (url === '/api/forms') return [];
      if (url.endsWith('/publish')) return { version: 2 };
      return {
        id: 'definition-id',
        name: 'Publish Test',
        versions: [
          { id: 'draft-id', version: 2, status: 'draft', schema: draft, workflow: TSRF_WORKFLOW },
          { id: 'live-id', version: 1, status: 'published', schema: live, workflow: TSRF_WORKFLOW },
        ],
      };
    },
  }));
}

function renderBuilder() {
  render(
    <MemoryRouter initialEntries={['/form-builder/forms/publish-test']}>
      <FormBuilderPage />
    </MemoryRouter>,
  );
}

const publishCalls = () =>
  mocks.apiFetch.mock.calls.filter(([url]) => String(url).endsWith('/publish'));

describe('publish review', () => {
  it('lists what changes against the live version and publishes only after confirmation', async () => {
    mockFormApi(schema('Trip purpose'), schema('Purpose'));
    renderBuilder();

    const publish = await screen.findByRole('button', { name: /^Publish$/ });
    await waitFor(() => expect((publish as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(publish);

    const dialog = await screen.findByRole('dialog', { name: 'Publish these changes?' });
    expect(within(dialog).getByText(/compared with live v1/)).toBeTruthy();
    expect(within(dialog).getByText('purpose')).toBeTruthy();
    expect(within(dialog).getByText('(label)')).toBeTruthy();
    expect(publishCalls()).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(publishCalls()).toHaveLength(1));
    expect(String(publishCalls()[0][0])).toBe('/api/forms/versions/draft-id/publish');
  });

  it('shows every validation problem in a panel instead of publishing', async () => {
    mockFormApi(schema('Purpose', []), schema('Purpose'));
    renderBuilder();

    const publish = await screen.findByRole('button', { name: /^Publish$/ });
    await waitFor(() => expect((publish as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(publish);

    const dialog = await screen.findByRole('dialog', { name: /before publishing/ });
    expect(within(dialog).getByText(/"Priority" needs at least one option/)).toBeTruthy();
    expect(publishCalls()).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: /Show field/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((screen.getByDisplayValue('Priority') as HTMLInputElement).value).toBe('Priority');
  });
});

describe('describePublishProblems', () => {
  const sections = [
    {
      id: 'trip',
      title: 'Trip',
      fields: [
        {
          id: 'stops-id',
          key: 'stops',
          type: 'repeater' as const,
          label: 'Stops',
          section: 'trip',
          rowFields: [
            {
              id: 'loc',
              key: 'location',
              type: 'text' as const,
              label: 'Location',
              section: 'trip',
            },
          ],
        },
        { id: 'a', key: 'notes', type: 'text' as const, label: 'Notes', section: 'trip' },
        { id: 'b', key: 'notes2', type: 'text' as const, label: 'Notes', section: 'trip' },
      ],
    },
  ];

  it('links fields, line items, sections and workflow problems to where they are fixed', () => {
    expect(
      describePublishProblems(
        [
          'Lookup field "Location" needs a Reference Data List (LOV).',
          'Field key "stops" is duplicated.',
          'Section "Trip" rule must reference a field in an earlier section.',
          'Workflow stage "review" needs a label.',
          'Stage "Review" uses unknown role "x".',
          'Field "Notes" is missing a key.',
          'Add at least one section before publishing.',
        ],
        sections,
      ).map((problem) => problem.target),
    ).toEqual([
      { kind: 'field', fieldId: 'stops-id' },
      { kind: 'field', fieldId: 'stops-id' },
      { kind: 'section', sectionId: 'trip' },
      { kind: 'workflow' },
      { kind: 'workflow' },
      // Two fields are labelled "Notes": better no link than the wrong one.
      undefined,
      undefined,
    ]);
  });
});

describe('historyShortcut', () => {
  const key = (overrides: Partial<Parameters<typeof historyShortcut>[0]>) =>
    historyShortcut({
      key: 'z',
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      target: document.body,
      ...overrides,
    });

  it('maps undo and redo chords and leaves text editing alone', () => {
    expect(key({})).toBe('undo');
    expect(key({ ctrlKey: false, metaKey: true })).toBe('undo');
    expect(key({ shiftKey: true })).toBe('redo');
    expect(key({ key: 'y' })).toBe('redo');
    expect(key({ ctrlKey: false })).toBeNull();
    expect(key({ altKey: true })).toBeNull();
    expect(key({ target: document.createElement('input') })).toBeNull();
    expect(key({ target: document.createElement('textarea') })).toBeNull();
  });
});
