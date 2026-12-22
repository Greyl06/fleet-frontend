import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { toBackendRole } from '@/features/auth/backendRole';

// ─── Types ─────────────────────────────────────────────────────────────────────

export type Permission = string;

export interface RoleDefinition {
  id: string;
  key: string;
  label: string;
  description: string;
  color: string;
  permissions: Permission[];
  isSystem: boolean;
  landingPage?: string;
  createdAt: string;
}

// ─── Default Permissions Seed ───────────────────────────────────────────────────

const DEFAULT_ALL_PERMISSIONS: Permission[] = [
  'view:dashboard',
  'view:fleet',
  'view:analytics',
  'view:theme',
  'view:forms',
  'view:tsrf',
  'view:procurement',
  'view:maintenance_ref',
  'view:users',
  'view:roles',
  'view:reports',
  'view:audit',
  'delete:audit',
  'create:tsrf',
  'approve:tsrf',
  'create:vehicle',
  'update:vehicle_km',
  'schedule:pms',
  'create:work_order',
  'approve:work_order',
  'create:pr',
  'approve:pr',
  'manage:users',
  'manage:roles',
  'manage:reference_data',
];

const DEFAULT_PERMISSION_GROUPS = [
  {
    label: 'Page Access',
    permissions: [
      'view:dashboard',
      'view:fleet',
      'view:analytics',
      'view:tsrf',
      'view:procurement',
      'view:maintenance_ref',
      'view:users',
      'view:roles',
      'view:reports',
      'view:audit',
      'view:theme',
      'view:forms',
    ],
  },
  {
    label: 'TSRF & Logistics',
    permissions: ['create:tsrf', 'approve:tsrf'],
  },
  {
    label: 'Fleet & PMS',
    permissions: ['create:vehicle', 'update:vehicle_km', 'schedule:pms'],
  },
  {
    label: 'Maintenance & Work Orders',
    permissions: ['create:work_order', 'approve:work_order'],
  },
  {
    label: 'Procurement',
    permissions: ['create:pr', 'approve:pr'],
  },
  {
    label: 'Administration',
    permissions: ['manage:users', 'manage:roles', 'manage:reference_data', 'delete:audit'],
  },
];

const DEFAULT_PERMISSION_LABELS: Record<string, string> = {
  'view:dashboard': 'View Dashboard',
  'view:fleet': 'View Fleet Module',
  'view:analytics': 'View TCO & Cost / KM',
  'view:theme': 'View Theme Editor',
  'view:forms': 'View Form Builder',
  'view:tsrf': 'View TSRF Module',
  'view:procurement': 'View Procurement Module',
  'view:maintenance_ref': 'View Reference Data',
  'view:users': 'View User Management',
  'view:roles': 'View Roles Management',
  'view:reports': 'View Reports',
  'view:audit': 'View Organization Audit History',
  'create:tsrf': 'Create TSRFs',
  'approve:tsrf': 'Approve TSRFs',
  'create:vehicle': 'Add Vehicles',
  'update:vehicle_km': 'Update Odometer',
  'schedule:pms': 'Schedule PMS',
  'create:work_order': 'Create Work Orders',
  'approve:work_order': 'Approve Work Orders',
  'create:pr': 'Create Purchase Requisitions',
  'approve:pr': 'Approve Purchase Requisitions',
  'manage:users': 'Manage Users',
  'manage:roles': 'Manage Roles',
  'manage:reference_data': 'Manage Reference Data',
  'delete:audit': 'Delete Activity History / Audit Logs',
};

// ─── Default Roles ─────────────────────────────────────────────────────────────

export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'role-1',
    key: 'system_admin',
    label: 'System Administrator',
    description: 'Full access to all modules and administration settings.',
    color: 'bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/30',
    permissions: [...DEFAULT_ALL_PERMISSIONS],
    isSystem: true,
    landingPage: '/dashboard',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-2',
    key: 'fleet_manager',
    label: 'Fleet & Logistics Manager',
    description: 'Manages vehicles, PMS scheduling, work orders, and procurement.',
    color: 'bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30',
    permissions: [
      'view:dashboard',
      'view:fleet',
      'view:tsrf',
      'view:procurement',
      'view:reports',
      'approve:tsrf',
      'create:vehicle',
      'update:vehicle_km',
      'schedule:pms',
      'create:work_order',
      'approve:work_order',
      'create:pr',
    ],
    isSystem: true,
    landingPage: '/fleet',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-3',
    key: 'logistics_manager',
    label: 'Logistics Manager',
    description: 'Handles TSRF approvals, dispatch scheduling and km logging.',
    color: 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    permissions: [
      'view:dashboard',
      'view:fleet',
      'view:tsrf',
      'view:reports',
      'create:tsrf',
      'approve:tsrf',
      'update:vehicle_km',
      'schedule:pms',
    ],
    isSystem: true,
    landingPage: '/tsrf',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-4',
    key: 'finance_manager',
    label: 'Finance Manager',
    description: 'Reviews and approves Purchase Requisitions and financial TSRF requests.',
    color: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    permissions: [
      'view:dashboard',
      'view:tsrf',
      'view:procurement',
      'view:reports',
      'approve:tsrf',
      'approve:pr',
    ],
    isSystem: true,
    landingPage: '/procurement',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-5',
    key: 'procurement_officer',
    label: 'Procurement Officer',
    description: 'Creates PRs and tracks vendor procurement fulfillment.',
    color: 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/30',
    permissions: [
      'view:dashboard',
      'view:procurement',
      'view:fleet',
      'create:pr',
      'approve:work_order',
    ],
    isSystem: true,
    landingPage: '/procurement',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-6',
    key: 'department_requester',
    label: 'Department Requester',
    description: 'Submits Transportation Service Request Forms (TSRF) only.',
    color: 'bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/30',
    permissions: ['view:dashboard', 'view:tsrf', 'view:reports', 'create:tsrf'],
    isSystem: true,
    landingPage: '/tsrf',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-7',
    key: 'driver',
    label: 'Driver',
    description: 'Views fleet assignments and updates odometer readings.',
    color: 'bg-slate-500/20 text-slate-700 dark:text-slate-300 border-slate-500/30',
    permissions: ['view:dashboard', 'view:fleet', 'view:reports', 'update:vehicle_km'],
    isSystem: true,
    landingPage: '/fleet',
    createdAt: '2026-01-01',
  },
  {
    id: 'role-8',
    key: 'approver',
    label: 'Department Approver',
    description: 'Reviews requests assigned to the approver for their department.',
    color: 'bg-teal-500/20 text-teal-700 dark:text-teal-300 border-teal-500/30',
    permissions: ['view:dashboard', 'view:tsrf', 'view:reports', 'approve:tsrf'],
    isSystem: true,
    landingPage: '/tsrf',
    createdAt: '2026-10-05',
  },
  {
    id: 'role-executive-approver',
    key: 'executive_approver',
    label: 'Chief Executive (CE)',
    description: 'Executive review and approval of TSRF and procurement requests.',
    color: 'bg-pink-500/20 text-pink-700 dark:text-pink-300 border-pink-500/30',
    permissions: [
      'view:dashboard',
      'view:tsrf',
      'view:procurement',
      'view:reports',
      'approve:tsrf',
      'approve:pr',
    ],
    isSystem: true,
    landingPage: '/tsrf',
    createdAt: '2026-12-11',
  },
  {
    id: 'role-auditor',
    key: 'auditor',
    label: 'Auditor',
    description: 'Read-only submission reporting and organization audit history.',
    color: 'bg-teal-500/20 text-teal-700 dark:text-teal-400 border-teal-500/30',
    permissions: ['view:reports', 'view:audit'],
    isSystem: true,
    landingPage: '/reports',
    createdAt: '2026-10-12',
  },
];

// ─── Permission catalogue persistence ─────────────────────────────────────────

const PERMISSION_CATALOG_KEY = 'fleet_permission_catalog';

type PermissionGroup = { label: string; permissions: Permission[] };

interface PermissionCatalog {
  allPermissions: Permission[];
  groups: PermissionGroup[];
  labels: Record<string, string>;
}

interface StoredPermissionCatalog extends PermissionCatalog {
  /** Built-in permissions that existed when this catalogue was saved. */
  knownDefaults: Permission[];
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

function defaultCatalog(): PermissionCatalog {
  return {
    allPermissions: [...DEFAULT_ALL_PERMISSIONS],
    groups: DEFAULT_PERMISSION_GROUPS.map((g) => ({ ...g, permissions: [...g.permissions] })),
    labels: { ...DEFAULT_PERMISSION_LABELS },
  };
}

/**
 * Restores the admin's permission edits. Built-in permissions added in a later release (absent
 * from `knownDefaults`) are merged in, while built-ins the admin deleted stay deleted.
 */
export function loadPermissionCatalog(): PermissionCatalog {
  try {
    const raw = localStorage.getItem(PERMISSION_CATALOG_KEY);
    if (!raw) return defaultCatalog();
    const stored = JSON.parse(raw) as Partial<StoredPermissionCatalog>;
    if (
      !isStringArray(stored.allPermissions) ||
      !Array.isArray(stored.groups) ||
      !stored.groups.every((g) => g && typeof g.label === 'string' && isStringArray(g.permissions)) ||
      !stored.labels ||
      typeof stored.labels !== 'object'
    ) {
      return defaultCatalog();
    }

    const known = new Set(isStringArray(stored.knownDefaults) ? stored.knownDefaults : []);
    const allPermissions = [...stored.allPermissions];
    const groups = stored.groups.map((g) => ({ label: g.label, permissions: [...g.permissions] }));
    const labels: Record<string, string> = { ...stored.labels };

    for (const key of DEFAULT_ALL_PERMISSIONS) {
      if (known.has(key) || allPermissions.includes(key)) continue;
      allPermissions.push(key);
      labels[key] = labels[key] ?? DEFAULT_PERMISSION_LABELS[key] ?? key;
      const groupLabel =
        DEFAULT_PERMISSION_GROUPS.find((g) => g.permissions.includes(key))?.label ?? 'Other';
      const group = groups.find((g) => g.label === groupLabel);
      if (group) group.permissions.push(key);
      else groups.push({ label: groupLabel, permissions: [key] });
    }

    return { allPermissions, groups, labels };
  } catch {
    return defaultCatalog();
  }
}

function savePermissionCatalog(catalog: PermissionCatalog) {
  try {
    const stored: StoredPermissionCatalog = {
      ...catalog,
      knownDefaults: [...DEFAULT_ALL_PERMISSIONS],
    };
    localStorage.setItem(PERMISSION_CATALOG_KEY, JSON.stringify(stored));
  } catch {
    // Storage full or blocked: edits still apply for this session.
  }
}

// ─── Context ───────────────────────────────────────────────────────────────────

interface RolesContextValue {
  roles: RoleDefinition[];
  allPermissions: Permission[];
  permissionGroups: { label: string; permissions: Permission[] }[];
  permissionLabels: Record<string, string>;
  addRole: (role: Omit<RoleDefinition, 'id' | 'createdAt'>) => void;
  updateRole: (id: string, updates: Partial<RoleDefinition>) => void;
  deleteRole: (id: string) => void;
  getRoleByKey: (key: string) => RoleDefinition | undefined;
  addSystemPermission: (key: string, label: string, group: string) => void;
  updateSystemPermission: (key: string, label: string, group: string) => void;
  deleteSystemPermission: (key: string) => void;
}

const RolesContext = createContext<RolesContextValue | null>(null);

export function RolesProvider({ children }: { children: React.ReactNode }) {
  const [roles, setRoles] = useState<RoleDefinition[]>(() => {
    try {
      const saved = localStorage.getItem('fleet_roles_catalog');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((role: RoleDefinition) => {
            const defaultMatch = DEFAULT_ROLES.find((d) => d.key === role.key);
            return {
              ...role,
              landingPage: role.landingPage || defaultMatch?.landingPage || '/dashboard',
            };
          });
        }
      }
    } catch {
      // fallback to DEFAULT_ROLES
    }
    return DEFAULT_ROLES;
  });
  const [permissionCatalog] = useState(loadPermissionCatalog);
  const [allPermissions, setAllPermissions] = useState<Permission[]>(
    permissionCatalog.allPermissions,
  );
  const [permissionGroups, setPermissionGroups] = useState(permissionCatalog.groups);
  const [permissionLabels, setPermissionLabels] = useState(permissionCatalog.labels);

  useEffect(() => {
    try {
      localStorage.setItem('fleet_roles_catalog', JSON.stringify(roles));
    } catch {
      // ignore
    }
  }, [roles]);

  useEffect(() => {
    savePermissionCatalog({ allPermissions, groups: permissionGroups, labels: permissionLabels });
  }, [allPermissions, permissionGroups, permissionLabels]);

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch('/api/roles/login-redirects', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as Array<{ role: string; landingPage: string }>;
      })
      .then((data) => {
        if (!data || controller.signal.aborted) return;
        setRoles((prev) =>
          prev.map((role) => {
            const match = data.find(
              (item) => item.role === role.key || item.role === toBackendRole(role.key),
            );
            return match && match.landingPage ? { ...role, landingPage: match.landingPage } : role;
          }),
        );
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const addRole = (role: Omit<RoleDefinition, 'id' | 'createdAt'>) => {
    setRoles((prev) => [
      ...prev,
      { ...role, id: `role-${Date.now()}`, createdAt: new Date().toISOString().split('T')[0] },
    ]);
  };

  const updateRole = (id: string, updates: Partial<RoleDefinition>) => {
    setRoles((prev) => prev.map((r) => (r.id === id ? { ...r, ...updates } : r)));
  };

  const deleteRole = (id: string) => {
    setRoles((prev) => prev.filter((r) => r.id !== id));
  };

  const getRoleByKey = (key: string) => roles.find((r) => r.key === key);

  const addSystemPermission = (key: string, label: string, groupName: string) => {
    if (allPermissions.includes(key)) return;
    setAllPermissions((prev) => [...prev, key]);
    setPermissionLabels((prev) => ({ ...prev, [key]: label }));

    setPermissionGroups((prev) => {
      const existingGroupIndex = prev.findIndex((g) => g.label === groupName);
      if (existingGroupIndex >= 0) {
        const newGroups = [...prev];
        newGroups[existingGroupIndex] = {
          ...newGroups[existingGroupIndex],
          permissions: [...newGroups[existingGroupIndex].permissions, key],
        };
        return newGroups;
      } else {
        return [...prev, { label: groupName, permissions: [key] }];
      }
    });

    // Also update System Admin role automatically so they have the new permission
    setRoles((prev) =>
      prev.map((r) =>
        r.key === 'system_admin' ? { ...r, permissions: [...r.permissions, key] } : r,
      ),
    );
  };

  const updateSystemPermission = (key: string, newLabel: string, newGroup: string) => {
    setPermissionLabels((prev) => ({ ...prev, [key]: newLabel }));
    setPermissionGroups((prev) => {
      // Remove from old group
      let newGroups = prev.map((g) => ({
        ...g,
        permissions: g.permissions.filter((p) => p !== key),
      }));
      newGroups = newGroups.filter((g) => g.permissions.length > 0);

      // Add to new group
      const existingGroupIndex = newGroups.findIndex((g) => g.label === newGroup);
      if (existingGroupIndex >= 0) {
        newGroups[existingGroupIndex] = {
          ...newGroups[existingGroupIndex],
          permissions: [...newGroups[existingGroupIndex].permissions, key],
        };
      } else {
        newGroups.push({ label: newGroup, permissions: [key] });
      }
      return newGroups;
    });
  };

  const deleteSystemPermission = (key: string) => {
    setAllPermissions((prev) => prev.filter((p) => p !== key));
    setPermissionGroups((prev) =>
      prev
        .map((g) => ({ ...g, permissions: g.permissions.filter((p) => p !== key) }))
        .filter((g) => g.permissions.length > 0),
    );
    setRoles((prev) =>
      prev.map((r) => ({ ...r, permissions: r.permissions.filter((p) => p !== key) })),
    );
  };

  return (
    <RolesContext.Provider
      value={{
        roles,
        allPermissions,
        permissionGroups,
        permissionLabels,
        addRole,
        updateRole,
        deleteRole,
        getRoleByKey,
        addSystemPermission,
        updateSystemPermission,
        deleteSystemPermission,
      }}
    >
      {children}
    </RolesContext.Provider>
  );
}

export function useRoles(): RolesContextValue {
  const ctx = useContext(RolesContext);
  if (!ctx) throw new Error('useRoles must be used inside RolesProvider');
  return ctx;
}
