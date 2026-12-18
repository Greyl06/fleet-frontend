import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import type { MultiSelectOption } from '@/components/ui/multi-select';
import { WORKFLOW_ROLES, WORKFLOW_ROLE_LABELS } from './workflowRoles';

interface SystemRoleRow {
  key: string;
  label?: string;
  description?: string | null;
  /** Canonical group the backend authorizes this role as; null = cannot sign in. */
  workflowGroup?: string | null;
}

const GROUP_HEADING = 'Role groups';
const SPECIFIC_HEADING = 'Specific roles';

let cachedRoles: Promise<SystemRoleRow[]> | null = null;

function loadSystemRoles(): Promise<SystemRoleRow[]> {
  if (!cachedRoles) {
    cachedRoles = apiFetch('/api/roles')
      .then(async (response) => (response.ok ? response.json() : []))
      .then((rows: unknown) => (Array.isArray(rows) ? (rows as SystemRoleRow[]) : []))
      .catch(() => {
        cachedRoles = null; // allow a retry on next mount
        return [];
      });
  }
  return cachedRoles;
}

export function roleDisplayLabel(key: string, rows: SystemRoleRow[] = []): string {
  return (
    WORKFLOW_ROLE_LABELS[key] ??
    rows.find((row) => row.key === key)?.label ??
    key.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase())
  );
}

/**
 * Options for a transition's "Allowed Roles":
 * - Role groups: the canonical workflow roles; anyone whose role maps to the group may act.
 * - Specific roles: live system roles from GET /api/roles; only users with exactly that role may act.
 */
export function useWorkflowRoleOptions(): { options: MultiSelectOption[]; loading: boolean } {
  const [rows, setRows] = useState<SystemRoleRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadSystemRoles().then((result) => {
      if (cancelled) return;
      setRows(result);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const options = useMemo<MultiSelectOption[]>(() => {
    const groupSet = new Set(WORKFLOW_ROLES);
    const groups = WORKFLOW_ROLES.map((group) => {
      const members = rows
        .filter((row) => row.workflowGroup === group && row.key !== group)
        .map((row) => row.label || roleDisplayLabel(row.key));
      return {
        value: group,
        label: WORKFLOW_ROLE_LABELS[group] ?? roleDisplayLabel(group),
        group: GROUP_HEADING,
        description: members.length
          ? `Anyone in this group, incl. ${members.join(', ')}`
          : 'Anyone in this group',
      };
    });
    const specific = rows
      .filter((row) => row.workflowGroup && !groupSet.has(row.key))
      .map((row) => ({
        value: row.key,
        label: row.label || roleDisplayLabel(row.key),
        group: SPECIFIC_HEADING,
        description: `Only users with this exact role · part of ${
          WORKFLOW_ROLE_LABELS[row.workflowGroup as string] ??
          roleDisplayLabel(row.workflowGroup as string)
        }`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [...groups, ...specific];
  }, [rows]);

  return { options, loading };
}
