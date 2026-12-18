// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormDefinition, FormLayout } from '../src/features/form-builder/types';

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

import { FormRenderer } from '../src/features/form-builder/FormRenderer';
import {
  buildFormSteps,
  errorsByStep,
  resolveLayout,
  validateLayoutConfig,
} from '../src/features/form-builder/layout';
import { evaluateFormState } from '../src/features/form-builder/rules';
import { diffFormDefinitions } from '../src/features/form-builder/versionDiff';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function makeDefinition(layout?: FormLayout): FormDefinition {
  return {
    key: 'layout-test',
    name: 'Layout Test',
    version: 1,
    status: 'draft',
    layout,
    sections: [
      {
        id: 'trip',
        title: 'Trip',
        step: 'Trip Details',
        fields: [
          {
            id: 'purpose',
            key: 'purpose',
            type: 'text',
            label: 'Purpose',
            section: 'trip',
            required: true,
          },
        ],
      },
      {
        id: 'schedule',
        title: 'Schedule',
        step: 'Trip Details',
        fields: [{ id: 'notes', key: 'notes', type: 'text', label: 'Notes', section: 'schedule' }],
      },
      {
        id: 'people',
        title: 'People',
        fields: [
          {
            id: 'passengers',
            key: 'passengers',
            type: 'repeater',
            label: 'Passengers',
            section: 'people',
            maxRows: 2,
            rowFields: [
              {
                id: 'name',
                key: 'name',
                type: 'text',
                label: 'Name',
                section: 'people',
                required: true,
              },
              { id: 'dept', key: 'dept', type: 'text', label: 'Department', section: 'people' },
            ],
          },
        ],
      },
    ],
  };
}

describe('layout helpers', () => {
  it('groups sections by step name and skips hidden sections', () => {
    const definition = makeDefinition({ mode: 'wizard' });
    const evaluation = evaluateFormState(definition, {});
    const steps = buildFormSteps(definition.sections, evaluation);
    expect(steps.map((step) => step.title)).toEqual(['Trip Details', 'People']);
    expect(steps[0].sections.map((section) => section.id)).toEqual(['trip', 'schedule']);

    const hidden = evaluateFormState(definition, {}, { purpose: 'edit', notes: 'edit' });
    expect(buildFormSteps(definition.sections, hidden).map((step) => step.title)).toEqual([
      'Trip Details',
    ]);
  });

  it('maps errors to the step that owns the root field', () => {
    const definition = makeDefinition({ mode: 'wizard' });
    const evaluation = evaluateFormState(definition, { passengers: [{ name: '' }] });
    const steps = buildFormSteps(definition.sections, evaluation);
    const byStep = errorsByStep(steps, evaluation.errors);
    expect(byStep[0].map((error) => error.path)).toEqual(['purpose']);
    expect(byStep[1].map((error) => error.path)).toEqual(['passengers[0].name']);
  });

  it('defaults to a single page and validates layout values', () => {
    expect(resolveLayout({}).mode).toBe('single_page');
    expect(resolveLayout({ layout: { mode: 'wizard' } })).toEqual({
      mode: 'wizard',
      showReviewStep: true,
      showProgress: true,
    });
    const invalid = makeDefinition({ mode: 'carousel' as never });
    invalid.sections[0].step = 'x'.repeat(61);
    invalid.sections[2].fields[0].repeaterDisplay = 'grid' as never;
    expect(validateLayoutConfig(invalid)).toHaveLength(3);
    expect(validateLayoutConfig(makeDefinition({ mode: 'tabs' }))).toEqual([]);
  });

  it('reports layout, step and line-item display changes between versions', () => {
    const before = makeDefinition();
    const after = makeDefinition({ mode: 'wizard' });
    after.sections[2].step = 'Manifest';
    after.sections[2].fields[0].repeaterDisplay = 'cards';
    const changes = diffFormDefinitions(before, after);
    expect(changes.some((change) => change.kind === 'layout')).toBe(true);
    expect(changes.find((change) => change.path === 'People')?.details).toContain('step');
    expect(changes.find((change) => change.path === 'passengers')?.details).toContain(
      'repeaterDisplay',
    );
  });
});

describe('repeater table', () => {
  it('adds and removes line items as table rows and respects max rows', () => {
    render(<FormRenderer definition={makeDefinition()} validationOnly />);
    const table = screen.getByRole('table', { name: 'Passengers' });
    expect(within(table).getByText('No passengers added yet.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Add Passenger/ }));
    fireEvent.click(screen.getByRole('button', { name: /Add Passenger/ }));
    expect(within(table).getAllByLabelText(/^Name/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Add Passenger/ })).toBeNull();
    expect(within(table).getByRole('columnheader', { name: /Department/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Passenger 1' }));
    expect(within(table).getAllByLabelText(/^Name/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Add Passenger/ })).toBeTruthy();
  });

  it('keeps the card view when a repeater is set to cards', () => {
    const definition = makeDefinition();
    definition.sections[2].fields[0].repeaterDisplay = 'cards';
    render(<FormRenderer definition={definition} validationOnly />);
    fireEvent.click(screen.getByRole('button', { name: /Add Passenger/ }));
    expect(screen.queryByRole('table', { name: 'Passengers' })).toBeNull();
    expect(screen.getByText('#1')).toBeTruthy();
  });
});

describe('guided wizard', () => {
  it('blocks Next until the step is valid, then reviews and submits', async () => {
    const onSubmit = vi.fn();
    render(
      <FormRenderer
        definition={makeDefinition({ mode: 'wizard', showReviewStep: true })}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.queryByRole('button', { name: /Submit Request/ })).toBeNull();
    expect(screen.queryByLabelText('Department')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Next: People/ }));
    expect(screen.getByRole('alert').textContent).toContain('needs attention');
    expect(mocks.notify).toHaveBeenCalled();
    expect(screen.getByLabelText(/^Purpose/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^Purpose/), { target: { value: 'Site visit' } });
    fireEvent.click(screen.getByRole('button', { name: /Next: People/ }));
    expect(screen.queryByLabelText(/^Purpose/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Add Passenger/ }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: /Next: Review & Submit/ }));

    const review = screen.getByRole('region', { name: 'Review Trip Details' });
    expect(within(review).getByText('Site visit')).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ purpose: 'Site visit', passengers: [{ name: 'Ana' }] }),
      ),
    );
  });
});

describe('tabs layout', () => {
  it('flags tabs with errors after a blocked submit and jumps to the first one', () => {
    render(<FormRenderer definition={makeDefinition({ mode: 'tabs' })} validationOnly />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['1.Trip Details', '2.People']);

    fireEvent.click(tabs[1]);
    expect(screen.queryByLabelText(/^Purpose/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Test validation' }));
    expect(screen.getAllByRole('tab')[0].getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('tab')[0].textContent).toContain('1');
    expect(screen.getByLabelText(/^Purpose/)).toBeTruthy();
  });
});
