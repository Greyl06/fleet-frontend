// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LovProvider, useLov } from '../src/features/lov';

const apiFetchMock = vi.fn();

vi.mock('@/lib/api', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'admin-1', name: 'Admin', role: 'admin' } }),
}));

afterEach(cleanup);

describe('LOV writes (R8)', () => {
  it('refuses edits while the server is unreachable and leaves the list unchanged', async () => {
    apiFetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    let lov: ReturnType<typeof useLov> | null = null;
    function Probe() {
      lov = useLov();
      return null;
    }
    render(
      <LovProvider>
        <Probe />
      </LovProvider>,
    );
    await waitFor(() => expect(lov?.syncError).toBeTruthy());

    const before = lov!.getItems('DEPARTMENTS').length;
    await expect(
      lov!.addItem('DEPARTMENTS', { code: 'NEW', label: 'New', status: 'active', attrs: {} }),
    ).rejects.toThrow(/server is unreachable/);
    expect(lov!.getItems('DEPARTMENTS').length).toBe(before);
  });

  it('loads every list, attribute and item from one snapshot request', async () => {
    apiFetchMock.mockReset();
    apiFetchMock.mockImplementation(async (url: string) => {
      if (url !== '/api/lov/snapshot') throw new Error(`Unexpected request ${url}`);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          lists: [
            { id: 'l1', code: 'DEPARTMENTS', name: 'Departments', status: 'active' },
            { id: 'l2', code: 'SITES', name: 'Sites', status: 'active' },
          ],
          attributes: [
            { id: 'a1', listId: 'l2', key: 'region', label: 'Region', type: 'text', options: [] },
          ],
          items: [
            {
              id: 'i1',
              listId: 'l1',
              code: 'OPS',
              label: 'Operations',
              status: 'active',
              attrs: {},
            },
            { id: 'i2', listId: 'l2', code: 'MNL', label: 'Manila', status: 'active', attrs: {} },
          ],
        }),
      };
    });
    let lov: ReturnType<typeof useLov> | null = null;
    function Probe() {
      lov = useLov();
      return null;
    }
    render(
      <LovProvider>
        <Probe />
      </LovProvider>,
    );
    await waitFor(() => expect(lov?.apiAvailable).toBe(true));
    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(lov!.getItems('DEPARTMENTS').map((item) => item.code)).toEqual(['OPS']);
    expect(lov!.getItems('SITES').map((item) => item.code)).toEqual(['MNL']);
    expect(lov!.getAttributes('SITES').map((attribute) => attribute.key)).toEqual(['region']);
  });
});
