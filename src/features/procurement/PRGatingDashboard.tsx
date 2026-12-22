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

