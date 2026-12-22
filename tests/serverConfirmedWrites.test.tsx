// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_ERROR_MESSAGE, failureMessage, readApiError, sendJson } from '../src/lib/apiWrite';
import { IncidentReportModal } from '../src/features/fleet/IncidentReportModal';
import type { WriteResult } from '../src/features/operations/OperationsDataContext';

const apiFetchMock = vi.fn();

vi.mock('@/lib/api', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(cleanup);
beforeEach(() => apiFetchMock.mockReset());

describe('server-confirmed writes (R1)', () => {
  it('surfaces the server message when a write is refused', async () => {
    apiFetchMock.mockResolvedValue(
      jsonResponse(403, { error: 'Forbidden', message: 'Only finance can approve PRs.' }),
    );
    await expect(
      sendJson('/api/procurement/pr/1/approve', 'PATCH', {}, 'Approval failed'),
    ).rejects.toThrow('Only finance can approve PRs.');
  });

  it('falls back to the status code when the body has no message', async () => {
    const res = new Response('<html>Bad gateway</html>', { status: 502 });
    await expect(readApiError(res, 'Approval failed')).resolves.toBe('Approval failed (HTTP 502).');
  });

  it('returns the parsed body on success', async () => {
    apiFetchMock.mockResolvedValue(jsonResponse(200, { id: 'pr-1', status: 'approved' }));
    await expect(sendJson('/x', 'PATCH', {}, 'failed')).resolves.toEqual({
      id: 'pr-1',
      status: 'approved',
    });
  });

  it('describes a request that never reached the server as not saved', () => {
    expect(failureMessage(new TypeError('Failed to fetch'))).toBe(NETWORK_ERROR_MESSAGE);
    expect(failureMessage(new Error('PR is already approved.'))).toBe('PR is already approved.');
  });
});

describe('IncidentReportModal (R2)', () => {
  function renderModal(onSubmit: (data: unknown) => Promise<WriteResult>) {
    render(
      <IncidentReportModal
        open
        onClose={() => undefined}
        vehiclePlate="XYZ-9876"
        reporterName="Maria Santos"
        onSubmit={onSubmit}
      />,
    );
  }

  it('records the signed-in user as reporter instead of a free-text field', () => {
    renderModal(async () => ({ ok: true }));
    expect(screen.getByText('Maria Santos')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Juan Dela Cruz/)).toBeNull();
  });

  it('sends every field and keeps the input when the server rejects it', async () => {
    const onSubmit = vi
      .fn()
      .mockResolvedValue({ ok: false, message: 'Damage description is too short.' });
    renderModal(onSubmit);

    fireEvent.change(screen.getByLabelText(/Why the PMS was missed/i), {
      target: { value: 'Driver on leave' },
    });
    fireEvent.change(screen.getByLabelText(/Observed damage/i), {
      target: { value: 'Brake pads worn' },
    });
    fireEvent.change(screen.getByLabelText(/Preventive action/i), {
      target: { value: 'Weekly checks' },
    });
    fireEvent.click(screen.getByRole('button', { name: /File report and create work order/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      reason: 'Driver on leave',
      damagesDescription: 'Brake pads worn',
      preventativeAction: 'Weekly checks',
    });
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: /File report/i }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect((screen.getByLabelText(/Observed damage/i) as HTMLTextAreaElement).value).toBe(
      'Brake pads worn',
    );
    // The server's reason is shown inside the dialog, next to the form it refers to.
    expect(screen.getByRole('alert').textContent).toContain('Damage description is too short.');
  });
});
