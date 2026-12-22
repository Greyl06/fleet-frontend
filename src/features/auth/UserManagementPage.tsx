import React, { useCallback, useEffect, useState } from 'react';
import type { paths } from '@/api/generated-types';
import { useAuth, type User } from './AuthContext';
import { useRoles } from '@/features/roles/RolesContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { Dialog, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Pagination } from '@/components/ui/pagination';
import { apiFetch } from '@/lib/api';
import { readableHueClasses } from '@/lib/tones';
import { cn } from '@/lib/utils';
import {
  UserPlus,
  Pencil,
  Trash2,
  ShieldCheck,
  ShieldOff,
  Search,
  KeyRound,
  Eye,
  EyeOff,
  Users,
  UserCheck,
  AlertTriangle,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import { SignupApprovalQueue } from './SignupApprovalQueue';
import { FLEET_DEPARTMENTS } from './departments';
import { toBackendRole } from './backendRole';

type UserManagementView = 'users' | 'requests';

interface BackendUser {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  status: string;
  createdAt: string;
  hasLocalPassword: boolean;
}

const FRONTEND_ROLE_ALIASES: Record<string, string> = {
  admin: 'system_admin',
  fleet_team: 'fleet_manager',
  procurement: 'procurement_officer',
  finance: 'finance_manager',
};

function toFrontendUser(user: BackendUser): User {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: FRONTEND_ROLE_ALIASES[user.role] ?? user.role,
    department: user.department,
    avatarInitials: user.name
      .split(' ')
      .map((part) => part[0] ?? '')
      .join('')
      .toUpperCase()
      .slice(0, 2),
    createdAt: user.createdAt.slice(0, 10),
    isActive: user.status === 'active',
    hasLocalPassword: user.hasLocalPassword,
  };
}

interface UserFormData {
  name: string;
  email: string;
  role: string;
  department: string;
  password: string;
  isActive: boolean;
}

function StatTile({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className={cn('text-2xl font-bold tabular-nums', tone ?? 'text-foreground')}>{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

/** Show / hide toggle inside a password field. */
function RevealPasswordButton({
  shown,
  onToggle,
  label,
  disabled,
}: {
  shown: boolean;
  onToggle: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={shown}
      disabled={disabled}
      className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {shown ? (
        <EyeOff className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Eye className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}

const EMPTY_FORM: UserFormData = {
  name: '',
  email: '',
  role: '',
  department: 'Fleet Operations',
  password: '',
  isActive: true,
};

export function UserManagementPage() {
  const { currentUser, logout } = useAuth();
  const { roles } = useRoles();
  const { success: toastSuccess, error: toastError } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [activeView, setActiveView] = useState<UserManagementView>('users');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UserFormData>(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  // Errors from the add/edit dialog are shown inside the dialog, not behind it.
  const [formError, setFormError] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [passwordUser, setPasswordUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [showAdminNewPassword, setShowAdminNewPassword] = useState(false);
  const [showAdminConfirmPassword, setShowAdminConfirmPassword] = useState(false);
  const [showUserFormPassword, setShowUserFormPassword] = useState(false);

  function closePasswordDialog() {
    setPasswordUser(null);
    setNewPassword('');
    setPasswordConfirmation('');
    setPasswordError('');
    setShowAdminNewPassword(false);
    setShowAdminConfirmPassword(false);
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (!passwordUser || currentUser?.role !== 'system_admin' || passwordBusy) return;
    if (newPassword !== passwordConfirmation) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setPasswordBusy(true);
    setPasswordError('');
    try {
      const body: NonNullable<
        paths['/api/auth/local/password']['post']['requestBody']
      >['content']['application/json'] = { userId: passwordUser.id, password: newPassword };
      const response = await apiFetch('/api/auth/local/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? 'Unable to change password.');
      }
      toastSuccess(`Local password updated for ${passwordUser.name}.`);
      const changedSelf = passwordUser.id === currentUser.id;
      closePasswordDialog();
      if (changedSelf) logout();
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : 'Unable to change password.');
    } finally {
      setPasswordBusy(false);
    }
  }

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Reset page when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const filtered = users.filter((u) =>
    [u.name, u.email, u.role, u.department].some((v) =>
      v.toLowerCase().includes(search.toLowerCase()),
    ),
  );

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedUsers = React.useMemo(() => {
    return filtered.slice(startIndex, endIndex);
  }, [filtered, startIndex, endIndex]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError('');
    try {
      const response = await apiFetch('/api/users');
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Unable to load users.');
      setUsers((result as BackendUser[]).map(toFrontendUser));
    } catch (cause) {
      setUsersError(cause instanceof Error ? cause.message : 'Unable to load users.');
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openAddForm = () => {
    setForm({ ...EMPTY_FORM, role: roles[0]?.key || 'department_requester' });
    setEditingId(null);
    setShowUserFormPassword(false);
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (user: User) => {
    setForm({
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      password: '',
      isActive: user.isActive,
    });
    setEditingId(user.id);
    setFormError('');
    setShowForm(true);
  };

  const closeForm = () => {
    if (formBusy) return;
    setShowForm(false);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formBusy) return;
    setFormError('');
    setFormBusy(true);
    try {
      const payload = {
        name: form.name,
        email: form.email,
        role: toBackendRole(form.role),
        department: form.department,
        status: form.isActive ? 'active' : 'inactive',
      };
      const response = await apiFetch(
        editingId ? `/api/users/${encodeURIComponent(editingId)}` : '/api/users',
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const result = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(result?.error ?? 'Unable to save user.');

      if (!editingId) {
        const provision = await apiFetch('/api/auth/local/provision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: result.id, password: form.password }),
        });
        if (!provision.ok) {
          await apiFetch(`/api/users/${encodeURIComponent(result.id)}`, { method: 'DELETE' });
          const provisionError = await provision.json();
          throw new Error(provisionError.error ?? 'Unable to provision local credentials.');
        }
      }

      await loadUsers();
      toastSuccess(`User "${form.name}" ${editingId ? 'updated' : 'created'} successfully.`);
      setShowForm(false);
      setEditingId(null);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to save user.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleDelete = async () => {
    const user = userToDelete;
    if (!user || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const response = await apiFetch(`/api/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        toastError(`Unable to remove ${user.name}. Please try again.`);
        return;
      }
      setUserToDelete(null);
      await loadUsers();
      toastSuccess(`User "${user.name}" removed.`);
    } catch {
      toastError(`Unable to remove ${user.name}. Please try again.`);
    } finally {
      setDeleteBusy(false);
    }
  };

  const toggleActive = async (user: User) => {
    if (statusBusyId) return;
    setStatusBusyId(user.id);
    try {
      await updateActive(user);
    } catch {
      toastError(`Unable to update the account status for ${user.name}.`);
    } finally {
      setStatusBusyId(null);
    }
  };

  const updateActive = async (user: User) => {
    const response = await apiFetch(`/api/users/${encodeURIComponent(user.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: user.name,
        email: user.email,
        role: toBackendRole(user.role),
        department: user.department,
        status: user.isActive ? 'inactive' : 'active',
      }),
    });
    if (!response.ok) {
      toastError(`Unable to update the account status for ${user.name}.`);
      return;
    }
    await loadUsers();
    toastSuccess(`User "${user.name}" ${user.isActive ? 'deactivated' : 'activated'}.`);
  };

  const canReviewSignups = currentUser?.role === 'system_admin';
  const view: UserManagementView = canReviewSignups ? activeView : 'users';
  const hasSearch = search.trim().length > 0;

  const renderRoleChip = (user: User) => {
    const roleDef = roles.find((r) => r.key === user.role);
    return (
      <span
        className={cn(
          'inline-flex w-fit rounded-full border px-2.5 py-0.5 text-xs font-semibold',
          roleDef
            ? readableHueClasses(roleDef.color)
            : 'border-border bg-muted text-muted-foreground',
        )}
      >
        {roleDef?.label || user.role}
      </span>
    );
  };

  const renderTableBody = () => {
    if (usersLoading && users.length === 0) {
      return Array.from({ length: 5 }, (_, i) => (
        <TableRow key={`skeleton-${i}`} aria-hidden="true">
          <TableCell>
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-40" />
              </div>
            </div>
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-24 rounded-full" />
          </TableCell>
          <TableCell className="hidden md:table-cell">
            <Skeleton className="h-3.5 w-28" />
          </TableCell>
          <TableCell className="hidden md:table-cell">
            <Skeleton className="h-3.5 w-20" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-16" />
          </TableCell>
          <TableCell>
            <Skeleton className="ml-auto h-8 w-28" />
          </TableCell>
        </TableRow>
      ));
    }
    if (paginatedUsers.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={6} className="p-4">
            {usersError && users.length === 0 ? (
              <EmptyState
                tone="error"
                icon={AlertTriangle}
                title="Couldn't load users"
                description={usersError}
                action={
                  <Button variant="outline" size="sm" onClick={() => void loadUsers()}>
                    <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                    Retry
                  </Button>
                }
                className="border-0"
              />
            ) : hasSearch ? (
              <EmptyState
                icon={SearchX}
                title="No users match your search"
                description={`Nothing matches "${search.trim()}".`}
                action={
                  <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                    Clear search
                  </Button>
                }
                className="border-0"
              />
            ) : (
              <EmptyState
                icon={Users}
                title="No users yet"
                description="Add the first user, or approve a signup request."
                action={
                  <Button size="sm" onClick={openAddForm} className="gap-2">
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Add New User
                  </Button>
                }
                className="border-0"
              />
            )}
          </TableCell>
        </TableRow>
      );
    }
    return paginatedUsers.map((user) => {
      const isSelf = user.id === currentUser?.id;
      return (
        <TableRow key={user.id}>
          <TableCell>
            <div className="flex items-center gap-2.5">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="text-xs">{user.avatarInitials}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-medium text-foreground">{user.name}</p>
                  {isSelf && <Badge variant="primary-soft">You</Badge>}
                </div>
                <p className="break-all text-xs text-muted-foreground">{user.email}</p>
              </div>
            </div>
          </TableCell>
          <TableCell>{renderRoleChip(user)}</TableCell>
          <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
            {user.department}
          </TableCell>
          <TableCell className="hidden md:table-cell text-sm tabular-nums text-muted-foreground">
            {user.createdAt}
          </TableCell>
          <TableCell>
            <Badge variant={user.isActive ? 'success-soft' : 'neutral'}>
              {user.isActive ? 'Active' : 'Inactive'}
            </Badge>
          </TableCell>
          <TableCell className="text-right">
            <div className="flex items-center justify-end gap-1">
              {canReviewSignups && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Change local password for ${user.name}`}
                  title={
                    user.hasLocalPassword
                      ? 'Change Fleet-local password'
                      : 'No Fleet-local password; Microsoft or unprovisioned account'
                  }
                  disabled={!user.isActive || !user.hasLocalPassword}
                  onClick={() => {
                    closePasswordDialog();
                    setPasswordUser(user);
                  }}
                  className="text-muted-foreground hover:bg-primary/10 hover:text-primary"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`${user.isActive ? 'Deactivate' : 'Activate'} ${user.name}`}
                title={user.isActive ? 'Deactivate' : 'Activate'}
                onClick={() => void toggleActive(user)}
                disabled={isSelf || (statusBusyId !== null && statusBusyId !== user.id)}
                loading={statusBusyId === user.id}
                className="text-muted-foreground hover:text-foreground [&>svg:first-child]:mr-0"
              >
                {statusBusyId !== user.id &&
                  (user.isActive ? (
                    <ShieldOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  ))}
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Edit ${user.name}`}
                title="Edit"
                onClick={() => openEditForm(user)}
                className="text-muted-foreground hover:bg-primary/10 hover:text-primary"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Delete ${user.name}`}
                title="Delete"
                onClick={() => setUserToDelete(user)}
                disabled={isSelf}
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </TableCell>
        </TableRow>
      );
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        icon={Users}
        description={
          view === 'requests'
            ? 'Review verified signup requests and assign each person a role.'
            : 'Manage system users and their role-based access permissions.'
        }
        actions={
          view === 'users' ? (
            <Button id="btn-add-user" onClick={openAddForm} className="gap-2 shrink-0">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add New User
            </Button>
          ) : undefined
        }
      />

      {canReviewSignups && (
        <TabList<UserManagementView>
          idBase="user-management"
          label="User management sections"
          value={view}
          onValueChange={setActiveView}
          items={[
            { value: 'users', label: 'Users', icon: Users },
            { value: 'requests', label: 'Signup Requests', icon: UserCheck },
          ]}
        />
      )}

      {view === 'requests' ? (
        <div {...tabPanelProps('user-management', 'requests')}>
          <SignupApprovalQueue />
        </div>
      ) : (
        <div
          {...(canReviewSignups ? tabPanelProps('user-management', 'users') : {})}
          className="space-y-4 focus-visible:outline-none"
        >
          {/* Stats bar */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Total users" value={users.length} />
            <StatTile
              label="Active"
              value={users.filter((u) => u.isActive).length}
              tone="text-success"
            />
            <StatTile
              label="Inactive"
              value={users.filter((u) => !u.isActive).length}
              tone="text-muted-foreground"
            />
            <StatTile
              label="Roles in use"
              value={new Set(users.map((u) => u.role)).size}
              tone="text-primary"
            />
          </div>

          {usersError && users.length > 0 && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <span>{usersError}</span>
              <Button variant="outline" size="sm" onClick={() => void loadUsers()}>
                Retry
              </Button>
            </div>
          )}

          {/* Search */}
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="user-search"
              type="search"
              aria-label="Search users by name, email, role or department"
              placeholder="Search users..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Table */}
          <div>
            <Table aria-busy={usersLoading || undefined}>
              <caption className="sr-only">Users</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden md:table-cell">Department</TableHead>
                  <TableHead className="hidden md:table-cell">Created</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>{renderTableBody()}</TableBody>
            </Table>
            {usersLoading && users.length === 0 && (
              <p role="status" className="sr-only">
                Loading users…
              </p>
            )}
            {totalItems > 0 && (
              <div className="border-t border-border bg-card/60 px-3 py-1">
                <Pagination
                  currentPage={safeCurrentPage}
                  totalItems={totalItems}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(size) => {
                    setItemsPerPage(size);
                    setCurrentPage(1);
                  }}
                  itemsPerPageOptions={[10, 25, 50, 100]}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Change local password */}
      <Dialog
        open={Boolean(passwordUser) && canReviewSignups}
        onClose={() => {
          if (!passwordBusy) closePasswordDialog();
        }}
        closeOnBackdropClick={!passwordBusy}
        closeOnEscape={!passwordBusy}
        showCloseButton={!passwordBusy}
        className="max-w-md"
      >
        <DialogTitle className="mb-1 pr-8">Change Local Password</DialogTitle>
        <DialogDescription className="mb-4">{passwordUser?.name}</DialogDescription>
        <form
          aria-label="Change local password"
          onSubmit={(event) => void changePassword(event)}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="admin-new-password">New Password</Label>
            <div className="relative">
              <Input
                id="admin-new-password"
                type={showAdminNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={256}
                disabled={passwordBusy}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                aria-describedby="admin-new-password-hint"
                className="pr-10"
              />
              <RevealPasswordButton
                shown={showAdminNewPassword}
                onToggle={() => setShowAdminNewPassword(!showAdminNewPassword)}
                label="password"
                disabled={passwordBusy}
              />
            </div>
            <p id="admin-new-password-hint" className="text-xs text-muted-foreground">
              At least 12 characters.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="admin-confirm-password">Confirm Password</Label>
            <div className="relative">
              <Input
                id="admin-confirm-password"
                type={showAdminConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={256}
                disabled={passwordBusy}
                value={passwordConfirmation}
                onChange={(event) => setPasswordConfirmation(event.target.value)}
                aria-invalid={passwordError === 'Passwords do not match.' || undefined}
                aria-describedby={passwordError ? 'admin-password-error' : undefined}
                className="pr-10"
              />
              <RevealPasswordButton
                shown={showAdminConfirmPassword}
                onToggle={() => setShowAdminConfirmPassword(!showAdminConfirmPassword)}
                label="confirm password"
                disabled={passwordBusy}
              />
            </div>
          </div>
          {passwordError && (
            <p id="admin-password-error" role="alert" className="text-sm text-destructive">
              {passwordError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 border-t border-border/50 pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={passwordBusy}
              onClick={closePasswordDialog}
            >
              Cancel
            </Button>
            <Button type="submit" loading={passwordBusy}>
              {!passwordBusy && <KeyRound className="mr-2 h-4 w-4" aria-hidden="true" />}
              {passwordBusy ? 'Updating…' : 'Update Password'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add / edit user */}
      <Dialog
        open={view === 'users' && showForm}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
        closeOnBackdropClick={!formBusy}
        closeOnEscape={!formBusy}
        showCloseButton={!formBusy}
        className="max-w-md"
      >
        <DialogTitle className="mb-5 pr-8">{editingId ? 'Edit User' : 'Add New User'}</DialogTitle>

        <form onSubmit={handleSubmit} className="space-y-4" aria-busy={formBusy || undefined}>
          <div className="space-y-1.5">
            <Label htmlFor="user-name">Full name</Label>
            <Input
              id="user-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Juan Dela Cruz"
              autoComplete="off"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="user-email">Email address</Label>
            <Input
              id="user-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="juan@company.com"
              autoComplete="off"
              required
              disabled={!!editingId}
              aria-describedby={editingId ? 'user-email-hint' : undefined}
            />
            {editingId && (
              <p id="user-email-hint" className="text-xs text-muted-foreground">
                Email cannot be changed after creation.
              </p>
            )}
          </div>

          {!editingId && (
            <div className="space-y-1.5">
              <Label htmlFor="user-password">Temporary password</Label>
              <div className="relative">
                <Input
                  id="user-password"
                  type={showUserFormPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="At least 12 characters"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  aria-describedby="user-password-hint"
                  className="pr-10"
                />
                <RevealPasswordButton
                  shown={showUserFormPassword}
                  onToggle={() => setShowUserFormPassword(!showUserFormPassword)}
                  label="temporary password"
                />
              </div>
              <p id="user-password-hint" className="text-xs text-muted-foreground">
                At least 12 characters. Share it with the user securely.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="user-role">Role</Label>
            <Select
              id="user-role"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {roles.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="user-department">Department</Label>
            <Select
              id="user-department"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            >
              {FLEET_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-center gap-2.5">
            <Checkbox
              id="user-active"
              checked={form.isActive}
              onCheckedChange={(checked) => setForm({ ...form, isActive: checked })}
            />
            <Label htmlFor="user-active">Account is active</Label>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 border-t border-border/50 pt-4 sm:flex-row sm:gap-3 [&>button]:w-full [&>button]:flex-1 [&>button]:sm:w-auto">
            <Button type="button" variant="outline" onClick={closeForm} disabled={formBusy}>
              Cancel
            </Button>
            <Button type="submit" loading={formBusy}>
              {formBusy ? 'Saving…' : editingId ? 'Save Changes' : 'Create User'}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={userToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleteBusy) setUserToDelete(null);
        }}
        onConfirm={handleDelete}
        isLoading={deleteBusy}
        title={`Delete ${userToDelete?.name ?? 'user'}?`}
        description={
          userToDelete
            ? `${userToDelete.name} (${userToDelete.email}) will lose access to Fleet. This can't be undone.`
            : undefined
        }
        confirmText="Delete user"
      />
    </div>
  );
}
