import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Pencil,
  Printer,
  RefreshCw,
  User,
  AlertTriangle,
  Eye,
  Layers,
  X,
  ArrowRight,
  MessageSquare,
  RotateCcw,
  XCircle,
  Truck,
  Sparkles,
  ShieldCheck,
  Clock,
  FileText,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/toast';
import { FormRenderer } from './FormRenderer';
import { FormPrintView, formatPrintableFieldValue } from './FormPrintView';
import {
  VehicleAvailabilityPanel,
  LinkedTripTicketPanel,
  LinkedPrReadinessPanel,
} from './TSRFIntegrationPanels';
import type { FormField, FormValues } from './types';
import type {
  SubmissionDetail,
  SubmissionEvent,
  SubmissionTransition,
} from './TSRFSubmissionTracker';
import { displayResponsibility, displayStatus, getStatusBadgeStyle } from './submissionStatus';

export function WorkflowActions({
  transitions,
  onTransition,
}: {
  transitions: SubmissionTransition[];
  onTransition: (transition: SubmissionTransition, comment: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<SubmissionTransition | null>(null);
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (transitions.length === 0) return null;

  const submitAction = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || pending || (selected.reasonRequired && !comment.trim())) return;
    setPending(true);
    setActionError(null);
    try {
      await onTransition(selected, comment.trim());
      setSelected(null);
      setComment('');
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Unable to update the request.');
    } finally {
      setPending(false);
    }
  };

  const getTransitionStyle = (cat: string) => {
    const s = cat.toLowerCase();
    if (s === 'approved' || s === 'completed') {
      return {
        variant: 'success' as const,
        className: 'font-semibold',
        icon: CheckCircle2,
        modalIconBg: 'bg-success/10 text-success',
        confirmVariant: 'success' as const,
        confirmClass: '',
        presets: [
          'Approved as requested',
          'Route, schedule, and passenger manifest verified',
          'Fleet unit and driver allocation authorized',
        ],
      };
    }
    if (s === 'returned') {
      return {
        variant: 'outline' as const,
        className:
          'border-warning/40 text-warning bg-warning/10 hover:bg-warning/20 hover:text-warning font-semibold',
        icon: RotateCcw,
        modalIconBg: 'bg-warning/10 text-warning',
        confirmVariant: 'warning' as const,
        confirmClass: '',
        presets: [
          'Please complete and clarify the passenger list',
          'Please provide specific destination route and intermediate stops',
          'Departure time conflict - please revise call time',
        ],
      };
    }
    if (s === 'rejected' || s === 'cancelled') {
      return {
        variant: 'outline' as const,
        className:
          'border-destructive/40 text-destructive bg-destructive/10 hover:bg-destructive/20 hover:text-destructive font-semibold',
        icon: XCircle,
        modalIconBg: 'bg-destructive/10 text-destructive',
        confirmVariant: 'destructive' as const,
        confirmClass: '',
        presets: [
          'No available fleet vehicles for requested timeslot',
          'Request falls outside standard operating logistics policy',
          'Insufficient lead time for vehicle preparation',
        ],
      };
    }
    if (s === 'in_progress' || s === 'dispatched') {
      return {
        variant: 'default' as const,
        className: 'bg-info text-info-foreground hover:bg-info/90 font-semibold',
        icon: Truck,
        modalIconBg: 'bg-info/10 text-info',
        confirmVariant: 'default' as const,
        confirmClass: 'bg-info text-info-foreground hover:bg-info/90',
        presets: [
          'Vehicle dispatched and en route to pickup location',
          'Trip initiated as scheduled',
        ],
      };
    }
    return {
      variant: 'default' as const,
      className: 'font-semibold',
      icon: ArrowRight,
      modalIconBg: 'bg-primary/10 text-primary',
      confirmVariant: 'default' as const,
      confirmClass: '',
      presets: ['Endorsed and moving to next stage', 'Requirements verified, forwarding request'],
    };
  };

  const activeStyle = selected ? getTransitionStyle(selected.statusCategory) : null;
  const ActiveIcon = activeStyle?.icon || ArrowRight;

  return (
    <section className="border-t border-border/50 pt-3.5 space-y-3" aria-label="Workflow actions">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Actions
        </h3>
        <span className="text-xs font-medium tabular-nums text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-full">
          {transitions.length} Available
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {transitions.map((transition) => {
          const style = getTransitionStyle(transition.statusCategory);
          const Icon = style.icon;
          return (
            <Button
              key={transition.toStage}
              type="button"
              variant={style.variant}
              size="sm"
              disabled={pending}
              className={`gap-1.5 text-xs whitespace-normal h-auto min-h-9 px-3 py-1.5 ${style.className}`}
              onClick={() => {
                setSelected(transition);
                setComment('');
                setActionError(null);
              }}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {transition.reasonRequired && (
                <span
                  className="rounded bg-black/15 dark:bg-white/15 px-1.5 text-xs font-medium"
                  title="A reason is required"
                >
                  Reason
                </span>
              )}
              {transition.label}
            </Button>
          );
        })}
      </div>

      {selected && (
        <Dialog open={true} onOpenChange={(open) => !open && !pending && setSelected(null)}>
          <form onSubmit={(event) => void submitAction(event)} className="space-y-4">
            <DialogHeader>
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl shrink-0 ${activeStyle?.modalIconBg}`}>
                  <ActiveIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <DialogTitle>Confirm: {selected.label}</DialogTitle>
                  <DialogDescription>
                    Execute workflow transition and update dispatch queue.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="workflow-decision-comment"
                  className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>
                    {selected.reasonRequired
                      ? 'Reason / Explanation (Required)'
                      : 'Comments / Remarks (Optional)'}
                  </span>
                </label>
                {selected.reasonRequired ? (
                  <Badge variant="destructive-soft" className="text-xs">
                    Mandatory
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">Optional</span>
                )}
              </div>

              {activeStyle?.presets && activeStyle.presets.length > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  <p id="workflow-decision-templates" className="text-xs font-medium text-muted-foreground">
                    Quick templates
                  </p>
                  <div
                    role="group"
                    aria-labelledby="workflow-decision-templates"
                    className="flex flex-wrap gap-1.5"
                  >
                    {activeStyle.presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setComment(preset)}
                        className="min-h-8 text-xs rounded-lg border border-border/70 bg-background/80 hover:bg-muted hover:border-primary/50 px-2.5 py-1 text-muted-foreground hover:text-foreground text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Textarea
                id="workflow-decision-comment"
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                required={selected.reasonRequired}
                disabled={pending}
                rows={3}
                placeholder={
                  selected.reasonRequired
                    ? 'Provide specific justification for this action…'
                    : 'Add optional notes for the audit trail…'
                }
                aria-describedby="workflow-decision-count"
                className="resize-y min-h-[80px] text-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground pt-0.5">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-primary" aria-hidden="true" />
                  Recorded in permanent audit log
                </span>
                <span id="workflow-decision-count" className="tabular-nums">
                  {comment.length} characters
                </span>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => setSelected(null)}
                className="gap-1.5 text-xs"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                variant={activeStyle?.confirmVariant ?? 'default'}
                loading={pending}
                disabled={selected.reasonRequired && !comment.trim()}
                className={cn('gap-1.5 text-xs font-semibold', activeStyle?.confirmClass)}
              >
                {pending ? (
                  <span>Processing…</span>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Confirm {selected.label}</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </Dialog>
      )}
    </section>
  );
}

function isFormValues(value: unknown): value is FormValues {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasMeaningfulValue(field: FormField, value: unknown): boolean {
  if (field.type === 'notice' || field.type === 'heading') return false;
  if (value === undefined || value === null || value === '') return false;
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === 'object') {
    return Object.keys(value).length > 0;
  }
  return true;
}

async function apiErrorMessage(response: Response, fallback: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (!isFormValues(body)) return fallback;
  if (typeof body.error === 'string') return body.error;
  if (Array.isArray(body.details)) {
    const details = body.details.reduce<string[]>((messages, item) => {
      if (typeof item === 'string') messages.push(item);
      return messages;
    }, []);
    if (details.length > 0) return details.join(' ');
  }
  return fallback;
}

export function TSRFDetailView({ id: propId }: { id?: string }) {
  const params = useParams<{ id: string; formKey?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentUser } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const submissionId = propId || params.id;
  const formKey = params.formKey ?? 'tsrf';
  const registerPath =
    formKey === 'tsrf' ? '/tsrf' : `/forms/${encodeURIComponent(formKey)}/submissions`;
  const backParams = new URLSearchParams(searchParams);
  backParams.delete('edit');
  const backUrl = `${registerPath}?${backParams}`;

  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [events, setEvents] = useState<SubmissionEvent[]>([]);
  // A failed audit-trail request must not read as "no history".
  const [eventsError, setEventsError] = useState(false);
  const [eventsReloading, setEventsReloading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const loadData = async () => {
    if (!submissionId) return;
    setLoading(true);
    setError(null);
    try {
      const [detailRes, eventsRes] = await Promise.all([
        apiFetch(
          `/api/forms/submissions/${encodeURIComponent(submissionId)}?formKey=${encodeURIComponent(formKey)}`,
        ),
        apiFetch(`/api/forms/submissions/${encodeURIComponent(submissionId)}/events`),
      ]);

      if (!detailRes.ok) throw new Error('Unable to find TSRF request details.');
      const detailJson = (await detailRes.json()) as SubmissionDetail;
      const eventsJson = eventsRes.ok ? ((await eventsRes.json()) as SubmissionEvent[]) : [];

      setDetail(detailJson);
      setEvents(eventsJson);
      setEventsError(!eventsRes.ok);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load TSRF submission.');
    } finally {
      setLoading(false);
    }
  };

  const reloadEvents = async () => {
    if (!submissionId) return;
    setEventsReloading(true);
    try {
      const response = await apiFetch(
        `/api/forms/submissions/${encodeURIComponent(submissionId)}/events`,
      );
      if (!response.ok) throw new Error('Unable to load activity history.');
      setEvents((await response.json()) as SubmissionEvent[]);
      setEventsError(false);
    } catch {
      setEventsError(true);
    } finally {
      setEventsReloading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [submissionId, formKey, currentUser?.id]);

  const isReturned = detail?.status === 'returned' || detail?.stage === 'returned';
  const isOwner = Boolean(
    detail?.createdById && currentUser?.id && detail.createdById === currentUser.id,
  );
  const isAdmin = currentUser?.role === 'system_admin' || currentUser?.role === 'admin';
  const resubmitStage = detail?.resubmitStage ?? 'submitted';
  // Only the requester who owns it (or an admin) may revise a returned request;
  // the role alone is not enough, and ?edit=true grants nothing by itself.
  const canEditReturned = Boolean(detail && isReturned && (isOwner || isAdmin) && resubmitStage);

  useEffect(() => {
    if (canEditReturned) {
      setEditing(true);
    }
  }, [canEditReturned]);

  // The banner quotes the comment from the event that put the request in its current state,
  // so a returned request shows the return reason, not an older rejection or a generic line.
  const latestRejectionEvent = useMemo(() => {
    const newestFirst = [...events].reverse();
    // Workflow stage IDs are admin-defined, so prefer the event that entered the current stage.
    const enteredCurrentStage = detail?.stage
      ? newestFirst.find((e) => e.toStage === detail.stage)
      : undefined;
    if (enteredCurrentStage) return enteredCurrentStage;
    const keywords = isReturned
      ? ['return']
      : detail?.status === 'cancelled'
        ? ['cancel']
        : ['reject', 'cancel'];
    return newestFirst.find((e) => {
      const to = (e.toStage || '').toLowerCase();
      const act = (e.action || '').toLowerCase();
      return keywords.some((keyword) => to.includes(keyword) || act.includes(keyword));
    });
  }, [events, isReturned, detail?.status, detail?.stage]);

  const resubmitReturnedRequest = async (changes: FormValues) => {
    if (!detail?.resubmitStage) throw new Error('This request cannot be resubmitted.');
    try {
      if (Object.keys(changes).length > 0) {
        const editResponse = await apiFetch(
          `/api/forms/submissions/${encodeURIComponent(detail.id)}/data`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: changes }),
          },
        );
        if (!editResponse.ok)
          throw new Error(await apiErrorMessage(editResponse, 'Unable to save request changes.'));
      }

      const transitionResponse = await apiFetch(
        `/api/forms/submissions/${encodeURIComponent(detail.id)}/transition`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toStage: detail.resubmitStage }),
        },
      );
      if (!transitionResponse.ok) {
        const message = await apiErrorMessage(
          transitionResponse,
          'Unable to resubmit the request.',
        );
        // The edits are stored; reload so a retry only needs to resend the resubmission.
        await loadData();
        throw new Error(
          `Your changes were saved, but the request was not resubmitted: ${message} Press Resubmit to try again.`,
        );
      }

      toastSuccess(`Request ${detail.submissionNumber} resubmitted successfully.`);
      setEditing(false);
      navigate(`${registerPath}/${detail.id}?${backParams}`, { replace: true });
      await loadData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to resubmit request.';
      toastError(message);
      throw err;
    }
  };

  const transitionRequest = async (transition: SubmissionTransition, comment: string) => {
    if (!detail) return;
    try {
      const response = await apiFetch(
        `/api/forms/submissions/${encodeURIComponent(detail.id)}/transition`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toStage: transition.toStage, comment }),
        },
      );
      if (!response.ok)
        throw new Error(await apiErrorMessage(response, 'Unable to update the request.'));

      const cat = (transition.statusCategory || '').toLowerCase();
      const lbl = (transition.label || '').toLowerCase();
      if (cat === 'rejected' || lbl.includes('reject')) {
        toastSuccess(`Request ${detail.submissionNumber} has been rejected.`);
      } else if (cat === 'approved' || lbl.includes('approv')) {
        toastSuccess(`Request ${detail.submissionNumber} has been approved.`);
      } else if (cat === 'returned' || lbl.includes('return')) {
        toastSuccess(`Request ${detail.submissionNumber} returned for revision.`);
      } else if (cat === 'cancelled' || lbl.includes('cancel')) {
        toastSuccess(`Request ${detail.submissionNumber} has been cancelled.`);
      } else {
        toastSuccess(`Request ${detail.submissionNumber} updated: ${transition.label}.`);
      }

      await loadData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update the request.';
      toastError(message);
      throw err;
    }
  };

  // Filter out unwanted sections (like intake-notice / TSRF Intake) and sections with no filled data
  const filteredSections = useMemo(() => {
    if (!detail?.formSchema?.sections) return [];

    return detail.formSchema.sections
      .filter((sec) => {
        // Skip intake notice and static headers that have no operational values
        if (sec.id === 'intake-notice') return false;
        const titleLower = (sec.title || '').toLowerCase();
        if (titleLower === 'tsrf intake' || titleLower === 'intake notice') return false;

        // Check if section contains at least one field with a meaningful filled value
        const hasValidFields = sec.fields.some((field) =>
          hasMeaningfulValue(field, detail.data[field.key]),
        );
        return hasValidFields;
      })
      .map((sec) => ({
        ...sec,
        fields: sec.fields.filter((field) => hasMeaningfulValue(field, detail.data[field.key])),
      }));
  }, [detail]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <span className="sr-only" role="status">
          Loading request details…
        </span>
        <div className="flex items-center gap-3 border-b border-border/50 pb-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(backUrl)}
            className="gap-2 text-xs font-medium"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Requests
          </Button>
          <div className="space-y-2">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-7 w-56" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {[0, 1].map((card) => (
              <Card key={card} className="border-border/70 p-5 space-y-4">
                <Skeleton className="h-4 w-40" />
                <div className="grid gap-3.5 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((cell) => (
                    <Skeleton key={cell} className="h-14" />
                  ))}
                </div>
              </Card>
            ))}
          </div>
          <div className="space-y-4 lg:col-span-4">
            <Card className="border-border/70 p-4 space-y-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-9 w-32" />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(backUrl)}
            className="gap-2 text-xs font-medium"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Requests
          </Button>
        </div>
        <EmptyState
          tone="error"
          icon={AlertTriangle}
          title="This request couldn't be loaded"
          description={error || 'TSRF request not found.'}
          action={
            <Button variant="outline" size="sm" className="text-xs" onClick={() => void loadData()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const createdDate = new Date(detail.createdAt);

  return (
    <>
      {/* ─── Screen View (Hidden when printing) ─── */}
      <div className="space-y-6 print:hidden">
        {/* Top Header with Back Button and Print Action */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border/50 pb-4">
          <div className="flex min-w-0 items-start sm:items-center gap-3">
            {/* Prominent Back Button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate(backUrl)}
              className="gap-1.5 text-xs font-medium shadow-xs shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>TSRF Logistics</span>
                <span aria-hidden="true">/</span>
                <span>
                  {detail.formName} (v{detail.version})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground font-mono break-all">
                  {detail.submissionNumber}
                </h1>
                <Badge
                  variant="outline"
                  className={`font-medium capitalize ${getStatusBadgeStyle(detail.status)}`}
                >
                  {displayStatus(detail.status)}
                </Badge>
                {detail.isLate ? (
                  <Badge variant="destructive-soft" className="gap-1 text-xs">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Late Intake
                  </Badge>
                ) : (
                  <Badge variant="success-soft" className="gap-1 text-xs">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> On Time SLA
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2 text-xs"
              onClick={() => void loadData()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
            </Button>

            {/* Print Action */}
            <Button
              type="button"
              size="sm"
              className="gap-2 text-xs font-medium"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print TSRF Document
            </Button>
          </div>
        </div>

        {/* Status notices are static page context, so they are not live regions. */}
        {canEditReturned && (
          <StatusBanner
            tone="warning"
            icon={RotateCcw}
            title="Returned for revision:"
            message={
              latestRejectionEvent?.comment ? (
                <>
                  &ldquo;{latestRejectionEvent.comment}&rdquo;
                  {latestRejectionEvent.actorName && (
                    <span className="font-medium ml-1">— {latestRejectionEvent.actorName}</span>
                  )}
                </>
              ) : (
                'Update editable fields and resubmit for approval.'
              )
            }
            trailing={
              <Button
                type="button"
                size="sm"
                variant={editing ? 'outline' : 'warning'}
                className="h-9 px-3 gap-1.5 text-xs font-semibold shrink-0 self-start sm:self-auto"
                onClick={() => setEditing((prev) => !prev)}
              >
                {editing ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{editing ? 'View Summary Card' : 'Edit & Resubmit'}</span>
              </Button>
            }
          />
        )}

        {!canEditReturned && isReturned && (
          <StatusBanner
            tone="warning"
            icon={RotateCcw}
            title="Returned to requester:"
            message={
              <>
                {latestRejectionEvent?.comment ? (
                  <>
                    &ldquo;{latestRejectionEvent.comment}&rdquo;
                    {latestRejectionEvent.actorName && (
                      <span className="font-medium ml-1">— {latestRejectionEvent.actorName}</span>
                    )}
                  </>
                ) : (
                  'Awaiting requester revision and resubmission.'
                )}
                <span className="text-muted-foreground ml-1">
                  (Editable fields are unlocked for {detail.createdByName || 'the requester'})
                </span>
              </>
            }
            trailing={
              <Badge variant="warning-soft" className="text-xs font-semibold shrink-0">
                Awaiting Revision
              </Badge>
            }
          />
        )}

        {detail.status === 'rejected' && (
          <StatusBanner
            tone="danger"
            icon={XCircle}
            title="Request rejected:"
            message={
              latestRejectionEvent?.comment ? (
                <>
                  &ldquo;{latestRejectionEvent.comment}&rdquo;
                  {latestRejectionEvent.actorName && (
                    <span className="font-medium ml-1">— {latestRejectionEvent.actorName}</span>
                  )}
                </>
              ) : (
                'This request was rejected and will not proceed to dispatch.'
              )
            }
            trailing={
              <Badge variant="destructive-soft" className="text-xs font-semibold shrink-0">
                Closed
              </Badge>
            }
          />
        )}

        {detail.status === 'cancelled' && (
          <StatusBanner
            tone="neutral"
            icon={XCircle}
            title="Request cancelled:"
            message={
              latestRejectionEvent?.comment ? (
                <>&ldquo;{latestRejectionEvent.comment}&rdquo;</>
              ) : (
                'Cancelled by requester and no longer active.'
              )
            }
            trailing={
              <Badge variant="outline" className="text-xs font-semibold shrink-0">
                Cancelled
              </Badge>
            }
          />
        )}

        {/* ─── Two-Column Executive Grid ─── */}
        {editing && canEditReturned ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Edit Returned Request</h2>
                <p className="text-xs text-muted-foreground">
                  Update permitted fields, then resubmit this request.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => {
                  setEditing(false);
                  navigate(`${registerPath}/${detail.id}?${backParams}`, { replace: true });
                }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
              </Button>
            </div>
            <FormRenderer
              definition={detail.formSchema}
              initialValues={detail.data}
              fieldAccess={detail.fieldAccess}
              submitChangedFieldsOnly
              submitLabel="Resubmit Request"
              onSubmit={resubmitReturnedRequest}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
            {/* Left Column: Meaningful Form Data (8 cols) */}
            <div className="space-y-6 lg:col-span-8 lg:row-span-2 lg:row-start-1">
              {detail.visibility === 'partially_restricted' && (
                <p className="text-sm text-muted-foreground">
                  Some request fields are restricted at this stage.
                </p>
              )}
              {filteredSections.length === 0 ? (
                <Card className="border-border/70 p-8 text-center shadow-xs">
                  <div className="mx-auto flex max-w-sm flex-col items-center justify-center space-y-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground border border-border/60">
                      {detail.visibility === 'restricted' ? (
                        <ShieldAlert className="h-5 w-5 text-warning" aria-hidden="true" />
                      ) : (
                        <FileText className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {detail.visibility === 'restricted'
                        ? 'Stage Details Restricted'
                        : 'No Request Data'}
                    </h2>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {detail.visibility === 'restricted'
                        ? 'Form submission details are restricted for this stage based on access permissions.'
                        : 'No request fields or responses have been recorded.'}
                    </p>
                  </div>
                </Card>
              ) : (
                filteredSections.map((section) => (
                  <Card key={section.id} className="border-border/70 shadow-xs overflow-hidden">
                    <div className="border-b border-border/50 bg-muted/20 px-5 py-3.5">
                      <h2 className="text-sm font-semibold text-foreground">{section.title}</h2>
                      {section.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {section.description}
                        </p>
                      )}
                    </div>
                    <CardContent className="p-5">
                      <div className="grid gap-3.5 sm:grid-cols-2">
                        {section.fields.map((field) => {
                          if (field.type === 'heading') {
                            return (
                              <div
                                key={field.id}
                                className="col-span-full pt-2 pb-1 border-b border-border/60"
                              >
                                <h3 className="text-xs font-semibold text-foreground">
                                  {field.label}
                                </h3>
                                {field.content && (
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {field.content}
                                  </p>
                                )}
                              </div>
                            );
                          }
                          if (field.type === 'notice') {
                            return null;
                          }
                          const value = detail.data[field.key];

                          if (field.type === 'repeater') {
                            const rows = Array.isArray(value) ? value.filter(isFormValues) : [];
                            const rowFields = field.rowFields ?? [];

                            return (
                              <div
                                key={field.id}
                                className="col-span-full space-y-2 rounded-lg border border-border/70 bg-card p-3.5"
                              >
                                <div className="flex items-center justify-between">
                                  <h3 className="text-xs font-medium text-muted-foreground">
                                    {field.label}
                                  </h3>
                                  <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
                                    {rows.length} {rows.length === 1 ? 'Entry' : 'Entries'}
                                  </span>
                                </div>

                                {rows.length > 0 ? (
                                  <div className="overflow-x-auto rounded-md border border-border/50">
                                    <table className="w-full min-w-[420px] text-left text-xs">
                                      <thead className="bg-muted/50 text-muted-foreground">
                                        <tr>
                                          {rowFields.map((rf) => (
                                            <th
                                              key={rf.key}
                                              scope="col"
                                              className="px-3 py-2 font-medium"
                                            >
                                              {rf.label}
                                            </th>
                                          ))}
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-border/50 bg-background/50">
                                        {rows.map((row, rIdx) => (
                                          <tr key={rIdx} className="hover:bg-muted/30">
                                            {rowFields.map((rf) => (
                                              <td
                                                key={rf.key}
                                                className="px-3 py-2 align-top font-medium"
                                              >
                                                {formatPrintableFieldValue(
                                                  rf,
                                                  row[rf.key],
                                                  `${field.key}[${rIdx}].${rf.key}`,
                                                  detail.labelSnapshots,
                                                ).trim() || '—'}
                                              </td>
                                            ))}
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <p className="text-xs text-muted-foreground">
                                    No entries recorded
                                  </p>
                                )}
                              </div>
                            );
                          }

                          const formatted = formatPrintableFieldValue(
                            field,
                            value,
                            field.key,
                            detail.labelSnapshots,
                          ).trim();

                          return (
                            <div
                              key={field.id}
                              className="rounded-lg border border-border/50 bg-muted/20 p-3"
                            >
                              <p className="text-xs font-medium text-muted-foreground">
                                {field.label}
                              </p>
                              <p className="mt-1 text-sm font-medium text-foreground break-words">
                                {formatted || '—'}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>

            {/* Right column: on phones the status + workflow actions come first so approvers
                don't scroll past the whole request to act. */}
              <Card className="order-first border-border/70 shadow-xs lg:order-none lg:col-span-4 lg:col-start-9 lg:row-start-1">
                <div className="border-b border-border/50 bg-muted/20 px-4 py-3">
                  <h2 className="text-sm font-semibold text-foreground">Dispatch Status</h2>
                </div>
                <CardContent className="p-4 space-y-3.5 text-xs">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Active stage</p>
                    <div className="mt-1 flex items-center gap-1.5 font-semibold text-foreground">
                      <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>{displayStatus(detail.stage)}</span>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Assigned queue / officer</p>
                    <div className="mt-1 flex items-center gap-1.5 text-foreground">
                      <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <span>{displayResponsibility(detail)}</span>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Submitted</p>
                    <div className="mt-1 flex items-center gap-1.5 text-foreground">
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <time dateTime={detail.createdAt} className="tabular-nums">
                        {formatEventTime(createdDate)}
                      </time>
                    </div>
                  </div>
                  <WorkflowActions
                    transitions={(detail.availableTransitions ?? []).filter(
                      (transition) =>
                        !canEditReturned || transition.toStage !== detail.resubmitStage,
                    )}
                    onTransition={transitionRequest}
                  />
                </CardContent>
              </Card>

              {/* Workflow Event Timeline */}
              <div className="space-y-6 lg:col-span-4 lg:col-start-9 lg:row-start-2">
                {(detail.stage === 'fleet_pre_plotting' ||
                  detail.stage === 'dispatch_assignment') &&
                  typeof detail.data.departureDate === 'string' && (
                    <VehicleAvailabilityPanel
                      formKey={formKey}
                      submissionId={detail.id}
                      departureDate={detail.data.departureDate}
                      assignedVehicleId={
                        typeof detail.data.assignedVehicleId === 'string'
                          ? detail.data.assignedVehicleId
                          : undefined
                      }
                    />
                  )}
                <LinkedTripTicketPanel
                  submissionId={detail.id}
                  submissionStatus={detail.status}
                  defaultDispatchMode={
                    detail.data.dispatchMode === 'outside_dispatch'
                      ? 'outside_dispatch'
                      : 'mmg_dispatch'
                  }
                />
                <LinkedPrReadinessPanel
                  submissionId={detail.id}
                  submissionStatus={detail.status}
                  reloadKey={detail.stage}
                />
              <Card className="border-border/70 shadow-xs">
                <div className="border-b border-border/50 bg-muted/20 px-4 py-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">
                    Audit Trail <span className="tabular-nums">({events.length})</span>
                  </h2>
                </div>
                <CardContent className="p-4">
                  {eventsError ? (
                    <div role="alert" className="space-y-2 py-2 text-center">
                      <p className="text-xs text-destructive">
                        Activity history couldn&apos;t be loaded.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        loading={eventsReloading}
                        onClick={() => void reloadEvents()}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : events.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      No activity history recorded yet.
                    </p>
                  ) : (
                    <ol className="relative space-y-5 pl-5 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-[2px] before:bg-border">
                      {events.map((event, idx) => {
                        const toStageLower = (event.toStage || '').toLowerCase();
                        const actionLower = (event.action || '').toLowerCase();
                        const isApproved =
                          toStageLower.includes('approv') ||
                          actionLower.includes('approv') ||
                          toStageLower.includes('complet');
                        const isReturned =
                          toStageLower.includes('returned') || actionLower.includes('returned');
                        const isRejected =
                          toStageLower.includes('reject') ||
                          toStageLower.includes('cancel') ||
                          actionLower.includes('reject');

                        return (
                          <li key={event.id || idx} className="relative">
                            <span
                              aria-hidden="true"
                              className={`absolute -left-5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-background shadow-xs ${
                                isApproved
                                  ? 'bg-success text-success-foreground'
                                  : isReturned
                                    ? 'bg-warning text-warning-foreground'
                                    : isRejected
                                      ? 'bg-destructive text-destructive-foreground'
                                      : 'bg-primary text-primary-foreground'
                              }`}
                            >
                              {isApproved ? (
                                <CheckCircle2 className="h-2.5 w-2.5" />
                              ) : isReturned ? (
                                <RotateCcw className="h-2.5 w-2.5" />
                              ) : isRejected ? (
                                <XCircle className="h-2.5 w-2.5" />
                              ) : (
                                <Clock className="h-2.5 w-2.5" />
                              )}
                            </span>

                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                                <span className="text-xs font-semibold text-foreground">
                                  {displayStatus(event.action)}
                                </span>
                                <time
                                  dateTime={event.createdAt}
                                  className="text-xs text-muted-foreground whitespace-nowrap tabular-nums"
                                >
                                  {formatEventTime(new Date(event.createdAt))}
                                </time>
                              </div>

                              <p className="text-xs text-muted-foreground">
                                <span className="font-medium text-foreground">
                                  {event.actorName}
                                </span>{' '}
                                ·{' '}
                                <span className="capitalize">
                                  {displayStatus(event.actorRole)}
                                </span>
                              </p>

                              {event.comment && (
                                <blockquote className="mt-1.5 rounded-lg border border-border/50 bg-muted/30 px-3 py-2 text-xs text-foreground/90 leading-relaxed">
                                  &ldquo;{event.comment}&rdquo;
                                </blockquote>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </CardContent>
              </Card>
              </div>
          </div>
        )}
      </div>

      {/* ─── Printable Document (Only appears when print is triggered) ─── */}
      <div className="hidden print:block">
        <FormPrintView
          definition={detail.formSchema}
          values={detail.data}
          submissionNumber={detail.submissionNumber}
          labelSnapshots={detail.labelSnapshots}
          status={detail.status}
          stage={detail.stage}
          isLate={detail.isLate}
          createdAt={detail.createdAt}
          currentAssignee={detail.currentAssignee}
          currentResponsibleRoles={detail.currentResponsibleRoles}
          workflowEvents={events}
        />
      </div>
    </>
  );
}
function formatEventTime(date: Date): string {
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const BANNER_TONES = {
  warning: { box: 'border-warning/30 bg-warning/10', icon: 'bg-warning/15 text-warning' },
  danger: { box: 'border-destructive/30 bg-destructive/10', icon: 'bg-destructive/15 text-destructive' },
  neutral: { box: 'border-border bg-muted/40', icon: 'bg-muted text-muted-foreground' },
} as const;

/** One layout for the returned / rejected / cancelled notices at the top of the detail page. */
function StatusBanner({
  tone,
  icon: Icon,
  title,
  message,
  trailing,
}: {
  tone: keyof typeof BANNER_TONES;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  message: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const styles = BANNER_TONES[tone];
  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs text-foreground',
        styles.box,
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <div className={cn('p-1 rounded-lg shrink-0', styles.icon)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <p className="leading-normal pt-0.5">
          <span className="font-semibold">{title}</span> {message}
        </p>
      </div>
      {trailing}
    </div>
  );
}

export default TSRFDetailView;
