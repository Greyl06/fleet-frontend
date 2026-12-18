// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  refreshTheme: vi.fn(async () => undefined),
}));

vi.mock('@/lib/api', () => ({ apiFetch: mocks.apiFetch }));
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'u1', role: 'system_admin' } }),
}));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../src/features/theme/ThemeContext', () => ({
  useTheme: () => ({
    theme: 'light',
    setTheme: vi.fn(),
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

    fireEvent.click(screen.getByRole('button', { name: /Sunset Orange/ }));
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
});
