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
  useAuth: () => ({ currentUser: { id: 'requester-1' } }),
}));
vi.mock('@/features/lov', () => ({
  useLov: () => ({ lists: [], getActiveItems: () => [] }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: mocks.notify, warning: mocks.notify, error: mocks.notify }),
}));

import { FormRenderer } from '../src/features/form-builder/FormRenderer';
import { readFormDraft } from '../src/features/form-builder/formDraftStorage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

function makeDefinition(layout?: FormLayout): FormDefinition {
  return {
    key: 'errors-test',
    name: 'Errors Test',
    version: 1,
    status: 'published',
    layout,
    sections: [
      {
        id: 'trip',
        title: 'Trip',
        step: 'Trip',
        fields: [
          {
            id: 'purpose',
            key: 'purpose',
            type: 'text',
            label: 'Purpose',
            section: 'trip',
            required: true,
          },
          {
            id: 'destination',
            key: 'destination',
            type: 'text',
            label: 'Destination',
            section: 'trip',
            required: true,
          },
        ],
      },
      {
        id: 'contact',
        title: 'Contact',
        step: 'Contact',
        fields: [
          {
            id: 'phone',
            key: 'phone',
            type: 'text',
            label: 'Phone',
            section: 'contact',
            required: true,
          },
        ],
      },
    ],
  };
}

describe('requester form errors', () => {
  it('shows every error inline, focuses the first, and clears only the edited field', async () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <FormRenderer definition={makeDefinition()} onSubmit={onSubmit} />,
    );
    expect(container.querySelector('form')?.noValidate).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));

    const purpose = screen.getByLabelText(/^Purpose/);
    const destination = screen.getByLabelText(/^Destination/);
    expect(purpose.getAttribute('aria-invalid')).toBe('true');
    expect(destination.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(purpose.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Purpose is required.',
    );
    expect(screen.getByText('3 fields need attention')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(purpose));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(purpose, { target: { value: 'Site visit' } });
    expect(purpose.getAttribute('aria-invalid')).toBeNull();
    expect(destination.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('2 fields need attention')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Phone is required.' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Phone/)));
  });

  it('reveals only the blocked wizard step and focuses its first problem', async () => {
    render(<FormRenderer definition={makeDefinition({ mode: 'wizard' })} onSubmit={vi.fn()} />);
    expect(screen.getByLabelText(/^Purpose/).getAttribute('aria-invalid')).toBeNull();

    fireEvent.change(screen.getByLabelText(/^Purpose/), { target: { value: 'Site visit' } });
    fireEvent.click(screen.getByRole('button', { name: /Next: Contact/ }));

    const destination = screen.getByLabelText(/^Destination/);
    expect(destination.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(destination));

    fireEvent.change(destination, { target: { value: 'Cebu' } });
    fireEvent.click(screen.getByRole('button', { name: /Next: Contact/ }));
    // The next step's fields were never attempted, so they are not flagged yet.
    expect(screen.getByLabelText(/^Phone/).getAttribute('aria-invalid')).toBeNull();
  });
});

describe('requester draft', () => {
  it('keeps unsent answers in the tab and restores them on return', async () => {
    const definition = makeDefinition();
    const first = render(
      <FormRenderer definition={definition} draftStorageKey="tsrf:u1" onSubmit={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText(/^Purpose/), { target: { value: 'Site visit' } });
    await waitFor(() => expect(readFormDraft('tsrf:u1')?.values.purpose).toBe('Site visit'));
    first.unmount();

    render(<FormRenderer definition={definition} draftStorageKey="tsrf:u1" onSubmit={vi.fn()} />);
    expect((screen.getByLabelText(/^Purpose/) as HTMLInputElement).value).toBe('Site visit');
    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain('We restored the answers');

    fireEvent.click(within(notice).getByRole('button', { name: 'Start over' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear answers' }));
    await waitFor(() =>
      expect((screen.getByLabelText(/^Purpose/) as HTMLInputElement).value).toBe(''),
    );
    expect(readFormDraft('tsrf:u1')).toBeNull();
  });

  it('removes the draft after a successful submit and keeps it after a failed one', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error('Server unavailable'))
      .mockResolvedValueOnce(undefined);
    render(
      <FormRenderer definition={makeDefinition()} draftStorageKey="tsrf:u1" onSubmit={onSubmit} />,
    );
    fireEvent.change(screen.getByLabelText(/^Purpose/), { target: { value: 'Site visit' } });
    fireEvent.change(screen.getByLabelText(/^Destination/), { target: { value: 'Cebu' } });
    fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: '0917' } });
    await waitFor(() => expect(readFormDraft('tsrf:u1')?.values.phone).toBe('0917'));

    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));
    await waitFor(() => expect(screen.getByText('Server unavailable')).toBeTruthy());
    expect(readFormDraft('tsrf:u1')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Submit Request/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(readFormDraft('tsrf:u1')).toBeNull());
  });

  it('warns before the tab closes only while there are unsent changes', () => {
    render(<FormRenderer definition={makeDefinition()} onSubmit={vi.fn()} />);
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText(/^Purpose/), { target: { value: 'Site visit' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});
