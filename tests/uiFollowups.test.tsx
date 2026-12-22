// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from '../src/components/ui/toast';
import { loadPermissionCatalog } from '../src/features/roles/RolesContext';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('permission catalogue persistence', () => {
  beforeEach(() => localStorage.clear());

  it('starts from the built-in catalogue when nothing is saved', () => {
    const catalog = loadPermissionCatalog();
    expect(catalog.allPermissions).toContain('view:dashboard');
    expect(catalog.labels['view:dashboard']).toBe('View Dashboard');
  });

  it('keeps added and deleted permissions across a reload', () => {
    const base = loadPermissionCatalog();
    localStorage.setItem(
      'fleet_permission_catalog',
      JSON.stringify({
        allPermissions: [...base.allPermissions.filter((p) => p !== 'view:theme'), 'export:pins'],
        groups: [
          ...base.groups.map((g) => ({
            ...g,
            permissions: g.permissions.filter((p) => p !== 'view:theme'),
          })),
          { label: 'Exports', permissions: ['export:pins'] },
        ],
        labels: { ...base.labels, 'export:pins': 'Export PINs' },
        knownDefaults: base.allPermissions,
      }),
    );

    const restored = loadPermissionCatalog();
    expect(restored.allPermissions).toContain('export:pins');
    expect(restored.allPermissions).not.toContain('view:theme');
    expect(restored.groups.find((g) => g.label === 'Exports')?.permissions).toEqual([
      'export:pins',
    ]);
    expect(restored.labels['export:pins']).toBe('Export PINs');
  });

  it('adds built-in permissions introduced after the catalogue was saved', () => {
    const base = loadPermissionCatalog();
    const withoutAudit = base.allPermissions.filter((p) => p !== 'delete:audit');
    localStorage.setItem(
      'fleet_permission_catalog',
      JSON.stringify({
        allPermissions: withoutAudit,
        groups: base.groups.map((g) => ({
          ...g,
          permissions: g.permissions.filter((p) => p !== 'delete:audit'),
        })),
        labels: base.labels,
        knownDefaults: withoutAudit,
      }),
    );

    const restored = loadPermissionCatalog();
    expect(restored.allPermissions).toContain('delete:audit');
    expect(restored.groups.find((g) => g.label === 'Administration')?.permissions).toContain(
      'delete:audit',
    );
  });

  it('falls back to the built-in catalogue when the saved data is corrupt', () => {
    localStorage.setItem('fleet_permission_catalog', '{"allPermissions": 3}');
    expect(loadPermissionCatalog().allPermissions).toContain('view:dashboard');
  });
});

describe('toast actions', () => {
  function Trigger({ onUndo }: { onUndo: () => void }) {
    const { success } = useToast();
    return (
      <button
        type="button"
        onClick={() => success('Field removed.', { action: { label: 'Undo', onClick: onUndo } })}
      >
        Remove
      </button>
    );
  }

  it('runs the action and dismisses the toast', () => {
    const onUndo = vi.fn();
    render(
      <ToastProvider>
        <Trigger onUndo={onUndo} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByRole('status').textContent).toContain('Field removed.');

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Field removed.')).toBeNull();
  });

  it('stays up longer than a plain success toast so the action can be reached', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger onUndo={() => undefined} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});
