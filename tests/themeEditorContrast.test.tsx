// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  refreshTheme: vi.fn(async () => undefined),
  setTheme: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/api', () => ({ apiFetch: mocks.apiFetch }));
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'u1', role: 'system_admin' } }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: mocks.toastSuccess, error: mocks.toastError }),
}));
vi.mock('../src/features/theme/ThemeContext', () => ({
  useTheme: () => ({
    theme: 'light',
    setTheme: mocks.setTheme,
    systemTheme: null,
    refreshTheme: mocks.refreshTheme,
  }),
}));

import { ThemeEditorPage } from '../src/features/theme/ThemeEditorPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Theme Editor contrast guard', () => {
  it('shows no warning for the shipped theme', () => {
    render(<ThemeEditorPage />);
    expect(screen.queryByText('Some text may be hard to read')).toBeNull();
  });

  it('lists low-contrast pairs and confirms before publishing them', async () => {
    mocks.apiFetch.mockResolvedValue(
      new Response(JSON.stringify({ updatedBy: 'Admin', updatedAt: null }), { status: 200 }),
    );
    render(<ThemeEditorPage />);

    // Rose Pink's light-mode button label is 4.2:1: below AA but above the 3:1 publish floor.
    fireEvent.click(screen.getByRole('button', { name: /Rose Pink/ }));
    expect(screen.getByText('Some text may be hard to read')).toBeTruthy();
    expect(screen.getByText(/Primary text on primary accent/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Publish to All Users/ }));
    expect(screen.getByText('Publish a theme with low-contrast text?')).toBeTruthy();
    expect(mocks.apiFetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Publish anyway' }));
    await waitFor(() =>
      expect(mocks.apiFetch).toHaveBeenCalledWith(
        '/api/theme',
        expect.objectContaining({ method: 'PUT' }),
      ),
    );
  });

  it('blocks publishing when text falls below 3:1', () => {
    render(<ThemeEditorPage />);
    fireEvent.click(screen.getByRole('tab', { name: /Colors/ }));
    fireEvent.change(screen.getByRole('slider', { name: 'Primary Accent lightness' }), {
      target: { value: '80' },
    });
    expect(screen.getByText(/fix it before publishing/)).toBeTruthy();
    expect(screen.getByText('Must fix')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Publish to All Users/ }));
    expect(screen.queryByText('Publish a theme with low-contrast text?')).toBeNull();
    expect(mocks.toastError).toHaveBeenCalled();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('switching the edited mode does not change the user theme', () => {
    render(<ThemeEditorPage />);
    fireEvent.click(screen.getByRole('button', { name: /Dark Mode/ }));
    expect(mocks.setTheme).not.toHaveBeenCalled();
  });

  it('confirms before resetting for all users and reports failures', async () => {
    mocks.apiFetch.mockResolvedValue(new Response('{}', { status: 500 }));
    render(<ThemeEditorPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Reset theme for all users' }));
    expect(mocks.apiFetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset for all users' }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.apiFetch).toHaveBeenCalledWith('/api/theme/reset', { method: 'POST' });
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });
});
