// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  navigate: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
}));

vi.mock('@/lib/api', () => ({ apiFetch: mocks.apiFetch }));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({
    success: mocks.toastSuccess,
    error: mocks.toastError,
    warning: mocks.toastWarning,
  }),
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mocks.navigate,
}));

import { buildNewFormTemplate } from '../src/features/form-builder/newFormTemplates';
import { useFormsDirectory } from '../src/features/form-builder/useFormsDirectory';
import {
  validateFormDefinition,
  validateFormWorkflow,
} from '../src/features/form-builder/validation';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('buildNewFormTemplate', () => {
  it.each(['blank', 'inspection', 'tsrf'] as const)(
    'gives a %s form the chosen identity and a valid schema and workflow',
    (template) => {
      const { schema, workflow } = buildNewFormTemplate(
        template,
        { key: 'site_check', title: 'Site Check', versionName: '  ' },
        1_700_000_000_000,
      );
      expect(schema).toMatchObject({
        key: 'site_check',
        name: 'Site Check',
        version: 1,
        versionName: 'v1 Initial Release',
        status: 'draft',
      });
      const fields = schema.sections.flatMap((section) => section.fields);
      expect(new Set(fields.map((f) => f.id)).size).toBe(fields.length);
      if (template !== 'tsrf') {
        expect(validateFormDefinition(schema, new Set())).toEqual([]);
        expect(
          validateFormWorkflow(
            workflow,
            fields,
            schema.sections.map((s) => s.id),
          ),
        ).toEqual([]);
      }
    },
  );

  it('does not share the TSRF seed objects between forms', () => {
    const a = buildNewFormTemplate('tsrf', { key: 'a', title: 'A' });
    const b = buildNewFormTemplate('tsrf', { key: 'b', title: 'B' });
    expect(a.schema.sections).not.toBe(b.schema.sections);
    expect(a.workflow).not.toBe(b.workflow);
  });
});

function renderDirectory(hasUnsavedWork = () => false) {
  return renderHook(() => useFormsDirectory({ activeFormKey: 'tsrf', hasUnsavedWork }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter>{children}</MemoryRouter>
    ),
  });
}

const inspection = {
  id: 'f2',
  key: 'inspection',
  name: 'Vehicle Inspection',
  versionCount: 3,
  publishedVersion: null,
  publishedVersionName: null,
  hasDraft: true,
  latestVersion: 3,
};

describe('useFormsDirectory', () => {
  beforeEach(() => {
    mocks.apiFetch.mockImplementation(async () => json([inspection]));
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('lists the core TSRF form first and filters drafts', async () => {
    const { result } = renderDirectory();
    await waitFor(() => expect(result.current.availableForms).toHaveLength(1));
    expect(result.current.allFormsList.map((f) => f.key)).toEqual(['tsrf', 'inspection']);
    expect(result.current.formsDirectoryCounts).toEqual({ total: 2, published: 1, draft: 1 });

    act(() => result.current.setFormsDirectoryFilter('draft'));
    expect(result.current.filteredFormsDirectory.map((f) => f.key)).toEqual(['inspection']);
  });

  it('refuses to switch forms while the open form has unsaved changes', async () => {
    const { result } = renderDirectory(() => true);
    act(() => result.current.switchForm('inspection'));
    expect(mocks.toastWarning).toHaveBeenCalledWith('Save current changes before switching forms.');
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('creates a form from the dialog and opens it', async () => {
    const { result } = renderDirectory();
    await waitFor(() => expect(result.current.availableForms).toHaveLength(1));
    act(() => result.current.openNewFormModal());
    act(() =>
      result.current.handleTitleChange({
        target: { value: 'Site Check!' },
      } as React.ChangeEvent<HTMLInputElement>),
    );
    expect(result.current.newFormKey).toBe('site_check');

    mocks.apiFetch.mockImplementationOnce(async () => json({ id: 'new' }, 201));
    await act(() => result.current.handleCreateNewForm());

    const [path, init] = mocks.apiFetch.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(path).toBe('/api/forms');
    expect(JSON.parse(init.body)).toMatchObject({
      key: 'site_check',
      name: 'Site Check!',
      versionName: 'v1 Initial Release',
    });
    expect(result.current.newFormModalOpen).toBe(false);
    expect(mocks.navigate).toHaveBeenCalledWith('/form-builder/forms/site_check');
  });

  it('keeps the TSRF core form from being deleted', async () => {
    const { result } = renderDirectory();
    act(() => result.current.setFormToDelete({ ...inspection, id: 't', key: 'tsrf' }));
    await act(() => result.current.deleteForm());
    expect(mocks.toastWarning).toHaveBeenCalledWith(
      'The TSRF template is a core system form and cannot be deleted.',
    );
    expect(mocks.apiFetch.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false);
  });
});
