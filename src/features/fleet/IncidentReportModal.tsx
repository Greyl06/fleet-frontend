import React, { useState } from 'react';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  onSubmit: (data: IncidentReportInput) => Promise<boolean>;
}

/** Today's date in the browser's timezone, as YYYY-MM-DD for a date input. */
function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const textareaClass =
  'w-full px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring';
const labelClass = 'block text-xs font-semibold uppercase text-muted-foreground mb-1';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !reason.trim() || !damagesDescription.trim()) return;
    setSubmitting(true);
    try {
      // On failure the parent shows the server's error and the form keeps its input.
      await onSubmit({
        incidentDate,
        reason: reason.trim(),
        damagesDescription: damagesDescription.trim(),
        preventativeAction: preventativeAction.trim(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={submitting ? () => undefined : onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DialogHeader>
          <div className="flex items-center space-x-2 text-destructive">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <DialogTitle>Incident report required</DialogTitle>
          </div>
          <DialogDescription className="pt-1">
            Vehicle <strong className="text-foreground">{vehiclePlate}</strong> is overdue for PMS
            or skipped it. A repair work order can only be created together with an incident report
            explaining what happened.
          </DialogDescription>
        </DialogHeader>

        <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-start space-x-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            Maintenance without a completed PMS or a filed explanation is not allowed. This report
            is saved to the vehicle's audit record.
          </div>
        </div>

        <div className="space-y-3 text-sm">
          <div>
            <span className={labelClass}>Reported by</span>
            <p className="text-sm font-medium text-foreground">{reporterName}</p>
          </div>

          <div>
            <label htmlFor="incident-date" className={labelClass}>
              Incident / breakdown date
            </label>
            <Input
              id="incident-date"
              type="date"
              required
              max={localToday()}
              value={incidentDate}
              onChange={(e) => setIncidentDate(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="incident-reason" className={labelClass}>
              Why the PMS was missed / circumstances
            </label>
            <textarea
              id="incident-reason"
              required
              maxLength={2000}
              rows={2}
              placeholder="Explain why the PMS milestone was missed before this failure…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={textareaClass}
            />
          </div>

          <div>
            <label htmlFor="incident-damages" className={labelClass}>
              Observed damage and component failures
            </label>
            <textarea
              id="incident-damages"
              required
              maxLength={4000}
              rows={2}
              placeholder="Describe physical damage, engine symptoms, worn parts…"
              value={damagesDescription}
              onChange={(e) => setDamagesDescription(e.target.value)}
              className={textareaClass}
            />
          </div>

          <div>
            <label htmlFor="incident-prevention" className={labelClass}>
              Preventive action plan (optional)
            </label>
            <Input
              id="incident-prevention"
              maxLength={4000}
              placeholder="How to prevent recurrence (e.g. stricter daily odometer logs)"
              value={preventativeAction}
              onChange={(e) => setPreventativeAction(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={submitting}>
            {submitting ? 'Filing report…' : 'File report and create work order'}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
