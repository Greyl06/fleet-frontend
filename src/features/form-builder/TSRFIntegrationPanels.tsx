import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Ticket,
  FileCheck2,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Send,
  ExternalLink,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { apiFetch } from '@/lib/api';
import { sendJson, failureMessage } from '@/lib/apiWrite';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/toast';
import { TripTicketDetailModal, type TripTicket } from '@/features/trip-tickets';

interface AvailabilityEntry {
  id: string;
  plateNumber: string;
  model: string;
  vehicleType: string;
  status: string;
  available: boolean;
  conflictingSubmissions: Array<{ id: string; submissionNumber: string; projectName: string }>;
}

interface LinkedPrSummary {
  id: string;
  prNumber: string;
  department: string;
  amount: number;
  status: string;
  purpose: string;
  sourceSubmissionNumber: string | null;
  allocationType: string | null;
  externalSyncStatus: string;
  externalReferenceNumber: string | null;
  externalPayload: Record<string, unknown> | null;
}

export function VehicleAvailabilityPanel({
  formKey,
  submissionId,
  departureDate,
  assignedVehicleId,
}: {
  formKey: string;
  submissionId: string;
  departureDate: string;
  assignedVehicleId?: string;
}) {
  const [vehicles, setVehicles] = useState<AvailabilityEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cleanDate = departureDate?.slice(0, 10);
    if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return;
    let active = true;
    setLoading(true);
    void apiFetch(
      `/api/forms/${encodeURIComponent(formKey)}/vehicle-availability?date=${encodeURIComponent(cleanDate)}&excludeSubmissionId=${encodeURIComponent(submissionId)}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { vehicles?: AvailabilityEntry[] } | null) => {
        if (active && data?.vehicles) setVehicles(data.vehicles);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [formKey, submissionId, departureDate]);

  if (!departureDate || (!loading && vehicles.length === 0)) return null;
  const availableCount = vehicles.filter((v) => v.available).length;
  const selectedVehicle = assignedVehicleId
    ? vehicles.find((v) => v.id === assignedVehicleId)
    : undefined;

  return (
    <Card className="border-border/70 shadow-xs">
      <div className="border-b border-border/50 bg-muted/20 px-4 py-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Vehicle Availability</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {departureDate.slice(0, 10)}
        </span>
      </div>
      <CardContent className="p-4 space-y-2 text-xs">
        {loading ? (
          <p className="text-muted-foreground">Checking fleet schedule…</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {availableCount > 0 ? (
                <Badge variant="success-soft">
                  <CheckCircle2 className="h-3 w-3 mr-1" aria-hidden="true" />
                  {availableCount} / {vehicles.length} available
                </Badge>
              ) : (
                <Badge variant="warning-soft">
                  <AlertTriangle className="h-3 w-3 mr-1" aria-hidden="true" />
                  No fleet assets available — consider 3PL
                </Badge>
              )}
            </div>
            {selectedVehicle && !selectedVehicle.available && (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-warning">
                <strong>{selectedVehicle.plateNumber}</strong> is already booked or unavailable on
                this date
                {selectedVehicle.conflictingSubmissions.length > 0 && (
                  <>
                    {' '}
                    ({selectedVehicle.conflictingSubmissions.map((s) => s.submissionNumber).join(', ')})
                  </>
                )}
                .
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function LinkedTripTicketPanel({
  submissionId,
  submissionStatus,
  defaultDispatchMode,
}: {
  submissionId: string;
  submissionStatus: string;
  defaultDispatchMode?: 'mmg_dispatch' | 'outside_dispatch';
}) {
  const { currentUser } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const navigate = useNavigate();
  const [tickets, setTickets] = useState<TripTicket[]>([]);
  const [dispatchMode, setDispatchMode] = useState<'mmg_dispatch' | 'outside_dispatch'>(
    defaultDispatchMode ?? 'mmg_dispatch',
  );
  const [creating, setCreating] = useState(false);
  const [activeTicket, setActiveTicket] = useState<TripTicket | null>(null);

  const canGenerate = ['admin', 'fleet_team'].includes(currentUser?.role ?? '');
  const isApprovedOrLater = ['approved', 'in_progress', 'completed'].includes(
    submissionStatus.toLowerCase(),
  );

  const loadTickets = useCallback(async () => {
    try {
      const res = await apiFetch(
        `/api/trip-tickets?submissionId=${encodeURIComponent(submissionId)}`,
      );
      if (res.ok) setTickets((await res.json()) as TripTicket[]);
    } catch {
      // keep silent; non-blocking companion card
    }
  }, [submissionId]);

  useEffect(() => {
    if (isApprovedOrLater) void loadTickets();
  }, [isApprovedOrLater, loadTickets]);

  if (!isApprovedOrLater) return null;

  const generateTicket = async () => {
    setCreating(true);
    try {
      const created = await sendJson<TripTicket>(
        `/api/trip-tickets/from-submission/${encodeURIComponent(submissionId)}`,
        'POST',
        { dispatchMode },
        'Unable to generate trip ticket',
      );
      setTickets((prev) => [created, ...prev]);
      setActiveTicket(created);
      toastSuccess(`Generated Trip Ticket ${created.ticketNumber}.`);
    } catch (err) {
      toastError(failureMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Card className="border-border/70 shadow-xs">
      <div className="border-b border-border/50 bg-muted/20 px-4 py-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <Ticket className="h-4 w-4 text-primary" aria-hidden="true" />
          Trip Ticket
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs gap-1"
          onClick={() => navigate('/trip-tickets')}
        >
          View all <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Button>
      </div>
      <CardContent className="p-4 space-y-3 text-xs">
        {tickets.length === 0 ? (
          <p className="text-muted-foreground">No serialized trip ticket issued yet.</p>
        ) : (
          <ul className="space-y-2">
            {tickets.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/20 p-2"
              >
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-foreground">{t.ticketNumber}</div>
                  <div className="text-[11px] text-muted-foreground capitalize">
                    {t.dispatchMode.replace('_', ' ')} · {t.status.replace('_', ' ')}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setActiveTicket(t)}
                >
                  Open
                </Button>
              </li>
            ))}
          </ul>
        )}

        {canGenerate && (
          <div className="space-y-2 border-t border-border/50 pt-3">
            <Select
              value={dispatchMode}
              onChange={(e) =>
                setDispatchMode(e.target.value as 'mmg_dispatch' | 'outside_dispatch')
              }
              aria-label="Dispatch mode"
            >
              <option value="mmg_dispatch">MMG Dispatch (Print Ticket)</option>
              <option value="outside_dispatch">Outside Dispatch (Soft Copy)</option>
            </Select>
            <Button
              type="button"
              size="sm"
              className="w-full gap-1.5 text-xs"
              loading={creating}
              onClick={() => void generateTicket()}
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              Generate Trip Ticket
            </Button>
          </div>
        )}
      </CardContent>

      {activeTicket && (
        <TripTicketDetailModal
          key={activeTicket.id}
          ticket={activeTicket}
          open={true}
          onClose={() => setActiveTicket(null)}
          onUpdated={(updated) => {
            setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            setActiveTicket(updated);
          }}
        />
      )}
    </Card>
  );
}

export function LinkedPrReadinessPanel({
  submissionId,
  submissionStatus,
  reloadKey,
}: {
  submissionId: string;
  submissionStatus: string;
  reloadKey?: string;
}) {
  const { currentUser } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [pr, setPr] = useState<LinkedPrSummary | null>(null);
  const [showPayload, setShowPayload] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const isApprovedOrLater = ['approved', 'in_progress', 'completed'].includes(
    submissionStatus.toLowerCase(),
  );
  const canPrepare = ['admin', 'fleet_team', 'procurement'].includes(currentUser?.role ?? '');

  const loadPr = useCallback(async () => {
    try {
      const res = await apiFetch(
        `/api/procurement/pr/by-submission/${encodeURIComponent(submissionId)}`,
      );
      if (res.ok) setPr((await res.json()) as LinkedPrSummary);
      else if (res.status === 404) setPr(null);
    } catch {
      // non-blocking
    }
  }, [submissionId]);

  useEffect(() => {
    if (isApprovedOrLater) void loadPr();
  }, [isApprovedOrLater, loadPr, reloadKey]);

  if (!isApprovedOrLater) return null;

  const preparePr = async () => {
    setBusy(true);
    try {
      const created = await sendJson<LinkedPrSummary>(
        `/api/procurement/pr/from-submission/${encodeURIComponent(submissionId)}`,
        'POST',
        {},
        'Unable to prepare PR draft',
      );
      setPr(created);
      toastSuccess(`PR draft ${created.prNumber} is ready.`);
    } catch (err) {
      toastError(failureMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const dispatchExternal = async () => {
    if (!pr) return;
    setBusy(true);
    try {
      const res = await sendJson<{ status: string; message: string; pr: LinkedPrSummary }>(
        `/api/procurement/pr/${encodeURIComponent(pr.id)}/dispatch-external`,
        'POST',
        {},
        'Unable to dispatch PR',
      );
      setPr(res.pr);
      toastSuccess(res.message);
    } catch (err) {
      toastError(failureMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyPayload = async () => {
    if (!pr?.externalPayload) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(pr.externalPayload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toastError('Could not copy payload.');
    }
  };

  return (
    <Card className="border-border/70 shadow-xs">
      <div className="border-b border-border/50 bg-muted/20 px-4 py-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <FileCheck2 className="h-4 w-4 text-primary" aria-hidden="true" />
          PR Integration
        </h2>
        {pr && (
          <Badge variant={pr.externalSyncStatus === 'synced' ? 'success-soft' : 'info-soft'}>
            {pr.externalSyncStatus === 'ready'
              ? 'Ready for PR System'
              : pr.externalSyncStatus}
          </Badge>
        )}
      </div>
      <CardContent className="p-4 space-y-3 text-xs">
        {!pr ? (
          <div className="space-y-2">
            <p className="text-muted-foreground">
              A draft PR with the GVI PR v1.0 payload is auto-prepared when Fleet acknowledges this
              TSRF.
            </p>
            {canPrepare && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full gap-1.5 text-xs"
                loading={busy}
                onClick={() => void preparePr()}
              >
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                Prepare PR Draft
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-muted-foreground">PR Number</p>
                <p className="font-mono font-semibold text-foreground">{pr.prNumber}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Est. Amount</p>
                <p className="font-mono font-semibold text-foreground tabular-nums">
                  ₱{pr.amount.toLocaleString('en-PH')}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Allocation</p>
                <p className="font-medium text-foreground capitalize">
                  {(pr.allocationType ?? 'fleet_asset').replace(/_/g, ' ')}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Status</p>
                <p className="font-medium text-foreground capitalize">{pr.status}</p>
              </div>
            </div>

            {pr.externalPayload && (
              <div className="space-y-1.5 border-t border-border/50 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    onClick={() => setShowPayload((v) => !v)}
                  >
                    {showPayload ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    GVI PR v1.0 Payload
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[11px] gap-1"
                    onClick={() => void copyPayload()}
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied' : 'Copy JSON'}
                  </Button>
                </div>
                {showPayload && (
                  <pre className="max-h-56 overflow-auto rounded-md border border-border/60 bg-muted/40 p-2 text-[10px] font-mono leading-relaxed">
                    {JSON.stringify(pr.externalPayload, null, 2)}
                  </pre>
                )}
              </div>
            )}

            {['admin', 'procurement', 'finance'].includes(currentUser?.role ?? '') &&
              pr.externalSyncStatus !== 'synced' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full gap-1.5 text-xs"
                  loading={busy}
                  onClick={() => void dispatchExternal()}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Send to PR System
                </Button>
              )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

