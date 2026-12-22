import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Pagination } from '@/components/ui/pagination';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import {
  Lock,
  Unlock,
  CheckCircle2,
  Plus,
  ShieldCheck,
  ArrowRight,
  Truck,
  FileText,
  Wrench,
  Search,
  RotateCcw,
  X,
  SearchX,
  CloudOff,
} from 'lucide-react';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface PurchaseRequisitionItem {
  id: string;
  prNumber: string;
  department: string;
  amount: number;
  status: 'draft' | 'pending' | 'approved' | 'rejected';
  purpose: string;
  approvedBy?: string | null;
  sourceSubmissionId?: string | null;
  sourceSubmissionNumber?: string | null;
  allocationType?: string | null;
  externalSyncStatus?: 'not_applicable' | 'ready' | 'sent' | 'synced' | 'failed';
  externalReferenceNumber?: string | null;
}

export interface RepairWorkOrderItem {
  id: string;
  workOrderNumber: string;
  vehicleId: string;
  vehiclePlate?: string;
  description: string;
  status: 'pending' | 'approved' | 'in_progress' | 'completed' | 'rejected';
  linkedPrId?: string | null;
  hasPmsCompliance: boolean;
  incidentReportFiled: boolean;
  procurementFulfillmentStatus:
    | 'pending_pr_approval'
    | 'pr_approved'
    | 'in_maintenance'
    | 'work_completed'
    | 'vehicle_operational';
}

interface PRGatingDashboardProps {
  prs: PurchaseRequisitionItem[];
  workOrders: RepairWorkOrderItem[];
  onApprovePr: (prId: string) => void | Promise<void>;
  onUnlockWorkOrder: (workOrderId: string, prId: string) => void | Promise<void>;
  onUpdateFulfillment: (
    workOrderId: string,
    status: 'in_maintenance' | 'work_completed' | 'vehicle_operational',
  ) => void | Promise<void>;
  /** Resolves true once the server has created the PR. */
  onCreatePr: (department: string, purpose: string, amount: number) => Promise<boolean>;
  /** Server load state of PRs and work orders; drives skeleton vs empty vs error states. */
  loadStatus?: 'loading' | 'ready' | 'error';
  onRetryLoad?: () => void;
}

type FulfillmentStep = 'in_maintenance' | 'work_completed' | 'vehicle_operational';

// Spend approval and work-order steps can't be undone from this screen, so each asks first.
type PendingDecision =
  | { kind: 'approve_pr'; pr: PurchaseRequisitionItem }
  | { kind: 'unlock'; wo: RepairWorkOrderItem; pr: PurchaseRequisitionItem }
  | { kind: 'fulfillment'; wo: RepairWorkOrderItem; step: FulfillmentStep };

const FULFILLMENT_CONFIRM: Record<
  FulfillmentStep,
  { title: string; confirmText: string; describe: (plate: string) => string }
> = {
  in_maintenance: {
    title: 'Send vehicle to the shop?',
    confirmText: 'Send to shop',
    describe: (plate) => `${plate} will be marked as in maintenance.`,
  },
  work_completed: {
    title: 'Mark repair work completed?',
    confirmText: 'Mark completed',
    describe: (plate) => `The repair on ${plate} will be recorded as finished.`,
  },
  vehicle_operational: {
    title: 'Release vehicle to the fleet?',
    confirmText: 'Release to fleet',
    describe: (plate) =>
      `${plate} will return to active service and its PMS baseline will reset to the current odometer.`,
  },
};

const PR_STATUS: Record<
  PurchaseRequisitionItem['status'],
  { label: string; variant: NonNullable<BadgeProps['variant']> }
> = {
  approved: { label: 'Approved', variant: 'success-soft' },
  pending: { label: 'Pending Finance', variant: 'warning-soft' },
  rejected: { label: 'Rejected', variant: 'destructive-soft' },
  draft: { label: 'Draft', variant: 'neutral' },
};

function PrStatusBadge({
  status,
  className,
}: {
  status: PurchaseRequisitionItem['status'];
  className?: string;
}) {
  const config = PR_STATUS[status] ?? PR_STATUS.pending;
  return (
    <Badge variant={config.variant} className={className}>
      {config.label}
    </Badge>
  );
}

/** Why a locked work order can't be unlocked yet; null when it can. */
function unlockBlocker(linkedPr: PurchaseRequisitionItem | undefined): string | null {
  if (!linkedPr) return 'No PR linked to this work order.';
  if (linkedPr.status === 'approved') return null;
  if (linkedPr.status === 'rejected') return `${linkedPr.prNumber} was rejected. Link a new PR.`;
  if (linkedPr.status === 'draft') return `${linkedPr.prNumber} is still a draft.`;
  return `Waiting on ${linkedPr.prNumber} approval.`;
}

const NEXT_STEP: Partial<
  Record<
    RepairWorkOrderItem['procurementFulfillmentStatus'],
    { step: FulfillmentStep; label: string; icon: React.ComponentType<{ className?: string }> }
  >
> = {
  pr_approved: { step: 'in_maintenance', label: 'Send to Shop', icon: ArrowRight },
  in_maintenance: { step: 'work_completed', label: 'Mark Completed', icon: CheckCircle2 },
  work_completed: { step: 'vehicle_operational', label: 'Release to Fleet', icon: Truck },
};

function GateStatusBadge({ locked }: { locked: boolean }) {
  return locked ? (
    <Badge variant="warning-soft">
      <Lock aria-hidden="true" /> Locked
    </Badge>
  ) : (
    <Badge variant="success-soft">
      <Unlock aria-hidden="true" /> Unlocked
    </Badge>
  );
}

function LinkedPrSummary({ linkedPr }: { linkedPr: PurchaseRequisitionItem | undefined }) {
  if (!linkedPr) return <span className="text-muted-foreground">None</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-mono font-medium text-foreground">{linkedPr.prNumber}</span>
      <PrStatusBadge status={linkedPr.status} />
    </span>
  );
}

/**
 * The single next action for a work order (shared by the desktop table and mobile cards):
 * unlock while gated (with the reason when it can't be unlocked yet), then one primary button
 * per fulfillment step, then an "Operational" status once released.
 */
function WorkOrderAction({
  wo,
  linkedPr,
  busy,
  fullWidth = false,
  onUnlock,
  onStep,
}: {
  wo: RepairWorkOrderItem;
  linkedPr: PurchaseRequisitionItem | undefined;
  busy: boolean;
  fullWidth?: boolean;
  onUnlock: (pr: PurchaseRequisitionItem) => void;
  onStep: (step: FulfillmentStep) => void;
}) {
  const isLocked = wo.procurementFulfillmentStatus === 'pending_pr_approval';
  const align = fullWidth ? 'items-stretch' : 'items-end';

  if (isLocked) {
    const blocker = unlockBlocker(linkedPr);
    const hintId = `wo-unlock-hint-${wo.id}`;
    return (
      <div className={cn('flex flex-col gap-1', align)}>
        <Button
          size="sm"
          className={cn('gap-1', fullWidth && 'w-full')}
          onClick={() => linkedPr && onUnlock(linkedPr)}
          disabled={blocker !== null}
          loading={busy}
          aria-describedby={blocker ? hintId : undefined}
        >
          {!busy && <Unlock className="h-3.5 w-3.5" aria-hidden="true" />} Unlock work order
        </Button>
        {blocker && (
          <p id={hintId} className={cn('text-xs text-muted-foreground', fullWidth ? 'text-left' : 'text-right')}>
            {blocker}
          </p>
        )}
      </div>
    );
  }

  if (wo.procurementFulfillmentStatus === 'vehicle_operational') {
    return (
      <Badge variant="success-soft" className={cn(fullWidth && 'w-full justify-center py-1')}>
        <CheckCircle2 aria-hidden="true" /> Operational in fleet
      </Badge>
    );
  }

  const next = NEXT_STEP[wo.procurementFulfillmentStatus];
  if (!next) return null;
  const Icon = next.icon;
  return (
    <Button
      size="sm"
      className={cn('gap-1', fullWidth && 'w-full')}
      onClick={() => onStep(next.step)}
      loading={busy}
    >
      {!busy && <Icon className="h-3.5 w-3.5" aria-hidden="true" />} {next.label}
    </Button>
  );
}

function SearchField({
  id,
  label,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative flex-1 min-w-0">
      <Search
        className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
        aria-hidden="true"
      />
      <Input
        id={id}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9 pr-9 h-9 text-sm bg-background"
      />
      {value && (
        <button
          aria-label="Clear search"
          type="button"
          onClick={() => onChange('')}
          className="absolute right-1 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const TH = 'py-2.5 px-4 text-xs font-semibold text-muted-foreground';

export function PRGatingDashboard({
  prs,
  workOrders,
  onApprovePr,
  onUnlockWorkOrder,
  onUpdateFulfillment,
  onCreatePr,
  loadStatus = 'ready',
  onRetryLoad,
}: PRGatingDashboardProps) {
  const { hasPermission } = useAuth();
  // Only pending PRs can be approved (the API rejects anything else), and only by approvers.
  const canApprovePr = (pr: PurchaseRequisitionItem) =>
    pr.status === 'pending' && hasPermission('approve:pr');
  const [pendingDecision, setPendingDecision] = useState<PendingDecision | null>(null);

  // Rows whose action is in flight: their button shows a spinner and can't be pressed twice.
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const setBusy = (id: string, busy: boolean) =>
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });

  const confirmPendingDecision = () => {
    if (!pendingDecision) return;
    const decision = pendingDecision;
    setPendingDecision(null);
    const rowId = decision.kind === 'approve_pr' ? decision.pr.id : decision.wo.id;
    setBusy(rowId, true);
    const run =
      decision.kind === 'approve_pr'
        ? onApprovePr(decision.pr.id)
        : decision.kind === 'unlock'
          ? onUnlockWorkOrder(decision.wo.id, decision.pr.id)
          : onUpdateFulfillment(decision.wo.id, decision.step);
    void Promise.resolve(run).finally(() => setBusy(rowId, false));
  };
  const [newPrDept, setNewPrDept] = useState('Logistics');
  const [newPrPurpose, setNewPrPurpose] = useState('');
  // Empty until the requester types an amount (no guessed default spend).
  const [newPrAmount, setNewPrAmount] = useState('');
  const [prFormSubmitted, setPrFormSubmitted] = useState(false);
  const [showCreatePr, setShowCreatePr] = useState(false);

  // ─── Section 1: PR Search, Filter, Sort & Pagination State ──────────────────
  const [prSearchQuery, setPrSearchQuery] = useState('');
  const [prStatusFilter, setPrStatusFilter] = useState('all');
  const [prDeptFilter, setPrDeptFilter] = useState('all');
  const [prSortBy, setPrSortBy] = useState<'newest' | 'amount_desc' | 'amount_asc' | 'dept'>(
    'newest',
  );
  const [prCurrentPage, setPrCurrentPage] = useState(1);
  const [prPageSize, setPrPageSize] = useState(5);

  const prDepartments = useMemo(() => {
    const depts = new Set<string>();
    prs.forEach((p) => {
      if (p.department) depts.add(p.department);
    });
    return Array.from(depts).sort();
  }, [prs]);

  const hasPrActiveFilters =
    prSearchQuery.trim() !== '' ||
    prStatusFilter !== 'all' ||
    prDeptFilter !== 'all' ||
    prSortBy !== 'newest';

  const handleResetPrFilters = () => {
    setPrSearchQuery('');
    setPrStatusFilter('all');
    setPrDeptFilter('all');
    setPrSortBy('newest');
    setPrCurrentPage(1);
  };

  useEffect(() => {
    setPrCurrentPage(1);
  }, [prSearchQuery, prStatusFilter, prDeptFilter, prSortBy]);

  const filteredPrs = useMemo(() => {
    return prs
      .filter((pr) => {
        if (prSearchQuery.trim()) {
          const q = prSearchQuery.toLowerCase();
          const matchNumber = pr.prNumber?.toLowerCase().includes(q);
          const matchDept = pr.department?.toLowerCase().includes(q);
          const matchPurpose = pr.purpose?.toLowerCase().includes(q);
          const matchApprover = pr.approvedBy?.toLowerCase().includes(q);
          if (!matchNumber && !matchDept && !matchPurpose && !matchApprover) return false;
        }
        if (prStatusFilter !== 'all' && pr.status !== prStatusFilter) return false;
        if (prDeptFilter !== 'all' && pr.department !== prDeptFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (prSortBy === 'amount_desc') return b.amount - a.amount;
        if (prSortBy === 'amount_asc') return a.amount - b.amount;
        if (prSortBy === 'dept') return a.department.localeCompare(b.department);
        return 0;
      });
  }, [prs, prSearchQuery, prStatusFilter, prDeptFilter, prSortBy]);

  const paginatedPrs = useMemo(() => {
    const startIndex = (prCurrentPage - 1) * prPageSize;
    return filteredPrs.slice(startIndex, startIndex + prPageSize);
  }, [filteredPrs, prCurrentPage, prPageSize]);

  // ─── Section 2: Work Order Search, Filter & Pagination State ────────────────
  const [woSearchQuery, setWoSearchQuery] = useState('');
  const [woStatusFilter, setWoStatusFilter] = useState('all');
  const [woSortBy, setWoSortBy] = useState<'number_asc' | 'plate_asc'>('number_asc');
  const [woCurrentPage, setWoCurrentPage] = useState(1);
  const [woPageSize, setWoPageSize] = useState(5);

  const hasWoActiveFilters =
    woSearchQuery.trim() !== '' || woStatusFilter !== 'all' || woSortBy !== 'number_asc';

  const handleResetWoFilters = () => {
    setWoSearchQuery('');
    setWoStatusFilter('all');
    setWoSortBy('number_asc');
    setWoCurrentPage(1);
  };

  useEffect(() => {
    setWoCurrentPage(1);
  }, [woSearchQuery, woStatusFilter, woSortBy]);

  const filteredWorkOrders = useMemo(() => {
    return workOrders
      .filter((wo) => {
        if (woSearchQuery.trim()) {
          const q = woSearchQuery.toLowerCase();
          const matchNumber = wo.workOrderNumber?.toLowerCase().includes(q);
          const matchPlate = wo.vehiclePlate?.toLowerCase().includes(q);
          const matchDesc = wo.description?.toLowerCase().includes(q);
          if (!matchNumber && !matchPlate && !matchDesc) return false;
        }
        if (woStatusFilter !== 'all') {
          const isLocked = wo.procurementFulfillmentStatus === 'pending_pr_approval';
          if (woStatusFilter === 'locked' && !isLocked) return false;
          if (woStatusFilter === 'unlocked' && isLocked) return false;
          if (
            woStatusFilter === 'in_maintenance' &&
            wo.procurementFulfillmentStatus !== 'in_maintenance'
          )
            return false;
          if (
            woStatusFilter === 'completed' &&
            wo.procurementFulfillmentStatus !== 'work_completed' &&
            wo.procurementFulfillmentStatus !== 'vehicle_operational'
          )
            return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (woSortBy === 'plate_asc')
          return (a.vehiclePlate || '').localeCompare(b.vehiclePlate || '');
        return a.workOrderNumber.localeCompare(b.workOrderNumber);
      });
  }, [workOrders, woSearchQuery, woStatusFilter, woSortBy]);

  const paginatedWorkOrders = useMemo(() => {
    const startIndex = (woCurrentPage - 1) * woPageSize;
    return filteredWorkOrders.slice(startIndex, startIndex + woPageSize);
  }, [filteredWorkOrders, woCurrentPage, woPageSize]);

  const [creatingPr, setCreatingPr] = useState(false);

  const parsedAmount = newPrAmount.trim() === '' ? NaN : Number(newPrAmount);
  const prErrors = {
    department: newPrDept.trim() ? null : 'Enter the requesting department.',
    purpose: newPrPurpose.trim() ? null : 'Describe what the spend is for.',
    amount:
      Number.isFinite(parsedAmount) && parsedAmount > 0
        ? null
        : 'Enter the estimated cost in whole pesos.',
  };
  const prFormInvalid = Boolean(prErrors.department || prErrors.purpose || prErrors.amount);

  const closeCreatePr = () => {
    setShowCreatePr(false);
    setPrFormSubmitted(false);
  };

  const handleCreatePrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingPr) return;
    setPrFormSubmitted(true);
    if (prFormInvalid) return;
    setCreatingPr(true);
    try {
      // Keep the form filled in if the server rejects it, so nothing is retyped.
      if (await onCreatePr(newPrDept.trim(), newPrPurpose.trim(), Math.round(parsedAmount))) {
        setNewPrPurpose('');
        setNewPrAmount('');
        closeCreatePr();
      }
    } finally {
      setCreatingPr(false);
    }
  };

  const isInitialLoading = loadStatus === 'loading';
  const pendingPrCount = prs.filter((p) => p.status === 'pending').length;
  const lockedWoCount = workOrders.filter(
    (w) => w.procurementFulfillmentStatus === 'pending_pr_approval',
  ).length;

  const showFieldError = (key: keyof typeof prErrors) => prFormSubmitted && prErrors[key] !== null;

  return (
    <div className="space-y-6">
      {/* How the gate works + primary action */}
      <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0 text-primary mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-foreground text-sm">How the PR gate works</p>
            <p className="text-sm text-muted-foreground mt-0.5 max-w-[70ch]">
              A work order stays locked until Finance approves its purchase requisition. Once
              unlocked, Procurement sends the vehicle to the shop, records the repair, and releases
              it back to the fleet.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          className="shrink-0 gap-1 self-start"
          onClick={() => (showCreatePr ? closeCreatePr() : setShowCreatePr(true))}
          aria-expanded={showCreatePr}
          aria-controls="draft-pr-form"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Draft PR
        </Button>
      </div>

      {/* Draft PR form (opened by the user, so it may fade in) */}
      {showCreatePr && (
        <Card id="draft-pr-form" className="border-primary/40 animate-fade-in">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Draft new purchase requisition</CardTitle>
            <CardDescription>It goes to Finance for approval once submitted.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePrSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_2fr_1fr]">
                <div className="space-y-1.5">
                  <Label htmlFor="new-pr-department">Department</Label>
                  <Input
                    id="new-pr-department"
                    value={newPrDept}
                    onChange={(e) => setNewPrDept(e.target.value)}
                    aria-invalid={showFieldError('department') || undefined}
                    aria-describedby={
                      showFieldError('department') ? 'new-pr-department-error' : undefined
                    }
                  />
                  {showFieldError('department') && (
                    <p id="new-pr-department-error" className="text-xs text-destructive">
                      {prErrors.department}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-pr-purpose">Purpose</Label>
                  <Input
                    id="new-pr-purpose"
                    placeholder="e.g. Brake replacement"
                    value={newPrPurpose}
                    onChange={(e) => setNewPrPurpose(e.target.value)}
                    aria-invalid={showFieldError('purpose') || undefined}
                    aria-describedby={showFieldError('purpose') ? 'new-pr-purpose-error' : undefined}
                  />
                  {showFieldError('purpose') && (
                    <p id="new-pr-purpose-error" className="text-xs text-destructive">
                      {prErrors.purpose}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-pr-amount">Estimated cost (PHP)</Label>
                  <Input
                    id="new-pr-amount"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    placeholder="0"
                    value={newPrAmount}
                    onChange={(e) => setNewPrAmount(e.target.value)}
                    className="font-mono tabular-nums"
                    aria-invalid={showFieldError('amount') || undefined}
                    aria-describedby={showFieldError('amount') ? 'new-pr-amount-error' : undefined}
                  />
                  {showFieldError('amount') && (
                    <p id="new-pr-amount-error" className="text-xs text-destructive">
                      {prErrors.amount}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeCreatePr}
                  disabled={creatingPr}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" loading={creatingPr}>
                  {creatingPr ? 'Submitting…' : 'Submit for Finance Review'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* ─── Section 1: Purchase Requisitions ────────────────────────────── */}
      <Card>
        <CardHeader className="border-b border-border/40 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle>1. Purchase requisitions</CardTitle>
              <CardDescription>Finance approves each spend before work can start.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="tabular-nums">
                {prs.length} requisitions
              </Badge>
              {pendingPrCount > 0 && (
                <Badge variant="warning-soft" className="tabular-nums">
                  {pendingPrCount} pending approval
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        {/* PR toolbar */}
        <div className="p-4 bg-muted/20 border-b border-border/40 space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <SearchField
              id="pr-search"
              label="Search purchase requisitions"
              placeholder="Search PR #, purpose, department, or approver..."
              value={prSearchQuery}
              onChange={setPrSearchQuery}
            />

            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Select
                value={prStatusFilter}
                onChange={(e) => setPrStatusFilter(e.target.value)}
                aria-label="Filter by PR status"
                className="h-9 text-sm sm:w-auto"
              >
                <option value="all">All PR states</option>
                <option value="pending">Pending Finance</option>
                <option value="approved">Approved</option>
                <option value="draft">Draft</option>
                <option value="rejected">Rejected</option>
              </Select>

              <Select
                value={prDeptFilter}
                onChange={(e) => setPrDeptFilter(e.target.value)}
                aria-label="Filter by department"
                className="h-9 text-sm sm:w-auto"
              >
                <option value="all">All departments</option>
                {prDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </Select>

              <Select
                value={prSortBy}
                onChange={(e) =>
                  setPrSortBy(e.target.value as 'newest' | 'amount_desc' | 'amount_asc' | 'dept')
                }
                aria-label="Sort purchase requisitions"
                className="h-9 text-sm sm:w-auto"
              >
                <option value="newest">Sort: Default</option>
                <option value="amount_desc">Amount (high to low)</option>
                <option value="amount_asc">Amount (low to high)</option>
                <option value="dept">Department (A–Z)</option>
              </Select>

              {hasPrActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleResetPrFilters}
                  className="h-9 gap-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
                </Button>
              )}
            </div>
          </div>

          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            Showing <strong className="text-foreground">{filteredPrs.length}</strong> of{' '}
            <strong className="text-foreground">{prs.length}</strong> requisitions
            {hasPrActiveFilters && (
              <Badge variant="primary-soft" className="ml-2">
                Filtered
              </Badge>
            )}
          </p>
        </div>

        <CardContent className="pt-4">
          {prs.length === 0 && isInitialLoading ? (
            <ListSkeleton rows={3} label="Loading purchase requisitions…" />
          ) : prs.length === 0 && loadStatus === 'error' ? (
            <EmptyState
              icon={CloudOff}
              title="Purchase requisitions couldn't be loaded"
              description="This list may not be empty. Try loading it again."
              action={
                onRetryLoad && (
                  <Button variant="outline" size="sm" onClick={onRetryLoad}>
                    Retry
                  </Button>
                )
              }
            />
          ) : prs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No purchase requisitions yet"
              description="Draft a PR to request Finance approval for a repair or purchase."
              action={
                <Button size="sm" onClick={() => setShowCreatePr(true)} className="gap-1">
                  <Plus className="h-4 w-4" aria-hidden="true" /> Draft PR
                </Button>
              }
            />
          ) : filteredPrs.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No matching purchase requisitions"
              description="No purchase requisitions matched your search or filters."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetPrFilters}
                  className="gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto rounded-lg border border-border">
                <table className="min-w-full divide-y divide-border text-left text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th scope="col" className={TH}>
                        Requisition ID
                      </th>
                      <th scope="col" className={TH}>
                        Unit / dept
                      </th>
                      <th scope="col" className={TH}>
                        Purpose
                      </th>
                      <th scope="col" className={cn(TH, 'text-right')}>
                        Est. cost
                      </th>
                      <th scope="col" className={TH}>
                        Status
                      </th>
                      <th scope="col" className={cn(TH, 'text-right')}>
                        Decision
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {paginatedPrs.map((pr) => (
                      <tr key={pr.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-medium text-foreground whitespace-nowrap">
                          <div>{pr.prNumber}</div>
                          {pr.sourceSubmissionNumber && (
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {pr.sourceSubmissionNumber}
                              </Badge>
                              {pr.externalSyncStatus === 'ready' && (
                                <Badge variant="info-soft" className="text-[10px]">
                                  Ready for PR System
                                </Badge>
                              )}
                              {pr.externalSyncStatus === 'synced' && (
                                <Badge variant="success-soft" className="text-[10px]">
                                  Synced
                                </Badge>
                              )}
                              {pr.externalSyncStatus === 'failed' && (
                                <Badge variant="destructive-soft" className="text-[10px]">
                                  Sync failed
                                </Badge>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">{pr.department}</td>
                        <td className="py-3 px-4 text-foreground">{pr.purpose}</td>
                        <td className="py-3 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap">
                          {formatPeso(pr.amount)}
                        </td>
                        <td className="py-3 px-4">
                          <PrStatusBadge status={pr.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canApprovePr(pr) && (
                            <ApproveSpendButton
                              busy={busyIds.has(pr.id)}
                              onClick={() => setPendingDecision({ kind: 'approve_pr', pr })}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="md:hidden space-y-3">
                {paginatedPrs.map((pr) => (
                  <li key={pr.id} className="p-4 rounded-xl border border-border bg-card space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-sm text-foreground">
                          {pr.prNumber}
                        </p>
                        {pr.sourceSubmissionNumber && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {pr.sourceSubmissionNumber}
                            </Badge>
                            {pr.externalSyncStatus === 'ready' && (
                              <Badge variant="info-soft" className="text-[10px]">
                                Ready
                              </Badge>
                            )}
                          </div>
                        )}
                        <p className="text-xs text-muted-foreground">{pr.department}</p>
                      </div>
                      <PrStatusBadge status={pr.status} className="shrink-0" />
                    </div>

                    <p className="text-sm text-foreground">{pr.purpose}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono font-semibold text-sm text-foreground tabular-nums">
                        {formatPeso(pr.amount)}
                      </p>
                      {canApprovePr(pr) && (
                        <ApproveSpendButton
                          busy={busyIds.has(pr.id)}
                          className="h-10"
                          onClick={() => setPendingDecision({ kind: 'approve_pr', pr })}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {filteredPrs.length > 0 && (
                <div className="pt-3 border-t border-border/40 mt-3">
                  <Pagination
                    currentPage={prCurrentPage}
                    totalItems={filteredPrs.length}
                    itemsPerPage={prPageSize}
                    onPageChange={setPrCurrentPage}
                    onItemsPerPageChange={(newSize) => {
                      setPrPageSize(newSize);
                      setPrCurrentPage(1);
                    }}
                    itemsPerPageOptions={[5, 10, 20]}
                  />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* ─── Section 2: Work Orders & PR Gatekeeper Unlock ───────────────── */}
      <Card>
        <CardHeader className="border-b border-border/40 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle>2. Work orders and procurement hand-off</CardTitle>
              <CardDescription>
                Unlock a work order once its PR is approved, then move it through the shop.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="tabular-nums">
                {workOrders.length} work orders
              </Badge>
              {lockedWoCount > 0 && (
                <Badge variant="warning-soft" className="tabular-nums">
                  <Lock aria-hidden="true" /> {lockedWoCount} awaiting PR approval
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        {/* Work order toolbar */}
        <div className="p-4 bg-muted/20 border-b border-border/40 space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <SearchField
              id="wo-search"
              label="Search work orders"
              placeholder="Search work order #, vehicle plate, or repair description..."
              value={woSearchQuery}
              onChange={setWoSearchQuery}
            />

            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Select
                value={woStatusFilter}
                onChange={(e) => setWoStatusFilter(e.target.value)}
                aria-label="Filter by work order status"
                className="h-9 text-sm sm:w-auto"
              >
                <option value="all">All gate states</option>
                <option value="locked">Locked (needs PR approval)</option>
                <option value="unlocked">Unlocked (PR approved)</option>
                <option value="in_maintenance">In maintenance (in shop)</option>
                <option value="completed">Work completed / operational</option>
              </Select>

              <Select
                value={woSortBy}
                onChange={(e) => setWoSortBy(e.target.value as 'number_asc' | 'plate_asc')}
                aria-label="Sort work orders"
                className="h-9 text-sm sm:w-auto"
              >
                <option value="number_asc">Sort: Work order #</option>
                <option value="plate_asc">Sort: Vehicle plate (A–Z)</option>
              </Select>

              {hasWoActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleResetWoFilters}
                  className="h-9 gap-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
                </Button>
              )}
            </div>
          </div>

          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            Showing <strong className="text-foreground">{filteredWorkOrders.length}</strong> of{' '}
            <strong className="text-foreground">{workOrders.length}</strong> work orders
            {hasWoActiveFilters && (
              <Badge variant="primary-soft" className="ml-2">
                Filtered
              </Badge>
            )}
          </p>
        </div>

        <CardContent className="pt-4">
          {workOrders.length === 0 && isInitialLoading ? (
            <ListSkeleton rows={3} label="Loading work orders…" />
          ) : workOrders.length === 0 && loadStatus === 'error' ? (
            <EmptyState
              icon={CloudOff}
              title="Work orders couldn't be loaded"
              description="This list may not be empty. Try loading it again."
              action={
                onRetryLoad && (
                  <Button variant="outline" size="sm" onClick={onRetryLoad}>
                    Retry
                  </Button>
                )
              }
            />
          ) : workOrders.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title="No maintenance work orders"
              description="Repair work orders that need a PR will appear here."
            />
          ) : filteredWorkOrders.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No matching work orders"
              description="No work orders matched your search or filters."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetWoFilters}
                  className="gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm border-collapse">
                  <thead className="bg-muted/50 border-b border-border">
                    <tr>
                      <th scope="col" className={TH}>
                        Work order
                      </th>
                      <th scope="col" className={TH}>
                        Vehicle
                      </th>
                      <th scope="col" className={TH}>
                        Description
                      </th>
                      <th scope="col" className={TH}>
                        Linked PR
                      </th>
                      <th scope="col" className={TH}>
                        Gate
                      </th>
                      <th scope="col" className={cn(TH, 'text-right')}>
                        Next step
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {paginatedWorkOrders.map((wo) => {
                      const linkedPr = prs.find((p) => p.id === wo.linkedPrId);
                      const isLocked = wo.procurementFulfillmentStatus === 'pending_pr_approval';
                      return (
                        <tr key={wo.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3 px-4 font-mono text-xs font-medium text-foreground whitespace-nowrap">
                            {wo.workOrderNumber}
                          </td>
                          <td className="py-3 px-4 font-semibold text-foreground whitespace-nowrap">
                            {wo.vehiclePlate || 'Fleet Unit'}
                          </td>
                          <td className="py-3 px-4 text-muted-foreground">{wo.description}</td>
                          <td className="py-3 px-4 text-xs">
                            <LinkedPrSummary linkedPr={linkedPr} />
                          </td>
                          <td className="py-3 px-4">
                            <GateStatusBadge locked={isLocked} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <WorkOrderAction
                              wo={wo}
                              linkedPr={linkedPr}
                              busy={busyIds.has(wo.id)}
                              onUnlock={(pr) => setPendingDecision({ kind: 'unlock', wo, pr })}
                              onStep={(step) =>
                                setPendingDecision({ kind: 'fulfillment', wo, step })
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="md:hidden space-y-3">
                {paginatedWorkOrders.map((wo) => {
                  const linkedPr = prs.find((p) => p.id === wo.linkedPrId);
                  const isLocked = wo.procurementFulfillmentStatus === 'pending_pr_approval';
                  return (
                    <li
                      key={wo.id}
                      className="p-4 rounded-xl border border-border bg-card space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-sm text-foreground">
                            {wo.workOrderNumber}
                          </p>
                          <p className="text-xs text-muted-foreground font-semibold">
                            {wo.vehiclePlate || 'Fleet Unit'}
                          </p>
                        </div>
                        <GateStatusBadge locked={isLocked} />
                      </div>

                      <p className="text-sm text-foreground">{wo.description}</p>

                      <div className="text-xs py-2 border-y border-border/50 flex flex-wrap justify-between items-center gap-2">
                        <span className="text-muted-foreground">Linked PR</span>
                        <LinkedPrSummary linkedPr={linkedPr} />
                      </div>

                      <WorkOrderAction
                        wo={wo}
                        linkedPr={linkedPr}
                        busy={busyIds.has(wo.id)}
                        fullWidth
                        onUnlock={(pr) => setPendingDecision({ kind: 'unlock', wo, pr })}
                        onStep={(step) => setPendingDecision({ kind: 'fulfillment', wo, step })}
                      />
                    </li>
                  );
                })}
              </ul>

              {filteredWorkOrders.length > 0 && (
                <div className="pt-3 border-t border-border/40 mt-3">
                  <Pagination
                    currentPage={woCurrentPage}
                    totalItems={filteredWorkOrders.length}
                    itemsPerPage={woPageSize}
                    onPageChange={setWoCurrentPage}
                    onItemsPerPageChange={(newSize) => {
                      setWoPageSize(newSize);
                      setWoCurrentPage(1);
                    }}
                    itemsPerPageOptions={[5, 10, 20]}
                  />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={pendingDecision !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDecision(null);
        }}
        onConfirm={confirmPendingDecision}
        variant={pendingDecision?.kind === 'approve_pr' ? 'success' : 'primary'}
        title={
          pendingDecision?.kind === 'approve_pr'
            ? `Approve ${pendingDecision.pr.prNumber}?`
            : pendingDecision?.kind === 'unlock'
              ? `Unlock ${pendingDecision.wo.workOrderNumber}?`
              : pendingDecision?.kind === 'fulfillment'
                ? FULFILLMENT_CONFIRM[pendingDecision.step].title
                : ''
        }
        description={
          pendingDecision?.kind === 'approve_pr'
            ? `You are approving ${formatPeso(pendingDecision.pr.amount)} for ${pendingDecision.pr.department}: ${pendingDecision.pr.purpose}. This is recorded under your name.`
            : pendingDecision?.kind === 'unlock'
              ? `Repair work on ${pendingDecision.wo.vehiclePlate ?? 'this vehicle'} can start, funded by approved ${pendingDecision.pr.prNumber}.`
              : pendingDecision?.kind === 'fulfillment'
                ? FULFILLMENT_CONFIRM[pendingDecision.step].describe(
                    pendingDecision.wo.vehiclePlate ?? pendingDecision.wo.workOrderNumber,
                  )
                : undefined
        }
        confirmText={
          pendingDecision?.kind === 'approve_pr'
            ? 'Approve spend'
            : pendingDecision?.kind === 'unlock'
              ? 'Unlock work order'
              : pendingDecision?.kind === 'fulfillment'
                ? FULFILLMENT_CONFIRM[pendingDecision.step].confirmText
                : 'Confirm'
        }
      />
    </div>
  );
}

function ApproveSpendButton({
  busy,
  onClick,
  className,
}: {
  busy: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button size="sm" variant="success" className={cn('gap-1', className)} loading={busy} onClick={onClick}>
      {!busy && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />} Approve Spend
    </Button>
  );
}
