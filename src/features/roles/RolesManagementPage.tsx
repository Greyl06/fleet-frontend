import React, { useEffect, useState } from 'react';
import type { paths } from '@/api/generated-types';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { toBackendRole } from '@/features/auth/backendRole';
import { Select } from '@/components/ui/select';
import { useRoles, type Permission, type RoleDefinition } from './RolesContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { readableHueClasses, TONE_SOFT } from '@/lib/tones';
import { cn } from '@/lib/utils';
import {
  Plus,
  Pencil,
  Trash2,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  Lock,
  Sparkles,
  Save,
  HardDrive,
  KeyRound,
  Users,
} from 'lucide-react';

type LandingSettings =
  paths['/api/roles/login-redirects']['get']['responses'][200]['content']['application/json'];

export const AVAILABLE_LANDING_PAGES: Array<{ path: string; label: string; name: string }> = [
  { path: '/dashboard', label: 'Dashboard (/dashboard)', name: 'Dashboard' },
  { path: '/fleet', label: 'Fleet & KM Monitoring (/fleet)', name: 'Fleet & KM' },
  { path: '/driver', label: 'Driver Quick Log (/driver)', name: 'Driver Quick Log' },
  { path: '/tsrf', label: 'TSRF Logistics (/tsrf)', name: 'TSRF Logistics' },
  { path: '/procurement', label: 'PR Gatekeeper (/procurement)', name: 'PR Gatekeeper' },
  { path: '/reports', label: 'Reports (/reports)', name: 'Reports' },
  { path: '/users', label: 'User Management (/users)', name: 'User Management' },
  { path: '/roles', label: 'Roles Management (/roles)', name: 'Roles Management' },
  { path: '/reference-data', label: 'Reference Data (/reference-data)', name: 'Reference Data' },
  { path: '/history', label: 'Activity History (/history)', name: 'Activity History' },
  { path: '/form-builder', label: 'Form Builder (/form-builder)', name: 'Form Builder' },
  { path: '/theme-editor', label: 'Theme Editor (/theme-editor)', name: 'Theme Editor' },
];

export function getLandingPageLabel(path: string | undefined): string {
  if (!path) return 'Dashboard';
  const found = AVAILABLE_LANDING_PAGES.find((p) => p.path === path);
  return found ? found.name : path;
}

export function getDefaultLandingPage(roleKey: string): string {
  const defaults: Record<string, string> = {
    system_admin: '/dashboard',
    admin: '/dashboard',
    fleet_manager: '/fleet',
    fleet_team: '/fleet',
    logistics_manager: '/tsrf',
    finance_manager: '/procurement',
    finance: '/procurement',
    procurement_officer: '/procurement',
    procurement: '/procurement',
    department_requester: '/tsrf',
    driver: '/fleet',
    approver: '/tsrf',
    auditor: '/reports',
  };
  return defaults[roleKey] || '/dashboard';
}

export function RoleLandingPageSettings() {
  const { currentUser } = useAuth();
  const { success: toastSuccess } = useToast();
  const [settings, setSettings] = useState<LandingSettings>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const isAdmin = currentUser?.role === 'system_admin' || currentUser?.role === 'admin';
  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiFetch('/api/roles/login-redirects', { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Unable to load landing pages.');
        if (controller.signal.aborted) return;
        const rows: LandingSettings = result;
        setSettings(rows);
        setDrafts(Object.fromEntries(rows.map((row) => [row.role, row.landingPage])));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Unable to load landing pages.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isAdmin, currentUser?.id, revision]);

  async function save(row: LandingSettings[number]) {
    setSaving(row.role);
    setError('');
    try {
      const body: NonNullable<
        paths['/api/roles/login-redirects/{role}']['patch']['requestBody']
      >['content']['application/json'] = { landingPage: drafts[row.role] };
      const response = await apiFetch(
        `/api/roles/login-redirects/${encodeURIComponent(row.role)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Unable to save landing page.');
      setSettings((previous) =>
        previous.map((setting) =>
          setting.role === row.role ? { ...setting, landingPage: result.landingPage } : setting,
        ),
      );
      toastSuccess(`Landing page saved for ${row.label}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save landing page.');
    } finally {
      setSaving(null);
    }
  }

  if (!isAdmin) return null;
  return (
    <section aria-labelledby="role-landing-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="role-landing-heading" className="text-lg font-semibold text-foreground">
          Post-Login Landing Pages
        </h2>
        <p className="text-sm text-muted-foreground">
          Where each role lands after signing in. Saved to the server for everyone.
        </p>
      </div>
      {error && (
        <div
          role="alert"
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm',
            TONE_SOFT.danger,
          )}
        >
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}>
            Retry
          </Button>
        </div>
      )}
      {loading ? (
        <div role="status" className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3">
          <span className="sr-only">Loading landing pages…</span>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3">
          {settings.map((row) => (
            <div
              key={row.role}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-2"
            >
              <label htmlFor={`landing-${row.role}`} className="text-sm capitalize break-words">
                {row.label}
              </label>
              <Select
                id={`landing-${row.role}`}
                aria-label={`${row.label} landing page`}
                value={drafts[row.role] ?? row.landingPage}
                disabled={Boolean(saving)}
                onChange={(event) =>
                  setDrafts((previous) => ({ ...previous, [row.role]: event.target.value }))
                }
              >
                {row.options.map((page) => (
                  <option key={page.path} value={page.path}>
                    {page.label}
                  </option>
                ))}
              </Select>
              <Button
                size="icon"
                variant="outline"
                aria-label={`Save landing page for ${row.label}`}
                title={`Save landing page for ${row.label}`}
                loading={saving === row.role}
                disabled={Boolean(saving) || drafts[row.role] === row.landingPage}
                onClick={() => void save(row)}
                className="[&>svg:first-child]:mr-0"
              >
                {saving !== row.role && <Save className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const BADGE_COLOR_OPTIONS = [
  {
    label: 'Violet',
    value: 'bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/30',
  },
  { label: 'Blue', value: 'bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30' },
  { label: 'Cyan', value: 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/30' },
  {
    label: 'Emerald',
    value: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  {
    label: 'Amber',
    value: 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/30',
  },
  {
    label: 'Orange',
    value: 'bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/30',
  },
  { label: 'Rose', value: 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  {
    label: 'Slate',
    value: 'bg-slate-500/20 text-slate-700 dark:text-slate-300 border-slate-500/30',
  },
];

/** Core permissions that keep the admin screens reachable; they can't be edited or deleted. */
const CORE_PERMISSIONS: Permission[] = [
  'view:dashboard',
  'view:fleet',
  'view:users',
  'view:roles',
  'manage:roles',
];

type View = 'list' | 'edit' | 'permissions';
type CatalogTab = 'list' | 'permissions';

interface RoleFormState {
  key: string;
  label: string;
  description: string;
  color: string;
  landingPage: string;
  permissions: Permission[];
  isSystem: boolean;
}

const EMPTY_FORM: RoleFormState = {
  key: '',
  label: '',
  description: '',
  color: BADGE_COLOR_OPTIONS[1].value,
  landingPage: '/dashboard',
  permissions: ['view:dashboard'],
  isSystem: false,
};

/** Role name chip, readable in both themes whatever colour string was stored. */
function RoleChip({ label, color }: { label: string; color: string }) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        readableHueClasses(color),
      )}
    >
      {label}
    </span>
  );
}

/**
 * The role catalogue lives in this browser (RolesContext → localStorage) because the server
 * rejects role/permission writes until they're wired to the authorization policy. Say so plainly
 * so admins don't believe they changed access for the whole organisation.
 */
function LocalOnlyNotice() {
  return (
    <div
      role="note"
      aria-label="Where role changes are saved"
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        TONE_SOFT.warning,
      )}
    >
      <HardDrive className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        <p className="font-semibold">Saved in this browser only</p>
        <p className="text-foreground/80">
          Role and permission changes are kept on this device. They are not sent to the server and
          don&apos;t change what other users can access, or what you see on other devices. Server
          access rules stay as they are. Only post-login landing pages are saved to the server.
        </p>
      </div>
    </div>
  );
}

function StatTile({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className={cn('text-2xl font-bold tabular-nums', tone ?? 'text-foreground')}>{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export function RolesManagementPage() {
  const {
    roles,
    addRole,
    updateRole,
    deleteRole,
    allPermissions,
    permissionGroups,
    permissionLabels,
    addSystemPermission,
    updateSystemPermission,
    deleteSystemPermission,
  } = useRoles();
  const { currentUser, updateUser } = useAuth();
  const { success: toastSuccess, warning: toastWarning } = useToast();
  const isAdmin = currentUser?.role === 'system_admin' || currentUser?.role === 'admin';
  const roleCatalogReadOnly = !isAdmin;
  const [isSaving, setIsSaving] = useState(false);

  const [view, setView] = useState<View>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RoleFormState>(EMPTY_FORM);
  const [roleToDelete, setRoleToDelete] = useState<RoleDefinition | null>(null);
  const [permissionToDelete, setPermissionToDelete] = useState<Permission | null>(null);

  // New permission form state
  const [newPermKey, setNewPermKey] = useState('');
  const [newPermLabel, setNewPermLabel] = useState('');
  const [newPermGroup, setNewPermGroup] = useState('');
  const [editingPermKey, setEditingPermKey] = useState<string | null>(null);

  const showToast = (msg: string) => toastSuccess(msg);

  const openAdd = () => {
    setForm({
      ...EMPTY_FORM,
      landingPage: '/dashboard',
    });
    setEditingId(null);
    setView('edit');
  };

  const openEdit = (role: RoleDefinition) => {
    setForm({
      key: role.key,
      label: role.label,
      description: role.description,
      color: role.color,
      landingPage: role.landingPage || getDefaultLandingPage(role.key),
      permissions: [...role.permissions],
      isSystem: role.isSystem,
    });
    setEditingId(role.id);
    setView('edit');
  };

  const handleSave = async () => {
    if (!form.label.trim()) return;
    setIsSaving(true);
    const landingPage = form.landingPage || getDefaultLandingPage(form.key || form.label);
    const key = form.key || form.label.toLowerCase().replace(/\s+/g, '_');

    try {
      // The landing page is the one part of a role the server stores. Report honestly whether it
      // reached the server instead of ignoring the result.
      let landingSaved = false;
      if (isAdmin) {
        try {
          const backendRole = toBackendRole(key);
          const response = await apiFetch(
            `/api/roles/login-redirects/${encodeURIComponent(backendRole)}`,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ landingPage }),
            },
          );
          landingSaved = Boolean(response?.ok);
        } catch {
          landingSaved = false;
        }
      }

      if (editingId) {
        updateRole(editingId, { ...form, key, landingPage });
        showToast(`Role "${form.label}" updated and saved on this device.`);
      } else {
        addRole({ ...form, key, landingPage });
        showToast(`Role "${form.label}" created and saved on this device.`);
      }
      if (isAdmin && !landingSaved) {
        toastWarning?.(
          `The landing page "${getLandingPageLabel(landingPage)}" for "${form.label}" couldn't be saved to the server. It applies on this device only.`,
        );
      }

      if (
        currentUser &&
        (currentUser.role === key || toBackendRole(currentUser.role) === toBackendRole(key))
      ) {
        updateUser(currentUser.id, { landingPage });
      }

      setView('list');
      setEditingId(null);
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeleteRole = () => {
    if (!roleToDelete) return;
    deleteRole(roleToDelete.id);
    showToast(`Role "${roleToDelete.label}" removed from this device.`);
    setRoleToDelete(null);
  };

  const confirmDeletePermission = () => {
    if (!permissionToDelete) return;
    const label = permissionLabels[permissionToDelete] ?? permissionToDelete;
    deleteSystemPermission(permissionToDelete);
    showToast(`Permission "${label}" removed on this device.`);
    if (editingPermKey === permissionToDelete) handleCancelEditPermission();
    setPermissionToDelete(null);
  };

  const togglePermission = (perm: Permission) => {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const toggleGroupAll = (groupPerms: Permission[]) => {
    const allSelected = groupPerms.every((p) => form.permissions.includes(p));
    if (allSelected) {
      setForm((prev) => ({
        ...prev,
        permissions: prev.permissions.filter((p) => !groupPerms.includes(p)),
      }));
    } else {
      const combined = Array.from(new Set([...form.permissions, ...groupPerms]));
      setForm((prev) => ({ ...prev, permissions: combined }));
    }
  };

  const selectAll = () => setForm((prev) => ({ ...prev, permissions: [...allPermissions] }));
  const clearAll = () => setForm((prev) => ({ ...prev, permissions: [] }));

  const handleCreatePermission = () => {
    if (!newPermKey || !newPermLabel || !newPermGroup) return;

    if (editingPermKey) {
      updateSystemPermission(editingPermKey, newPermLabel, newPermGroup);
      showToast(`Permission "${newPermLabel}" updated on this device.`);
    } else {
      addSystemPermission(newPermKey, newPermLabel, newPermGroup);
      showToast(`Permission "${newPermLabel}" added on this device.`);
    }

    setNewPermKey('');
    setNewPermLabel('');
    setNewPermGroup('');
    setEditingPermKey(null);
  };

  const handleEditPermission = (key: string, label: string, group: string) => {
    setEditingPermKey(key);
    setNewPermKey(key);
    setNewPermLabel(label);
    setNewPermGroup(group);
  };

  function handleCancelEditPermission() {
    setEditingPermKey(null);
    setNewPermKey('');
    setNewPermLabel('');
    setNewPermGroup('');
  }

  const permissionPercent = (count: number) =>
    allPermissions.length ? Math.round((count / allPermissions.length) * 100) : 0;

  // ── List + Permissions (tabbed catalogue) ────────────────────────────────────

  if (view === 'list' || view === 'permissions') {
    const tab: CatalogTab = view;
    const rolesUsingPermission = permissionToDelete
      ? roles.filter((r) => r.permissions.includes(permissionToDelete))
      : [];

    return (
      <div className="space-y-6">
        <PageHeader
          title="Roles Management"
          icon={ShieldCheck}
          description="Define application roles, choose their permissions, and set where each role lands after signing in."
          actions={
            tab === 'list' ? (
              <Button
                id="btn-add-role"
                onClick={openAdd}
                className="gap-2 shrink-0"
                disabled={roleCatalogReadOnly}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Role
              </Button>
            ) : undefined
          }
        />

        <LocalOnlyNotice />

        {!isAdmin ? (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Role management is view-only for non-administrators. Contact a System Administrator to
              request role or landing page modifications.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-sm">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="text-foreground">
              Administrator Controls Active: you can create roles, customise their permissions, and
              set post-login landing pages. Choose <strong>Edit</strong> on a role to change it.
            </p>
          </div>
        )}

        <TabList<CatalogTab>
          idBase="roles-catalog"
          label="Roles management sections"
          value={tab}
          onValueChange={(next) => setView(next)}
          items={[
            { value: 'list', label: 'Roles Overview', icon: Users, count: roles.length },
            {
              value: 'permissions',
              label: 'System Permissions',
              icon: KeyRound,
              count: allPermissions.length,
            },
          ]}
        />

        {tab === 'list' ? (
          <div {...tabPanelProps('roles-catalog', 'list')}>
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <StatTile label="Total roles" value={roles.length} />
                <StatTile
                  label="System roles"
                  value={roles.filter((r) => r.isSystem).length}
                  tone="text-muted-foreground"
                />
                <StatTile
                  label="Custom roles"
                  value={roles.filter((r) => !r.isSystem).length}
                  tone="text-primary"
                />
              </div>

              <Table>
                <caption className="sr-only">Roles, their landing pages and permissions</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead className="hidden lg:table-cell">Description</TableHead>
                    <TableHead>Post-Login Landing Page</TableHead>
                    <TableHead className="hidden sm:table-cell">Permissions</TableHead>
                    <TableHead className="hidden md:table-cell">Type</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((role) => {
                    const landing = role.landingPage || getDefaultLandingPage(role.key);
                    return (
                      <TableRow key={role.id}>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <RoleChip label={role.label} color={role.color} />
                            <span className="font-mono text-xs text-muted-foreground">
                              {role.key}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell max-w-xs truncate text-sm text-muted-foreground">
                          {role.description}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-semibold text-foreground">
                              {getLandingPageLabel(landing)}
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {landing}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold tabular-nums text-foreground">
                              {role.permissions.length}
                            </span>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              / {allPermissions.length}
                            </span>
                            <div
                              className="hidden md:flex h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${permissionPercent(role.permissions.length)}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {role.isSystem ? (
                            <Badge variant="neutral" className="font-medium">
                              <Lock aria-hidden="true" />
                              System
                            </Badge>
                          ) : (
                            <Badge variant="primary-soft" className="font-medium">
                              <Sparkles aria-hidden="true" />
                              Custom
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              id={`btn-edit-${role.key}`}
                              size="sm"
                              variant="outline"
                              onClick={() => openEdit(role)}
                              disabled={roleCatalogReadOnly}
                              className="gap-1.5"
                              aria-label={`Edit ${role.label}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Edit</span>
                            </Button>
                            {!role.isSystem && (
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                onClick={() => setRoleToDelete(role)}
                                disabled={roleCatalogReadOnly}
                                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                aria-label={`Delete role ${role.label}`}
                                title={`Delete role ${role.label}`}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : (
          <div {...tabPanelProps('roles-catalog', 'permissions')}>
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-foreground">System Permissions</h2>
                <p className="text-sm text-muted-foreground">
                  The master list of permissions that roles can be given.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <div className="lg:col-span-1">
                  <form
                    className="space-y-4 rounded-xl border border-border bg-card p-5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      handleCreatePermission();
                    }}
                  >
                    <h3 className="text-sm font-semibold text-foreground">
                      {editingPermKey ? 'Edit permission' : 'Add new permission'}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Permission changes are saved on this device only. They don&apos;t change
                      server access rules.
                    </p>

                    <div className="space-y-1.5">
                      <Label htmlFor="perm-key">Permission Key *</Label>
                      <Input
                        id="perm-key"
                        value={newPermKey}
                        onChange={(e) =>
                          setNewPermKey(e.target.value.toLowerCase().replace(/\s+/g, '_'))
                        }
                        placeholder="e.g. view:custom_reports"
                        className="font-mono text-xs"
                        required
                        disabled={roleCatalogReadOnly || !!editingPermKey}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="perm-label">Display Label *</Label>
                      <Input
                        id="perm-label"
                        value={newPermLabel}
                        onChange={(e) => setNewPermLabel(e.target.value)}
                        placeholder="e.g. View Custom Reports"
                        required
                        disabled={roleCatalogReadOnly}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="perm-group">Group Name *</Label>
                      <Input
                        id="perm-group"
                        value={newPermGroup}
                        onChange={(e) => setNewPermGroup(e.target.value)}
                        placeholder="e.g. Reports & Analytics"
                        list="perm-group-options"
                        required
                        disabled={roleCatalogReadOnly}
                      />
                      <datalist id="perm-group-options">
                        {permissionGroups.map((g) => (
                          <option key={g.label} value={g.label} />
                        ))}
                      </datalist>
                    </div>

                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        disabled={
                          roleCatalogReadOnly || !newPermKey || !newPermLabel || !newPermGroup
                        }
                        className="w-full"
                      >
                        {editingPermKey ? 'Save Changes' : 'Add Permission'}
                      </Button>
                      {editingPermKey && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleCancelEditPermission}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="lg:col-span-2">
                  <Table>
                    <caption className="sr-only">System permissions</caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Key</TableHead>
                        <TableHead>Label</TableHead>
                        <TableHead className="hidden sm:table-cell">Group</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allPermissions.map((key) => {
                        const label = permissionLabels[key];
                        const group =
                          permissionGroups.find((g) => g.permissions.includes(key))?.label ||
                          'Custom';
                        const isCore = CORE_PERMISSIONS.includes(key);

                        return (
                          <TableRow key={key}>
                            <TableCell className="break-all font-mono text-xs">{key}</TableCell>
                            <TableCell className="text-sm font-medium">{label}</TableCell>
                            <TableCell className="hidden sm:table-cell">
                              <Badge variant="outline" className="font-normal">
                                {group}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              {isCore ? (
                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                  Core
                                </span>
                              ) : (
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    size="icon-sm"
                                    variant="ghost"
                                    onClick={() => handleEditPermission(key, label, group)}
                                    disabled={roleCatalogReadOnly}
                                    className="text-muted-foreground hover:bg-primary/10 hover:text-primary"
                                    aria-label={`Edit permission ${label ?? key}`}
                                    title="Edit permission"
                                  >
                                    <Pencil className="h-4 w-4" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    size="icon-sm"
                                    variant="ghost"
                                    onClick={() => setPermissionToDelete(key)}
                                    disabled={roleCatalogReadOnly}
                                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                    aria-label={`Delete permission ${label ?? key}`}
                                    title="Delete permission"
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  </Button>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          </div>
        )}

        <ConfirmDialog
          open={roleToDelete !== null}
          onOpenChange={(open) => {
            if (!open) setRoleToDelete(null);
          }}
          onConfirm={confirmDeleteRole}
          title={`Delete role "${roleToDelete?.label ?? ''}"?`}
          description="The role is removed from the role catalogue on this device. Users who already have this role keep it on the server."
          confirmText="Delete role"
        />

        <ConfirmDialog
          open={permissionToDelete !== null}
          onOpenChange={(open) => {
            if (!open) setPermissionToDelete(null);
          }}
          onConfirm={confirmDeletePermission}
          title={`Delete permission "${
            permissionToDelete ? (permissionLabels[permissionToDelete] ?? permissionToDelete) : ''
          }"?`}
          description={
            <>
              <span className="font-mono">{permissionToDelete}</span> will be removed from the
              permission list and from every role that has it, on this device.
            </>
          }
          confirmText="Delete permission"
        >
          {rolesUsingPermission.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                {rolesUsingPermission.length === 1
                  ? '1 role will lose this permission:'
                  : `${rolesUsingPermission.length} roles will lose this permission:`}
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {rolesUsingPermission.map((r) => (
                  <li key={r.id}>
                    <RoleChip label={r.label} color={r.color} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No role uses this permission.</p>
          )}
        </ConfirmDialog>
      </div>
    );
  }

  // ── Edit / Create View ─────────────────────────────────────────────────────

  const editingRole = editingId ? roles.find((r) => r.id === editingId) : null;
  const pageTitle = editingId
    ? `Edit role: ${editingRole?.label ?? form.label}`
    : 'Create New Role';

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb">
        <ol className="flex items-center gap-1.5 text-sm">
          <li>
            <Button
              variant="link"
              size="sm"
              onClick={() => setView('list')}
              className="h-auto gap-1 px-0 text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Roles
            </Button>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </li>
          <li aria-current="page" className="font-medium text-foreground">
            {editingId ? (editingRole?.label ?? form.label) : 'New role'}
          </li>
        </ol>
      </nav>

      <PageHeader
        title={pageTitle}
        description="Set the role's details, landing page and permissions."
        icon={ShieldCheck}
      />

      <LocalOnlyNotice />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Role info */}
        <div className="space-y-6">
          <section
            aria-labelledby="role-info-heading"
            className="space-y-4 rounded-xl border border-border bg-card p-5"
          >
            <h2 id="role-info-heading" className="text-sm font-semibold text-foreground">
              Role info
            </h2>

            <div className="space-y-1.5">
              <Label htmlFor="role-label">Role Name *</Label>
              <Input
                id="role-label"
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="e.g. Maintenance Supervisor"
                required
              />
            </div>

            {!editingId && (
              <div className="space-y-1.5">
                <Label htmlFor="role-key">Role Key (auto-generated if empty)</Label>
                <Input
                  id="role-key"
                  value={form.key}
                  onChange={(e) =>
                    setForm({ ...form, key: e.target.value.toLowerCase().replace(/\s+/g, '_') })
                  }
                  placeholder="maintenance_supervisor"
                  className="font-mono text-xs"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="role-desc">Description</Label>
              <Textarea
                id="role-desc"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe what this role can do..."
                rows={3}
                className="resize-none"
              />
            </div>

            {/* Post-Login Landing Page Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="role-landing-page">Post-Login Landing Page *</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {form.landingPage}
                </span>
              </div>
              <Select
                id="role-landing-page"
                aria-describedby="role-landing-help"
                value={form.landingPage}
                onChange={(e) => setForm({ ...form, landingPage: e.target.value })}
                className="w-full"
              >
                {AVAILABLE_LANDING_PAGES.map((page) => (
                  <option key={page.path} value={page.path}>
                    {page.label}
                  </option>
                ))}
              </Select>
              <p id="role-landing-help" className="text-xs text-muted-foreground">
                Users with this role land on this page after signing in. This setting is saved to
                the server.
              </p>
            </div>

            {/* Badge colour picker */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium leading-none">Badge colour</legend>
              <div className="flex flex-wrap gap-2 pt-2">
                {BADGE_COLOR_OPTIONS.map((opt) => {
                  const selected = form.color === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setForm({ ...form, color: opt.value })}
                      className={cn(
                        'inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition-shadow',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        readableHueClasses(opt.value),
                        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Preview */}
            <div className="space-y-2">
              <p className="text-sm font-medium leading-none">Preview</p>
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <RoleChip label={form.label || 'Role Name'} color={form.color} />
                  <span className="font-mono text-xs text-muted-foreground">
                    {form.key || 'role_key'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Default landing:{' '}
                  <strong className="text-foreground">
                    {getLandingPageLabel(form.landingPage)}
                  </strong>{' '}
                  ({form.landingPage})
                </p>
              </div>
            </div>

            {/* System role toggle */}
            {!editingRole?.isSystem && (
              <div className="flex items-center gap-2.5 pt-1">
                <Checkbox
                  id="role-system"
                  checked={form.isSystem}
                  onCheckedChange={(checked) => setForm({ ...form, isSystem: checked })}
                />
                <Label htmlFor="role-system" className="text-muted-foreground">
                  Protected (cannot be deleted)
                </Label>
              </div>
            )}
            {editingRole?.isSystem && (
              <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-2.5 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                This is a system role. You can edit permissions but cannot delete it.
              </div>
            )}
          </section>

          {/* Summary */}
          <section
            aria-labelledby="role-summary-heading"
            className="rounded-xl border border-border bg-card p-5"
          >
            <h2 id="role-summary-heading" className="mb-3 text-sm font-semibold text-foreground">
              Permission summary
            </h2>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Selected</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {form.permissions.length} / {allPermissions.length}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out"
                  style={{ width: `${permissionPercent(form.permissions.length)}%` }}
                />
              </div>
            </div>
          </section>

          {/* Save / Cancel */}
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => setView('list')}
              className="flex-1"
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              id="btn-save-role"
              onClick={() => void handleSave()}
              className="flex-1 gap-2"
              disabled={!form.label.trim()}
              loading={isSaving}
            >
              {!isSaving && <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
              {isSaving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Role'}
            </Button>
          </div>
        </div>

        {/* Right: Permission matrix */}
        <section aria-labelledby="permission-matrix-heading" className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="permission-matrix-heading" className="text-sm font-semibold text-foreground">
              Permission matrix
            </h2>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={selectAll}>
                Select all
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
                Clear all
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {permissionGroups.map((group, groupIndex) => {
              const groupSelected = group.permissions.filter((p) =>
                form.permissions.includes(p),
              ).length;
              const allGroupSelected =
                group.permissions.length > 0 && groupSelected === group.permissions.length;
              const groupState: boolean | 'mixed' = allGroupSelected
                ? true
                : groupSelected > 0
                  ? 'mixed'
                  : false;
              const groupId = `perm-group-${groupIndex}`;

              return (
                <fieldset
                  key={group.label}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  {/* Group header: a real checkbox with "mixed" for partial selection */}
                  <legend className="sr-only">{group.label}</legend>
                  <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Checkbox
                        id={groupId}
                        checked={groupState}
                        onCheckedChange={() => toggleGroupAll(group.permissions)}
                        aria-label={`All ${group.label} permissions`}
                      />
                      <label
                        htmlFor={groupId}
                        className="cursor-pointer text-sm font-semibold text-foreground"
                      >
                        {group.label}
                      </label>
                    </div>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {groupSelected}/{group.permissions.length}
                      <span className="sr-only"> selected</span>
                    </span>
                  </div>

                  {/* Permissions grid */}
                  <div className="grid grid-cols-1 gap-1.5 p-3 sm:grid-cols-2">
                    {group.permissions.map((perm) => {
                      const isSelected = form.permissions.includes(perm);
                      const permId = `perm-${perm.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
                      return (
                        <div
                          key={perm}
                          className={cn(
                            'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/50',
                            isSelected ? 'border-primary/20 bg-primary/5' : 'border-transparent',
                          )}
                        >
                          <Checkbox
                            id={permId}
                            checked={isSelected}
                            onCheckedChange={() => togglePermission(perm)}
                          />
                          <label
                            htmlFor={permId}
                            className="min-w-0 flex-1 cursor-pointer select-none"
                          >
                            <span className="block text-xs font-medium text-foreground">
                              {permissionLabels[perm]}
                            </span>
                            <span className="block break-all font-mono text-[11px] text-muted-foreground">
                              {perm}
                            </span>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
