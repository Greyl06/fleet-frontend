import React, { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Select } from '@/components/ui/select';
import { ListSkeleton } from '@/components/ui/skeleton';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { apiFetch } from '@/lib/api';
import { AlertTriangle, Building2, Check, Clock3, Inbox, RefreshCw, X } from 'lucide-react';

interface PendingSignup {
  id: string;
  name: string;
  email: string;
  department: string;
  requestedRole: string | null;
  createdAt: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  assignedRole: string | null;
  linkedUserId: string | null;
  reviewedAt: string | null;
}

type RequestStatus = 'pending' | 'approved' | 'rejected';

const REQUEST_STATUSES: Array<{ value: RequestStatus; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

interface SignupOptions {
  roles: Array<{ key: string; label: string }>;
}

export function SignupApprovalQueue() {
  const [requests, setRequests] = useState<PendingSignup[]>([]);
  const [requestStatus, setRequestStatus] = useState<RequestStatus>('pending');
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [approvalRoles, setApprovalRoles] = useState<SignupOptions['roles']>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  // A failed list load is shown as an error with Retry, never as "no requests".
  const [loadError, setLoadError] = useState('');
  const [pendingReject, setPendingReject] = useState<PendingSignup | null>(null);
  const { success: toastSuccess, error: toastError } = useToast();

  // The select shows this same fallback, so approving submits exactly what the admin sees.
  const selectedRole = (signup: PendingSignup) =>
    roles[signup.id] ?? signup.requestedRole ?? approvalRoles[0]?.key ?? '';

  useEffect(() => {
    void apiFetch('/api/auth/signup/options')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Unable to load role catalog.');
        setApprovalRoles((result as SignupOptions).roles);
      })
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : 'Unable to load role catalog.'),
      );
  }, []);

  const loadRequests = useCallback(async (status: RequestStatus) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await apiFetch(`/api/auth/signup/requests?status=${status}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Unable to load signup requests.');
      setRequests(result as PendingSignup[]);
    } catch (cause) {
      setRequests([]);
      setLoadError(cause instanceof Error ? cause.message : 'Unable to load signup requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests(requestStatus);
  }, [loadRequests, requestStatus]);

  const decide = async (signup: PendingSignup, approve: boolean) => {
    setBusyId(signup.id);
    setError('');
    try {
      const response = await apiFetch(
        approve
          ? `/api/auth/signup/requests/${encodeURIComponent(signup.id)}/approve`
          : `/api/auth/signup/requests/${encodeURIComponent(signup.id)}`,
        {
          method: approve ? 'POST' : 'DELETE',
          ...(approve
            ? {
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ role: selectedRole(signup) }),
              }
            : {}),
        },
      );
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? 'Unable to update signup request.');
      }
      toastSuccess(
        approve
          ? `${signup.name} approved and added to Users.`
          : `${signup.name}'s request rejected.`,
      );
      await loadRequests(requestStatus);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to update signup request.';
      setError(message);
      toastError(message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4" aria-labelledby="signup-approvals-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="signup-approvals-heading" className="text-lg font-semibold text-foreground">
            Signup approvals
          </h2>
          <p className="text-sm text-muted-foreground">
            Verified Fleet account requests awaiting a role assignment.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="Refresh signup requests"
          aria-label="Refresh signup requests"
          onClick={() => void loadRequests(requestStatus)}
          disabled={loading}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <TabList<RequestStatus>
        idBase="signup-status"
        label="Signup request statuses"
        variant="pill"
        value={requestStatus}
        onValueChange={setRequestStatus}
        items={REQUEST_STATUSES}
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div {...tabPanelProps('signup-status', requestStatus)}>
        {loading ? (
          <ListSkeleton rows={3} label="Loading signup requests…" />
        ) : loadError ? (
          <EmptyState
            tone="error"
            icon={AlertTriangle}
            title="Couldn't load signup requests"
            description={loadError}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadRequests(requestStatus)}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                Retry
              </Button>
            }
          />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={
              requestStatus === 'pending'
                ? 'No requests awaiting review'
                : `No ${requestStatus} signup requests`
            }
            description={
              requestStatus === 'pending'
                ? 'Verified account requests will appear here.'
                : 'Decisions will remain available here for review.'
            }
          />
        ) : (
          <div className="space-y-2">
            {requests.map((signup) => (
              <article
                key={signup.id}
                className="flex flex-col gap-4 rounded-lg border border-border bg-card/50 px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold text-foreground"
                  >
                    {signup.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0] ?? '')
                      .join('')
                      .toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{signup.name}</h3>
                      <Badge
                        variant={
                          signup.status === 'pending_approval'
                            ? 'warning-soft'
                            : signup.status === 'approved'
                              ? 'success-soft'
                              : 'destructive-soft'
                        }
                      >
                        {signup.status === 'pending_approval'
                          ? 'Pending'
                          : signup.status === 'approved'
                            ? 'Approved'
                            : 'Rejected'}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span>{signup.email}</span>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {signup.department}
                      </span>
                    </div>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                      {signup.status === 'pending_approval'
                        ? `Requested role: ${approvalRoles.find((role) => role.key === signup.requestedRole)?.label ?? signup.requestedRole ?? 'Not specified'}`
                        : signup.status === 'approved'
                          ? `Assigned role: ${approvalRoles.find((role) => role.key === signup.assignedRole)?.label ?? signup.assignedRole ?? 'Assigned'}`
                          : 'Request declined'}
                      {' · '}
                      {new Date(signup.reviewedAt ?? signup.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                {signup.status === 'pending_approval' && (
                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    <Select
                      aria-label={`Assign role to ${signup.name}`}
                      className="h-9 w-full sm:w-auto sm:min-w-48"
                      value={selectedRole(signup)}
                      onChange={(event) =>
                        setRoles((previous) => ({ ...previous, [signup.id]: event.target.value }))
                      }
                      disabled={busyId === signup.id || approvalRoles.length === 0}
                    >
                      {approvalRoles.map((role) => (
                        <option key={role.key} value={role.key}>
                          {role.label}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void decide(signup, true)}
                      loading={busyId === signup.id && pendingReject === null}
                      disabled={
                        busyId === signup.id || approvalRoles.length === 0 || !selectedRole(signup)
                      }
                      title="Approve and assign role"
                      aria-label={`Approve ${signup.name}`}
                    >
                      {busyId !== signup.id && (
                        <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      )}
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPendingReject(signup)}
                      disabled={busyId === signup.id}
                      title="Reject signup request"
                      aria-label={`Reject ${signup.name}`}
                    >
                      <X className="mr-1.5 h-4 w-4" aria-hidden="true" /> Reject
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingReject !== null}
        onOpenChange={(open) => {
          if (!open) setPendingReject(null);
        }}
        title="Reject signup request?"
        description={
          pendingReject
            ? `${pendingReject.name} (${pendingReject.email}) will not get a Fleet account. They would need to sign up again.`
            : undefined
        }
        confirmText="Reject request"
        variant="destructive"
        isLoading={pendingReject !== null && busyId === pendingReject.id}
        onConfirm={async () => {
          if (!pendingReject) return;
          await decide(pendingReject, false);
          setPendingReject(null);
        }}
      />
    </section>
  );
}
