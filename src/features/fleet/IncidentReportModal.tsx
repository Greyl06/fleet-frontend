import React, { useState } from 'react';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { failureMessage } from '@/lib/apiWrite';
import { cn } from '@/lib/utils';
import type { WriteResult } from '@/features/operations/OperationsDataContext';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

export interface IncidentReportInput {
  incidentDate: string;
  reason: string;
  damagesDescription: string;
  preventativeAction: string;
}

interface IncidentReportModalProps {
  open: boolean;
  onClose: () => void;
  vehiclePlate: string;
  /** The signed-in user; the server records them as the reporter. */
  reporterName: string;
  /** Resolves true once the server has saved the report. */
  onSubmit: (data: IncidentReportInput) => Promise<WriteResult>;
}

/** Today's date in the browser's timezone, as YYYY-MM-DD for a date input. */
function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const REASON_MAX = 2000;
const DETAIL_MAX = 4000;

type FieldErrors = Partial<Record<'reason' | 'damagesDescription', string>>;

/** "123 / 4000" under a long text field; turns to warning colour near the limit. */
function CharCount({ id, value, max }: { id: string; value: string; max: number }) {
  return (
    <span
      id={id}
      className={cn(
        'text-xs tabular-nums',
        value.length >= max * 0.9 ? 'text-warning' : 'text-muted-foreground',
      )}
    >
      {value.length.toLocaleString()} / {max.toLocaleString()}
    </span>
  );
}

export function IncidentReportModal({
  open,
  onClose,
  vehiclePlate,
  reporterName,
  onSubmit,
}: IncidentReportModalProps) {
  const [incidentDate, setIncidentDate] = useState(localToday);
  const [reason, setReason] = useState('');
  const [damagesDescription, setDamagesDescription] = useState('');
  const [preventativeAction, setPreventativeAction] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const hasDraft = !!(reason.trim() || damagesDescription.trim() || preventativeAction.trim());

  // Closing with typed text asks first, so a stray Escape or backdrop tap doesn't lose the report.
  const requestClose = () => {
    if (submitting) return;
    if (hasDraft) setConfirmDiscard(true);
    else onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: FieldErrors = {};
    if (!reason.trim()) nextErrors.reason = 'Explain why the PMS was missed.';
    if (!damagesDescription.trim())
      nextErrors.damagesDescription = 'Describe the observed damage or failure.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstId = nextErrors.reason ? 'incident-reason' : 'incident-damages';
      document.getElementById(firstId)?.focus();
      return;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      // On failure the form keeps its input and shows the server's reason here.
      const result = await onSubmit({
        incidentDate,
        reason: reason.trim(),
        damagesDescription: damagesDescription.trim(),
        preventativeAction: preventativeAction.trim(),
      });
      if (!result.ok) {
        setSubmitError(
          `${result.message} Your answers are kept — correct the form if needed and submit again.`,
        );
      }
    } catch (err) {
      setSubmitError(`The report wasn't saved: ${failureMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
        showCloseButton={!submitting}
        closeOnBackdropClick={!submitting}
        closeOnEscape={!submitting && !confirmDiscard}
      >
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader className="mb-0 sm:mb-0">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <DialogTitle>Incident report required</DialogTitle>
            </div>
            <DialogDescription className="pt-1">
              Vehicle <strong className="text-foreground">{vehiclePlate}</strong> is overdue for PMS
              or skipped it. A repair work order can only be created together with an incident
              report explaining what happened.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-lg bg-warning/10 border border-warning/30 text-xs text-warning flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Maintenance without a completed PMS or a filed explanation is not allowed. This report
              is saved to the vehicle's audit record.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-sm text-destructive flex items-start gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{submitError}</p>
            </div>
          )}

          <div className="space-y-4 text-sm">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Reported by</p>
              <p className="text-sm font-medium text-foreground">{reporterName}</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="incident-date">Incident / breakdown date</Label>
              <Input
                id="incident-date"
                type="date"
                required
                max={localToday()}
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="sm:max-w-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="incident-reason">Why the PMS was missed / circumstances</Label>
              <Textarea
                id="incident-reason"
                required
                maxLength={REASON_MAX}
                rows={4}
                placeholder="Explain why the PMS milestone was missed before this failure…"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (errors.reason) setErrors((prev) => ({ ...prev, reason: undefined }));
                }}
                aria-invalid={!!errors.reason || undefined}
                aria-describedby={cn(
                  errors.reason && 'incident-reason-error',
                  'incident-reason-count',
                )}
              />
              <div className="flex items-start justify-between gap-3">
                {errors.reason ? (
                  <p id="incident-reason-error" className="text-xs font-medium text-destructive">
                    {errors.reason}
                  </p>
                ) : (
                  <span />
                )}
                <CharCount id="incident-reason-count" value={reason} max={REASON_MAX} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="incident-damages">Observed damage and component failures</Label>
              <Textarea
                id="incident-damages"
                required
                maxLength={DETAIL_MAX}
                rows={4}
                placeholder="Describe physical damage, engine symptoms, worn parts…"
                value={damagesDescription}
                onChange={(e) => {
                  setDamagesDescription(e.target.value);
                  if (errors.damagesDescription)
                    setErrors((prev) => ({ ...prev, damagesDescription: undefined }));
                }}
                aria-invalid={!!errors.damagesDescription || undefined}
                aria-describedby={cn(
                  errors.damagesDescription && 'incident-damages-error',
                  'incident-damages-count',
                )}
              />
              <div className="flex items-start justify-between gap-3">
                {errors.damagesDescription ? (
                  <p id="incident-damages-error" className="text-xs font-medium text-destructive">
                    {errors.damagesDescription}
                  </p>
                ) : (
                  <span />
                )}
                <CharCount
                  id="incident-damages-count"
                  value={damagesDescription}
                  max={DETAIL_MAX}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="incident-prevention">Preventive action plan (optional)</Label>
              <Textarea
                id="incident-prevention"
                maxLength={DETAIL_MAX}
                rows={3}
                placeholder="How to prevent recurrence (e.g. stricter daily odometer logs)"
                value={preventativeAction}
                onChange={(e) => setPreventativeAction(e.target.value)}
                aria-describedby="incident-prevention-count"
              />
              <div className="flex justify-end">
                <CharCount
                  id="incident-prevention-count"
                  value={preventativeAction}
                  max={DETAIL_MAX}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={requestClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              File report and create work order
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        variant="warning"
        icon={AlertTriangle}
        title="Discard this incident report?"
        description={`What you typed for ${vehiclePlate} will be lost. The repair work order can't go ahead until a report is filed.`}
        confirmText="Discard report"
        cancelText="Keep editing"
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </>
  );
}
