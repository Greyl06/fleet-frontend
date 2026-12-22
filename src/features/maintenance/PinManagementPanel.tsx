import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { downloadCsv } from '@/lib/csv';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FolderKanban,
  RefreshCw,
  SearchX,
  PanelLeft,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useActivityLog } from '@/features/activity';
import { useOptionalLov } from '@/features/lov';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SegmentedControl } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/features/auth/AuthContext';
import { cn } from '@/lib/utils';
import {
  BudgetItemFormFields,
  FieldError,
  errorProps,
  focusFirstInvalid,
  inputErrorClass,
  validateBudgetItemFields,
  type BudgetItemFieldErrors,
} from './BudgetItemFormFields';
import { parsePinBudgetCsv, serializePinBudgetCsv } from './pinBudgetCsv';
import {
  type PinBudgetCharge,
  type PinBudgetItem,
  type PinBudgetItemFormData,
  type PinFormData,
  type PinStatus,
  type ProjectPin,
} from './pinTypes';
import {
  calculateBudgetItemTotal,
  calculateDraftItemsTotal,
  calculatePinTotalBudget,
  emptyBudgetItemForm,
  formatCurrency,
} from './pinUtils';

interface PinManagementPanelProps {
  onPinCountChange?: (count: number) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

type PinFieldErrors = Partial<Record<'projectName' | 'pinNumber' | 'form', string>>;

async function persistLineItemToCatalog(
  lov: ReturnType<typeof useOptionalLov>,
  item: PinBudgetItemFormData,
) {
  if (!lov) return;
  const label = item.description.trim();
  if (!label) return;
  const existing = lov.getItems('LINE_ITEMS');
  if (existing.some((entry) => entry.label.trim().toLowerCase() === label.toLowerCase())) {
    return;
  }
  const baseCode =
    label
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 44) || 'LINE_ITEM';
  const usedCodes = new Set(existing.map((entry) => entry.code.toUpperCase()));
  let code = baseCode;
  let suffix = 2;
  while (usedCodes.has(code)) {
    code = `${baseCode}_${suffix++}`;
  }
  // Best-effort: the budget item is already saved; a catalog failure is reported, not thrown.
  try {
    await lov.addItem('LINE_ITEMS', {
      code,
      label,
      status: 'active',
      attrs: {
        budget_type: item.budgetType.trim(),
        uom: item.uom.trim(),
        unit_cost: Number.isFinite(item.unitCost) ? item.unitCost : 0,
        gl_number: item.glNumber.trim(),
        gl_category: item.glCategory.trim(),
        forms: item.forms.trim(),
        remarks: item.remarks.trim(),
      },
    });
  } catch (error) {
    return error instanceof Error ? error.message : 'Line item catalog update failed.';
  }
  return null;
}

function StatusBadge({ status }: { status: PinStatus }) {
  const active = status === 'active';
  return (
    <Badge variant={active ? 'success-soft' : 'neutral'}>
      <span
        aria-hidden="true"
        className={cn('h-1.5 w-1.5 rounded-full', active ? 'bg-success' : 'bg-muted-foreground')}
      />
      {active ? 'Active' : 'Inactive'}
    </Badge>
  );
}

/**
 * Currency amount that never relies on colour alone: negative values keep their minus sign and
 * get a "Credit" word for screen readers, plus the warning tone.
 */
function Amount({
  value,
  peso = false,
  className,
}: {
  value: number;
  peso?: boolean;
  className?: string;
}) {
  const negative = value < 0;
  return (
    <span
      className={cn('font-mono tabular-nums', negative && 'font-semibold text-warning', className)}
    >
      {negative && <span className="sr-only">Credit, </span>}
      {negative ? '−' : ''}
      {peso ? '₱' : ''}
      {formatCurrency(Math.abs(value))}
    </span>
  );
}

const SUMMARY_TONES = {
  neutral: { box: 'border-border/60 bg-background/60', label: 'text-muted-foreground' },
  warning: { box: 'border-warning/30 bg-warning/5', label: 'text-warning' },
  primary: { box: 'border-primary/40 bg-primary/10', label: 'text-primary' },
  success: { box: 'border-success/30 bg-success/5', label: 'text-success' },
} as const;

/** One budget figure on the PIN detail header (label, amount, hint). */
function SummaryTile({
  label,
  tone,
  children,
  hint,
  className,
}: {
  label: string;
  tone: keyof typeof SUMMARY_TONES;
  children: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  const t = SUMMARY_TONES[tone];
  return (
    <div className={cn('rounded-xl border p-3', t.box, className)}>
      <p className={cn('text-xs font-medium', t.label)}>{label}</p>
      <div className="mt-0.5 text-lg font-bold text-foreground">{children}</div>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Sticky table cells for the wide BOQ table. Opaque card background so scrolled columns don't
 * show through; the row hover tint is layered on as a background image so it still matches.
 */
const STICKY_CELL =
  'sticky z-10 bg-card group-hover:bg-[linear-gradient(hsl(var(--muted)/0.3),hsl(var(--muted)/0.3))]';
const STICKY_HEAD =
  'sticky z-20 bg-card bg-[linear-gradient(hsl(var(--muted)/0.5),hsl(var(--muted)/0.5))]';
const STICKY_LEFT = 'left-0 shadow-[inset_-1px_0_0_hsl(var(--border))]';
const STICKY_RIGHT = 'right-0 shadow-[inset_1px_0_0_hsl(var(--border))]';
const TH = 'h-9 px-3 text-xs font-semibold text-muted-foreground whitespace-nowrap';

export function PinManagementPanel({
  onPinCountChange,
  sidebarCollapsed,
  onToggleSidebar,
}: PinManagementPanelProps) {
  const { addLog } = useActivityLog();
  const lov = useOptionalLov();
  const { success: toastSuccess, error: toastError, warning: toastWarning } = useToast();
  const { currentUser } = useAuth();

  const [pins, setPins] = useState<ProjectPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [pinCharges, setPinCharges] = useState<PinBudgetCharge[]>([]);

  // Directory filters & pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PinStatus>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Detail BOQ filters & pagination
  const [itemSearch, setItemSearch] = useState('');
  const [formsFilter, setFormsFilter] = useState<string>('ALL');
  const [budgetTypeFilter, setBudgetTypeFilter] = useState<string>('ALL');
  const [boqPage, setBoqPage] = useState(1);
  const [boqPerPage, setBoqPerPage] = useState(25);
  const [itemToDelete, setItemToDelete] = useState<PinBudgetItem | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [chargesError, setChargesError] = useState<string | null>(null);
  const itemFormRef = useRef<HTMLFormElement>(null);
  const pinDialogRef = useRef<HTMLDivElement>(null);

  // CSV Import/Export
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<Array<{ row: number; message: string }>>([]);

  // PIN Create / Edit Modal
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);
  const [pinForm, setPinForm] = useState<PinFormData>({
    pinNumber: '',
    projectName: '',
    status: 'active',
    items: [],
  });
  const [pinErrors, setPinErrors] = useState<PinFieldErrors>({});

  // Single Item Add / Edit Modal (in BOQ Detail View)
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);
  const [itemForm, setItemForm] = useState<PinBudgetItemFormData>(() => emptyBudgetItemForm([]));
  const [itemBudgetIdTouched, setItemBudgetIdTouched] = useState(false);
  const [itemErrors, setItemErrors] = useState<BudgetItemFieldErrors>({});
  const [itemSavedNotice, setItemSavedNotice] = useState<string | null>(null);
  const [itemCatalogCode, setItemCatalogCode] = useState('');
  const [itemSaveToCatalog, setItemSaveToCatalog] = useState(true);

  // Delete confirmation modal for PIN
  const [pinToDelete, setPinToDelete] = useState<ProjectPin | null>(null);
  const [deletingPin, setDeletingPin] = useState(false);

  const loadPins = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch('/api/pins?includeItems=true');
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to load Project PINs.');
      }
      const loaded = Array.isArray(result) ? (result as ProjectPin[]) : [];
      setPins(loaded);
      onPinCountChange?.(loaded.length);
      setSyncError(null);
    } catch (error) {
      setSyncError(
        error instanceof Error ? error.message : 'Unable to load Project PINs from server.',
      );
    } finally {
      setLoading(false);
    }
  }, [onPinCountChange]);

  useEffect(() => {
    void loadPins();
  }, [loadPins]);

  useEffect(() => {
    if (!selectedPinId) {
      setPinCharges([]);
      setChargesError(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await apiFetch(`/api/pins/${encodeURIComponent(selectedPinId)}/charges`);
        const result = await response.json();
        if (cancelled) return;
        if (!response.ok) throw new Error(result?.error ?? 'Unable to load linked requests.');
        setPinCharges(Array.isArray(result) ? result : []);
        setChargesError(null);
      } catch (error) {
        if (cancelled) return;
        // A failed request is not "no linked requests": say so instead of showing an empty table.
        setPinCharges([]);
        setChargesError(error instanceof Error ? error.message : 'Unable to load linked requests.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedPinId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    setBoqPage(1);
  }, [selectedPinId, itemSearch, formsFilter, budgetTypeFilter]);

  const selectedPin = useMemo(
    () => pins.find((pin) => pin.id === selectedPinId) ?? null,
    [pins, selectedPinId],
  );

  const activePinCount = useMemo(
    () => pins.filter((pin) => pin.status === 'active').length,
    [pins],
  );

  const combinedActiveBudget = useMemo(
    () =>
      calculatePinTotalBudget(
        pins
          .filter((pin) => pin.status === 'active')
          .map((pin) => ({ totalCost: pin.totalBudget })),
      ),
    [pins],
  );

  // ── Directory Filtering & Pagination ──────────────────────────────────────

  const filteredPins = useMemo(() => {
    return pins.filter((pin) => {
      if (statusFilter !== 'all' && pin.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return pin.pinNumber.toLowerCase().includes(q) || pin.projectName.toLowerCase().includes(q);
    });
  }, [pins, search, statusFilter]);

  const safePinPage = Math.min(
    Math.max(1, currentPage),
    Math.max(1, Math.ceil(filteredPins.length / itemsPerPage)),
  );
  const paginatedPins = useMemo(() => {
    const start = (safePinPage - 1) * itemsPerPage;
    return filteredPins.slice(start, start + itemsPerPage);
  }, [filteredPins, safePinPage, itemsPerPage]);

  // ── BOQ Detail Filtering & Pagination ─────────────────────────────────────

  const selectedPinItems = useMemo(() => selectedPin?.items ?? [], [selectedPin]);

  const availableForms = useMemo(() => {
    const set = new Set<string>();
    selectedPinItems.forEach((item) => {
      const code = item.forms.trim().toUpperCase();
      if (code) set.add(code);
    });
    return Array.from(set).sort();
  }, [selectedPinItems]);

  const availableBudgetTypes = useMemo(() => {
    const set = new Set<string>();
    selectedPinItems.forEach((item) => {
      if (item.budgetType.trim()) set.add(item.budgetType.trim());
    });
    return Array.from(set).sort();
  }, [selectedPinItems]);

  const filteredBoqItems = useMemo(() => {
    return selectedPinItems.filter((item) => {
      if (formsFilter !== 'ALL' && item.forms.trim().toUpperCase() !== formsFilter) {
        return false;
      }
      if (budgetTypeFilter !== 'ALL' && item.budgetType.trim() !== budgetTypeFilter) {
        return false;
      }
      if (!itemSearch.trim()) return true;
      const q = itemSearch.trim().toLowerCase();
      return (
        item.budgetId.toLowerCase().includes(q) ||
        item.budgetType.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.remarks.toLowerCase().includes(q) ||
        item.glNumber.toLowerCase().includes(q) ||
        item.glCategory.toLowerCase().includes(q) ||
        item.forms.toLowerCase().includes(q)
      );
    });
  }, [selectedPinItems, formsFilter, budgetTypeFilter, itemSearch]);

  const filteredBoqSubtotal = useMemo(
    () => calculatePinTotalBudget(filteredBoqItems),
    [filteredBoqItems],
  );

  const tsrfSubtotal = useMemo(
    () =>
      calculatePinTotalBudget(
        selectedPinItems.filter((item) => item.forms.trim().toUpperCase() === 'TSRF'),
      ),
    [selectedPinItems],
  );

  const safeBoqPage = Math.min(
    Math.max(1, boqPage),
    Math.max(1, Math.ceil(filteredBoqItems.length / boqPerPage)),
  );
  const paginatedBoqItems = useMemo(() => {
    const start = (safeBoqPage - 1) * boqPerPage;
    return filteredBoqItems.slice(start, start + boqPerPage);
  }, [filteredBoqItems, safeBoqPage, boqPerPage]);

  // ── PIN Create / Edit Modal Handlers ──────────────────────────────────────

  const openCreatePin = () => {
    setEditingPinId(null);
    setPinForm({
      pinNumber: '',
      projectName: '',
      status: 'active',
      items: [],
    });
    setPinErrors({});
    setPinModalOpen(true);
  };

  const openEditPin = (pin: ProjectPin) => {
    const existingItems: PinBudgetItemFormData[] = (pin.items ?? []).map((item) => ({
      budgetId: item.budgetId,
      budgetType: item.budgetType,
      description: item.description,
      quantity: item.quantity,
      uom: item.uom,
      noOfDays: item.noOfDays,
      unitCost: item.unitCost,
      remarks: item.remarks,
      glNumber: item.glNumber,
      glCategory: item.glCategory,
      forms: item.forms,
    }));
    setEditingPinId(pin.id);
    setPinForm({
      pinNumber: pin.pinNumber,
      projectName: pin.projectName,
      status: pin.status,
      items: existingItems,
    });
    setPinErrors({});
    setPinModalOpen(true);
  };

  const draftTotalBudget = useMemo(() => calculateDraftItemsTotal(pinForm.items), [pinForm.items]);

  const validatePinDetails = (): PinFieldErrors => {
    const nextErrors: PinFieldErrors = {};
    if (!pinForm.projectName.trim()) {
      nextErrors.projectName = 'Project Name is required.';
    }
    if (!pinForm.pinNumber.trim()) {
      nextErrors.pinNumber = 'Pin Number is required.';
    }
    return nextErrors;
  };

  const handleSavePin = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const nextErrors = validatePinDetails();
    if (Object.keys(nextErrors).length > 0) {
      setPinErrors(nextErrors);
      focusFirstInvalid(pinDialogRef.current);
      return;
    }

    setPinErrors({});
    setSavingPin(true);
    try {
      const endpoint = editingPinId ? `/api/pins/${encodeURIComponent(editingPinId)}` : '/api/pins';
      const method = editingPinId ? 'PUT' : 'POST';
      const response = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pinForm),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to save Project PIN.');
      }

      const savedPin = result as ProjectPin;
      setPins((prev) => {
        const next = editingPinId
          ? prev.map((p) => (p.id === savedPin.id ? savedPin : p))
          : [savedPin, ...prev];
        onPinCountChange?.(next.length);
        return next;
      });
      addLog({
        module: 'Reference Data',
        action: editingPinId ? 'Updated' : 'Created',
        subject: `PIN: ${savedPin.pinNumber}`,
        description: `${editingPinId ? 'Updated' : 'Created'} Project PIN ${savedPin.pinNumber} (${savedPin.projectName}) with Total Budget ₱${formatCurrency(savedPin.totalBudget)}.`,
        severity: 'success',
        user: currentUser?.name || 'Unknown user',
      });
      toastSuccess(
        editingPinId
          ? `PIN "${savedPin.pinNumber}" updated.`
          : `PIN "${savedPin.pinNumber}" created.`,
      );
      setPinModalOpen(false);
      if (!editingPinId) {
        setSelectedPinId(savedPin.id);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save Project PIN.';
      if (/unique|already exists|pin number/i.test(message)) {
        setPinErrors({ pinNumber: message });
        focusFirstInvalid(pinDialogRef.current);
      } else {
        setPinErrors({ form: message });
      }
    } finally {
      setSavingPin(false);
    }
  };

  const handleDeletePin = async (pin: ProjectPin, permanent = true) => {
    setDeletingPin(true);
    try {
      const response = await apiFetch(
        `/api/pins/${encodeURIComponent(pin.id)}${permanent ? '?permanent=true' : ''}`,
        { method: 'DELETE' },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to delete Project PIN.');
      }

      setPins((prev) => {
        const next = permanent
          ? prev.filter((p) => p.id !== pin.id)
          : prev.map((p) => (p.id === pin.id ? (result as ProjectPin) : p));
        onPinCountChange?.(next.length);
        return next;
      });
      if (selectedPinId === pin.id && permanent) {
        setSelectedPinId(null);
      }
      setPinToDelete(null);
      toastSuccess(`PIN "${pin.pinNumber}" deleted.`);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to delete Project PIN.');
    } finally {
      setDeletingPin(false);
    }
  };

  // ── Single Budget Item Modal Handlers ─────────────────────────────────────

  const openAddBudgetItem = () => {
    if (!selectedPin) return;
    const existingIds = (selectedPin.items ?? []).map((i) => i.budgetId);
    setEditingItemId(null);
    setItemForm(emptyBudgetItemForm(existingIds));
    setItemBudgetIdTouched(false);
    setItemErrors({});
    setItemSavedNotice(null);
    setItemCatalogCode('');
    setItemSaveToCatalog(true);
    setItemModalOpen(true);
  };

  const openEditBudgetItem = (item: PinBudgetItem) => {
    setEditingItemId(item.id);
    setItemForm({
      budgetId: item.budgetId,
      budgetType: item.budgetType,
      description: item.description,
      quantity: item.quantity,
      uom: item.uom,
      noOfDays: item.noOfDays,
      unitCost: item.unitCost,
      remarks: item.remarks,
      glNumber: item.glNumber,
      glCategory: item.glCategory,
      forms: item.forms,
    });
    setItemBudgetIdTouched(true);
    setItemErrors({});
    setItemSavedNotice(null);
    setItemCatalogCode('');
    setItemSaveToCatalog(false);
    setItemModalOpen(true);
  };

  const handleSaveBudgetItem = async (event?: React.FormEvent, keepOpenForAnother = false) => {
    event?.preventDefault();
    if (!selectedPin) return;
    const otherItems = (selectedPin.items ?? []).filter((item) => item.id !== editingItemId);
    const errors = validateBudgetItemFields(itemForm, otherItems);
    if (Object.keys(errors).length > 0) {
      setItemErrors(errors);
      focusFirstInvalid(itemFormRef.current);
      return;
    }

    setItemErrors({});
    setSavingItem(true);
    try {
      const endpoint = editingItemId
        ? `/api/pins/${encodeURIComponent(selectedPin.id)}/items/${encodeURIComponent(editingItemId)}`
        : `/api/pins/${encodeURIComponent(selectedPin.id)}/items`;
      const method = editingItemId ? 'PUT' : 'POST';
      const response = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(itemForm),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to save budget item.');
      }

      const { item: savedItem, totalBudget } = result as {
        item: PinBudgetItem;
        totalBudget: number;
      };
      const nextExistingIds = editingItemId
        ? (selectedPin.items ?? []).map((i) =>
            i.id === savedItem.id ? savedItem.budgetId : i.budgetId,
          )
        : [...(selectedPin.items ?? []).map((i) => i.budgetId), savedItem.budgetId];

      setPins((prev) =>
        prev.map((pin) => {
          if (pin.id !== selectedPin.id) return pin;
          const currentItems = pin.items ?? [];
          const nextItems = editingItemId
            ? currentItems.map((i) => (i.id === savedItem.id ? savedItem : i))
            : [...currentItems, savedItem];
          return {
            ...pin,
            items: nextItems,
            totalBudget,
            itemCount: nextItems.length,
            tsrfItemCount: nextItems.filter((i) => i.forms.trim().toUpperCase() === 'TSRF').length,
          };
        }),
      );
      toastSuccess(
        editingItemId
          ? `Budget item "${savedItem.budgetId}" updated.`
          : `Budget item "${savedItem.budgetId}" added.`,
      );
      if (!editingItemId && !itemCatalogCode && itemSaveToCatalog) {
        void persistLineItemToCatalog(lov, itemForm).then((catalogError) => {
          if (catalogError)
            toastWarning(`Item saved, but not added to the line item catalog: ${catalogError}`);
        });
      }
      if (keepOpenForAnother && !editingItemId) {
        setItemForm(emptyBudgetItemForm(nextExistingIds, savedItem.budgetType));
        setItemBudgetIdTouched(false);
        setItemCatalogCode('');
        setItemSaveToCatalog(true);
        setItemSavedNotice(`Added ${savedItem.budgetId} — ${savedItem.description}`);
      } else {
        setItemModalOpen(false);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save budget item.';
      if (/unique|already exists|budget id/i.test(message)) {
        setItemErrors({ budgetId: message });
        focusFirstInvalid(itemFormRef.current);
      } else {
        setItemErrors({ form: message });
      }
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteBudgetItem = async (item: PinBudgetItem) => {
    if (!selectedPin) return;
    setDeletingItem(true);
    try {
      const response = await apiFetch(
        `/api/pins/${encodeURIComponent(selectedPin.id)}/items/${encodeURIComponent(item.id)}`,
        { method: 'DELETE' },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to delete budget item.');
      }
      const { totalBudget } = result as { id: string; totalBudget: number };
      setPins((prev) =>
        prev.map((pin) => {
          if (pin.id !== selectedPin.id) return pin;
          const nextItems = (pin.items ?? []).filter((i) => i.id !== item.id);
          return {
            ...pin,
            items: nextItems,
            totalBudget,
            itemCount: nextItems.length,
            tsrfItemCount: nextItems.filter((i) => i.forms.trim().toUpperCase() === 'TSRF').length,
          };
        }),
      );
      setItemToDelete(null);
      toastSuccess(`Budget item "${item.budgetId}" removed.`);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to delete budget item.');
    } finally {
      setDeletingItem(false);
    }
  };

  const boqFiltersActive =
    formsFilter !== 'ALL' || budgetTypeFilter !== 'ALL' || itemSearch.trim() !== '';
  const clearBoqFilters = () => {
    setItemSearch('');
    setFormsFilter('ALL');
    setBudgetTypeFilter('ALL');
  };
  const pinFiltersActive = search.trim() !== '' || statusFilter !== 'all';
  const clearPinFilters = () => {
    setSearch('');
    setStatusFilter('all');
  };

  // ── CSV Export / Import Handlers ──────────────────────────────────────────

  const exportPinBoqCsv = () => {
    if (!selectedPin) return;
    downloadCsv(
      `${selectedPin.pinNumber.replace(/[^a-z0-9_-]+/gi, '_')}_boq.csv`,
      serializePinBudgetCsv(filteredBoqItems),
    );
    toastSuccess('Exported PIN budget items to CSV.');
  };

  const importPinBoqCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !selectedPin) return;

    setIsImporting(true);
    setImportErrors([]);
    try {
      const parsed = parsePinBudgetCsv(await file.text());
      if (parsed.errors.length > 0) {
        setImportErrors(parsed.errors);
        toastError(`CSV import found ${parsed.errors.length} error(s). No items were imported.`);
        return;
      }

      const response = await apiFetch(
        `/api/pins/${encodeURIComponent(selectedPin.id)}/items/import`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: parsed.rows }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'CSV import failed.');
      }

      const { items: nextItems, totalBudget } = result as {
        imported: number;
        items: PinBudgetItem[];
        totalBudget: number;
      };
      setPins((prev) =>
        prev.map((pin) =>
          pin.id === selectedPin.id
            ? {
                ...pin,
                items: nextItems,
                totalBudget,
                itemCount: nextItems.length,
                tsrfItemCount: nextItems.filter((i) => i.forms.trim().toUpperCase() === 'TSRF')
                  .length,
              }
            : pin,
        ),
      );
      toastSuccess(`Imported ${parsed.rows.length} budget item(s).`);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to import CSV.');
    } finally {
      setIsImporting(false);
    }
  };

  // Live preview of Total Cost & new PIN Total Budget inside Single Item Modal
  const itemModalLineTotal = calculateBudgetItemTotal(
    itemForm.quantity,
    itemForm.noOfDays,
    itemForm.unitCost,
  );
  const itemModalProjectedPinTotal = useMemo(() => {
    if (!selectedPin) return itemModalLineTotal;
    const otherItems = (selectedPin.items ?? []).filter((i) => i.id !== editingItemId);
    return calculatePinTotalBudget([...otherItems, { totalCost: itemModalLineTotal }]);
  }, [selectedPin, editingItemId, itemModalLineTotal]);

  // ── Render: BOQ Detail Workspace ──────────────────────────────────────────

  if (selectedPin) {
    const formsOptions = [
      { value: 'ALL', label: 'All forms' },
      { value: 'TSRF', label: 'TSRF', count: selectedPin.tsrfItemCount },
      ...availableForms.filter((f) => f !== 'TSRF').map((code) => ({ value: code, label: code })),
    ];
    return (
      <div className="space-y-4">
        {syncError && (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {syncError}
          </p>
        )}

        {importErrors.length > 0 && (
          <section
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <p>CSV import was not applied. Fix these rows and try again:</p>
            <ul className="mt-1 list-inside list-disc">
              {importErrors.slice(0, 10).map((err, index) => (
                <li key={`${err.row}-${index}`}>
                  Row {err.row}: {err.message}
                </li>
              ))}
            </ul>
            {importErrors.length > 10 && <p>And {importErrors.length - 10} more error(s).</p>}
          </section>
        )}

        {/* Project Details Header Card */}
        <div className="p-4 rounded-2xl border border-border/70 bg-card/60 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onToggleSidebar}
                className="hidden lg:inline-flex text-muted-foreground hover:text-foreground"
                aria-label={sidebarCollapsed ? 'Show catalog sidebar' : 'Hide catalog sidebar'}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? 'Show catalog sidebar' : 'Hide catalog sidebar'}
              >
                {sidebarCollapsed ? (
                  <PanelLeft className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedPinId(null);
                  setImportErrors([]);
                  clearBoqFilters();
                }}
                className="gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to Project PINs
              </Button>
              <StatusBadge status={selectedPin.status} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openEditPin(selectedPin)}
                className="gap-1.5"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit PIN details
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={exportPinBoqCsv}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </Button>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={importPinBoqCsv}
                aria-label="Import PIN budget items CSV"
                tabIndex={-1}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => csvInputRef.current?.click()}
                loading={isImporting}
                className="gap-1.5"
              >
                {!isImporting && <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                {isImporting ? 'Importing…' : 'Import CSV'}
              </Button>
              <Button type="button" size="sm" onClick={openAddBudgetItem} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Budget Item
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 pt-1">
            <div className="sm:col-span-2 xl:col-span-2 rounded-xl border border-border/60 bg-background/60 p-3">
              <p className="text-xs font-medium text-muted-foreground">Project</p>
              <h2 className="text-base font-bold text-foreground mt-0.5 break-words">
                {selectedPin.projectName}
              </h2>
              <p className="text-xs font-mono text-primary mt-1 break-all">
                {selectedPin.pinNumber}
              </p>
            </div>

            <SummaryTile label="Pending (not deducted)" tone="warning" hint="In review requests">
              <Amount value={selectedPin.pendingBudget ?? 0} peso className="text-base" />
            </SummaryTile>

            <SummaryTile
              label="Total budget (auto)"
              tone="primary"
              hint={
                <>
                  {selectedPinItems.length} line item{selectedPinItems.length === 1 ? '' : 's'} ·
                  TSRF <Amount value={tsrfSubtotal} peso />
                </>
              }
            >
              <Amount value={selectedPin.totalBudget} peso className="font-extrabold" />
            </SummaryTile>

            <SummaryTile
              label="Remaining budget"
              tone="success"
              hint={
                <>
                  Deducted (approved/completed):{' '}
                  <Amount value={selectedPin.deductedBudget ?? 0} peso />
                </>
              }
            >
              <Amount
                value={selectedPin.remainingBudget ?? selectedPin.totalBudget}
                peso
                className="font-extrabold"
              />
            </SummaryTile>
          </div>
        </div>

        {/* BOQ Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[min(100%,220px)] max-w-sm">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search budget items"
                placeholder="Search Budget ID, description, GL, remarks..."
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                className="pl-8 pr-8 h-9 text-xs"
              />
              {itemSearch && (
                <button
                  aria-label="Clear search"
                  type="button"
                  onClick={() => setItemSearch('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <SegmentedControl
              label="Filter by form"
              size="sm"
              options={formsOptions}
              value={formsFilter}
              onValueChange={setFormsFilter}
            />

            <Select
              aria-label="Filter by budget type"
              value={budgetTypeFilter}
              onChange={(e) => setBudgetTypeFilter(e.target.value)}
              className="h-9 w-auto min-w-[10rem] text-xs"
            >
              <option value="ALL">All budget types</option>
              {availableBudgetTypes.map((bt) => (
                <option key={bt} value={bt}>
                  {bt}
                </option>
              ))}
            </Select>
          </div>

          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            Showing <strong>{filteredBoqItems.length}</strong> of {selectedPinItems.length} items
          </p>
        </div>

        {/* BOQ table: scrolls sideways on small screens; Budget ID and Actions stay pinned. */}
        {selectedPinItems.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="No budget items yet"
            description="Add line items one by one or import them from a CSV. The PIN total updates automatically."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" size="sm" onClick={openAddBudgetItem} className="gap-1.5">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Budget Item
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => csvInputRef.current?.click()}
                  disabled={isImporting}
                  className="gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Import CSV
                </Button>
              </div>
            }
          />
        ) : filteredBoqItems.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No budget items match your filters"
            description="Try a different search, form or budget type."
            action={
              <Button type="button" size="sm" variant="outline" onClick={clearBoqFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="rounded-xl border border-border overflow-hidden bg-card">
            <div className="overflow-x-auto">
              <table className="w-full caption-bottom text-xs">
                <caption className="sr-only">
                  Budget items for {selectedPin.pinNumber}. Scroll sideways to see all columns.
                </caption>
                <thead className="bg-muted/50 border-b border-border">
                  <tr>
                    <th scope="col" className={cn(TH, 'text-left', STICKY_HEAD, STICKY_LEFT)}>
                      Budget ID
                    </th>
                    <th scope="col" className={cn(TH, 'text-left')}>
                      Budget type
                    </th>
                    <th scope="col" className={cn(TH, 'text-left min-w-[200px]')}>
                      Items / description
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      Quantity
                    </th>
                    <th scope="col" className={cn(TH, 'text-left')}>
                      UOM
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      No. of days
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      Unit cost
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      Total cost
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      Pending
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      Deducted
                    </th>
                    <th scope="col" className={cn(TH, 'text-right')}>
                      Remaining
                    </th>
                    <th scope="col" className={cn(TH, 'text-left min-w-[160px]')}>
                      Remarks
                    </th>
                    <th scope="col" className={cn(TH, 'text-left')}>
                      GL number
                    </th>
                    <th scope="col" className={cn(TH, 'text-left min-w-[160px]')}>
                      GL category
                    </th>
                    <th scope="col" className={cn(TH, 'text-left')}>
                      Forms
                    </th>
                    <th scope="col" className={cn(TH, 'text-right', STICKY_HEAD, STICKY_RIGHT)}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBoqItems.map((item) => {
                    const isTsrf = item.forms.trim().toUpperCase() === 'TSRF';
                    return (
                      <tr
                        key={item.id}
                        className="group border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                      >
                        <th
                          scope="row"
                          className={cn(
                            'px-3 py-2.5 text-left font-mono font-semibold text-foreground whitespace-nowrap',
                            STICKY_CELL,
                            STICKY_LEFT,
                          )}
                        >
                          {item.budgetId}
                        </th>
                        <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                          {item.budgetType}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-foreground">
                          {item.description}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          {item.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                          {item.uom || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          {item.noOfDays}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap text-foreground">
                          <Amount value={item.unitCost} />
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap font-semibold text-foreground">
                          <Amount value={item.totalCost} />
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap text-warning">
                          <Amount value={item.pendingCost ?? 0} />
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                          <Amount value={item.deductedCost ?? 0} />
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap font-semibold text-success">
                          <Amount value={item.remainingBudget ?? item.totalCost} />
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{item.remarks || '—'}</td>
                        <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                          {item.glNumber || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {item.glCategory || '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {item.forms ? (
                            <Badge
                              variant={isTsrf ? 'primary-soft' : 'outline'}
                              className="font-mono text-[11px]"
                            >
                              {item.forms}
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td
                          className={cn(
                            'px-2 py-1.5 text-right whitespace-nowrap',
                            STICKY_CELL,
                            STICKY_RIGHT,
                          )}
                        >
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEditBudgetItem(item)}
                              className="text-muted-foreground hover:text-primary hover:bg-primary/10"
                              aria-label={`Edit budget item ${item.budgetId}`}
                              title="Edit budget item"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setItemToDelete(item)}
                              className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              aria-label={`Delete budget item ${item.budgetId}`}
                              title="Delete budget item"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-muted/40 border-t border-border font-semibold">
                  {boqFiltersActive && (
                    <tr>
                      <td colSpan={7} className="px-3 py-2 text-right text-muted-foreground">
                        Filtered subtotal:
                      </td>
                      <td className="px-3 py-2 text-right text-foreground whitespace-nowrap">
                        <Amount value={filteredBoqSubtotal} peso />
                      </td>
                      <td colSpan={8} />
                    </tr>
                  )}
                  <tr>
                    <td colSpan={7} className="px-3 py-2.5 text-right text-foreground">
                      Total PIN budget:
                    </td>
                    <td className="px-3 py-2.5 text-right text-sm font-extrabold text-primary whitespace-nowrap">
                      <Amount value={selectedPin.totalBudget} peso />
                    </td>
                    <td colSpan={8} />
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="border-t border-border px-3 py-1 bg-card/60">
              <Pagination
                currentPage={safeBoqPage}
                totalItems={filteredBoqItems.length}
                itemsPerPage={boqPerPage}
                onPageChange={setBoqPage}
                onItemsPerPageChange={(size) => {
                  setBoqPerPage(size);
                  setBoqPage(1);
                }}
                itemsPerPageOptions={[10, 25, 50, 100]}
              />
            </div>
          </div>
        )}

        {/* Linked Requests & Budget Ledger */}
        <section
          aria-labelledby="pin-ledger-heading"
          className="rounded-xl border border-border overflow-hidden"
        >
          <h3
            id="pin-ledger-heading"
            className="px-3 py-2 border-b border-border bg-muted/40 text-sm font-semibold text-foreground"
          >
            Linked requests &amp; budget ledger{' '}
            <span className="font-normal text-muted-foreground tabular-nums">
              ({pinCharges.length})
            </span>
          </h3>
          {chargesError ? (
            <p className="px-3 py-4 text-sm text-destructive">
              Couldn&rsquo;t load linked requests: {chargesError}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    {[
                      'Request #',
                      'Form',
                      'BOQ item',
                      'Requestor',
                      'Status',
                      'Budget impact',
                      'Amount',
                    ].map((heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className={cn(
                          'h-8 px-3 font-semibold whitespace-nowrap',
                          heading === 'Amount' ? 'text-right' : 'text-left',
                        )}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pinCharges.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-muted-foreground py-6">
                        No requests have been charged to this PIN yet.
                      </td>
                    </tr>
                  ) : (
                    pinCharges.map((charge) => (
                      <tr key={charge.id} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 font-mono font-semibold text-primary whitespace-nowrap">
                          {charge.submissionNumber}
                        </td>
                        <td className="px-3 py-2">{charge.formName}</td>
                        <td className="px-3 py-2">
                          <span className="font-mono">{charge.budgetId}</span> ·{' '}
                          {charge.itemDescription}
                        </td>
                        <td className="px-3 py-2">{charge.createdByName}</td>
                        <td className="px-3 py-2 capitalize">
                          {charge.submissionStatus.replace(/_/g, ' ')}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              charge.chargeState === 'deducted'
                                ? 'success-soft'
                                : charge.chargeState === 'pending'
                                  ? 'warning-soft'
                                  : 'neutral'
                            }
                          >
                            {charge.chargeState === 'deducted'
                              ? 'Deducted'
                              : charge.chargeState === 'pending'
                                ? 'Pending — not deducted'
                                : 'Released'}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                          <Amount value={charge.amount} peso />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Single Budget Item Add/Edit Modal */}
        <Dialog
          open={itemModalOpen}
          onOpenChange={(isOpen) => !isOpen && !savingItem && setItemModalOpen(false)}
          className="max-w-3xl"
          showCloseButton={!savingItem}
        >
          <div className="mb-4 pr-8">
            <DialogTitle className="text-lg">
              {editingItemId ? 'Edit Budget Line Item' : 'Add Budget Line Item'}
            </DialogTitle>
            <p className="text-xs text-muted-foreground">
              PIN: <span className="font-mono font-semibold">{selectedPin.pinNumber}</span> ·{' '}
              {selectedPin.projectName}
            </p>
          </div>

          <form
            ref={itemFormRef}
            noValidate
            onSubmit={(e) => void handleSaveBudgetItem(e, false)}
            className="space-y-4"
          >
            {itemErrors.form && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                {itemErrors.form}
              </div>
            )}

            {itemSavedNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs font-medium text-success"
              >
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{itemSavedNotice}</span>
              </div>
            )}

            <BudgetItemFormFields
              idPrefix="boq-item"
              value={itemForm}
              onChange={setItemForm}
              errors={itemErrors}
              onClearError={(field) => setItemErrors((prev) => ({ ...prev, [field]: undefined }))}
              existingItems={(selectedPin.items ?? []).filter((item) => item.id !== editingItemId)}
              budgetIdTouched={itemBudgetIdTouched}
              onBudgetIdTouched={() => setItemBudgetIdTouched(true)}
              allowAutoSuggestBudgetId={!editingItemId}
              autoFocusDescription={!editingItemId}
              projectedPinTotal={itemModalProjectedPinTotal}
              showCatalogPicker={!editingItemId}
              selectedCatalogCode={itemCatalogCode}
              onSelectCatalogCode={setItemCatalogCode}
              saveToCatalog={itemSaveToCatalog}
              onSaveToCatalogChange={!editingItemId ? setItemSaveToCatalog : undefined}
            />

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border/50">
              <Button
                type="button"
                variant="outline"
                onClick={() => setItemModalOpen(false)}
                disabled={savingItem}
              >
                Cancel
              </Button>
              <div className="flex flex-col sm:flex-row gap-2">
                {!editingItemId && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleSaveBudgetItem(undefined, true)}
                    disabled={savingItem}
                  >
                    Save &amp; Add Another
                  </Button>
                )}
                <Button type="submit" loading={savingItem}>
                  {editingItemId ? 'Save Budget Item' : 'Add Budget Item'}
                </Button>
              </div>
            </div>
          </form>
        </Dialog>

        {/* Delete budget item: one confirmation step that names the item. */}
        <ConfirmDialog
          open={Boolean(itemToDelete)}
          onOpenChange={(isOpen) => !isOpen && !deletingItem && setItemToDelete(null)}
          onConfirm={() => {
            if (itemToDelete) void handleDeleteBudgetItem(itemToDelete);
          }}
          variant="destructive"
          icon={Trash2}
          title={`Delete budget item ${itemToDelete?.budgetId ?? ''}?`}
          description={
            <>
              <strong className="text-foreground">{itemToDelete?.description}</strong> (
              <Amount value={itemToDelete?.totalCost ?? 0} peso />) will be removed from PIN{' '}
              <span className="font-mono">{selectedPin.pinNumber}</span> and the PIN total will be
              recalculated.
            </>
          }
          confirmText="Delete item"
          isLoading={deletingItem}
        />

        {/* Edit PIN Modal (reused from directory) */}
        <PinCreateEditDialog
          open={pinModalOpen}
          editingPinId={editingPinId}
          savingPin={savingPin}
          pinForm={pinForm}
          setPinForm={setPinForm}
          pinErrors={pinErrors}
          setPinErrors={setPinErrors}
          draftTotalBudget={draftTotalBudget}
          validatePinDetails={validatePinDetails}
          onClose={() => setPinModalOpen(false)}
          onSubmit={handleSavePin}
          containerRef={pinDialogRef}
        />
      </div>
    );
  }

  // ── Render: PIN Directory View ────────────────────────────────────────────

  const directoryHeadClass =
    'h-10 px-4 text-xs font-semibold text-muted-foreground whitespace-nowrap';

  return (
    <div className="space-y-4">
      {syncError && pins.length > 0 && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {syncError}
        </p>
      )}

      {/* Overview Header Card */}
      <div className="p-4 rounded-2xl border border-border/70 bg-card/60 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onToggleSidebar}
              className="hidden lg:inline-flex text-muted-foreground hover:text-foreground"
              aria-label={
                sidebarCollapsed ? 'Show catalog sidebar' : 'Hide catalog sidebar for wider view'
              }
              aria-expanded={!sidebarCollapsed}
              title={
                sidebarCollapsed ? 'Show catalog sidebar' : 'Hide catalog sidebar for wider view'
              }
            >
              {sidebarCollapsed ? (
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
            <div className="flex items-center gap-2.5 min-w-0">
              <FolderKanban className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-foreground">Project PINs</h2>
                  <Badge variant="outline" className="font-mono text-[11px] px-1.5 py-0">
                    PROJECT_PINS
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Create Project PINs with BOQ budget items; Total Budget updates automatically from
                  line item quantities and unit costs.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto text-xs">
            <Badge variant="neutral" className="tabular-nums">
              Total: <span className="text-foreground">{pins.length}</span>
            </Badge>
            <Badge variant="success-soft" className="tabular-nums">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
              {activePinCount} Active
            </Badge>
            <Badge variant="primary-soft" className="font-mono tabular-nums">
              <span className="sr-only">Combined active budget: </span>₱
              {formatCurrency(combinedActiveBudget)}
            </Badge>
            <Button
              id="btn-create-pin"
              type="button"
              size="sm"
              onClick={openCreatePin}
              className="gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create PIN</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Directory Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 max-w-xl">
          <div className="relative flex-1 min-w-[min(100%,200px)]">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="pin-search"
              type="search"
              aria-label="Search Project PINs"
              placeholder="Search PIN number or project name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-8 h-9 text-xs"
            />
            {search && (
              <button
                aria-label="Clear search"
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PinStatus)}
            className="h-9 w-auto text-xs"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </Select>
        </div>

        <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
          Showing <strong>{filteredPins.length}</strong> of {pins.length} PINs
        </p>
      </div>

      {/* PIN Directory: loading / error / empty / no-matches / table */}
      {loading && pins.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-border bg-card p-3 space-y-2"
          aria-label="Loading Project PINs"
        >
          <span className="sr-only">Loading Project PINs…</span>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 py-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="hidden sm:block h-4 w-24" />
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          ))}
        </div>
      ) : syncError && pins.length === 0 ? (
        <EmptyState
          tone="error"
          title="Couldn't load Project PINs"
          description={syncError}
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadPins()}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          }
        />
      ) : pins.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No Project PINs yet"
          description="Create a PIN to start tracking its BOQ budget items."
          action={
            <Button type="button" size="sm" onClick={openCreatePin} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create your first PIN
            </Button>
          }
        />
      ) : filteredPins.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No PINs match your filters"
          description="Try a different PIN number, project name or status."
          action={
            <Button type="button" size="sm" variant="outline" onClick={clearPinFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="rounded-xl border border-border overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full caption-bottom text-sm">
              <thead className="bg-muted/40 border-b border-border">
                <tr>
                  <th scope="col" className={cn(directoryHeadClass, 'text-left')}>
                    Pin Number
                  </th>
                  <th scope="col" className={cn(directoryHeadClass, 'text-left')}>
                    Project Name
                  </th>
                  <th scope="col" className={cn(directoryHeadClass, 'text-left')}>
                    Budget Items
                  </th>
                  <th scope="col" className={cn(directoryHeadClass, 'text-right')}>
                    Total Budget
                  </th>
                  <th scope="col" className={cn(directoryHeadClass, 'text-right')}>
                    Remaining Budget
                  </th>
                  <th scope="col" className={cn(directoryHeadClass, 'text-left')}>
                    Status
                  </th>
                  <th scope="col" className={cn(directoryHeadClass, 'text-right')}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedPins.map((pin) => (
                  <tr
                    key={pin.id}
                    className="border-b border-border last:border-0 hover:bg-muted/40 transition-colors cursor-pointer"
                    onClick={() => setSelectedPinId(pin.id)}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                      {pin.pinNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground min-w-[180px]">
                      {pin.projectName}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold tabular-nums text-foreground">
                          {pin.itemCount}
                        </span>
                        {pin.tsrfItemCount > 0 && (
                          <Badge
                            variant="primary-soft"
                            className="text-[11px] font-mono px-1.5 py-0"
                          >
                            {pin.tsrfItemCount} TSRF
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-foreground whitespace-nowrap">
                      <Amount value={pin.totalBudget} peso />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="font-semibold text-success">
                        <Amount value={pin.remainingBudget ?? pin.totalBudget} peso />
                      </div>
                      {(pin.pendingBudget ?? 0) > 0 && (
                        <div className="text-[11px] text-warning">
                          Pending: <Amount value={pin.pendingBudget ?? 0} peso />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={pin.status} />
                    </td>
                    <td
                      className="px-4 py-2 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedPinId(pin.id)}
                          aria-label={`Manage BOQ for ${pin.pinNumber}`}
                        >
                          Manage BOQ
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEditPin(pin)}
                          className="text-muted-foreground hover:text-primary hover:bg-primary/10"
                          aria-label={`Edit PIN ${pin.pinNumber}`}
                          title="Edit PIN"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setPinToDelete(pin)}
                          className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          aria-label={`Delete PIN ${pin.pinNumber}`}
                          title="Delete PIN"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border px-3 py-1 bg-card/60">
            <Pagination
              currentPage={safePinPage}
              totalItems={filteredPins.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(size) => {
                setItemsPerPage(size);
                setCurrentPage(1);
              }}
              itemsPerPageOptions={[10, 25, 50, 100]}
            />
          </div>
        </div>
      )}

      {/* Create / Edit PIN Modal */}
      <PinCreateEditDialog
        open={pinModalOpen}
        editingPinId={editingPinId}
        savingPin={savingPin}
        pinForm={pinForm}
        setPinForm={setPinForm}
        pinErrors={pinErrors}
        setPinErrors={setPinErrors}
        draftTotalBudget={draftTotalBudget}
        validatePinDetails={validatePinDetails}
        onClose={() => setPinModalOpen(false)}
        onSubmit={handleSavePin}
        containerRef={pinDialogRef}
      />

      {/* Delete PIN: one confirmation step that names the PIN and what goes with it. */}
      <ConfirmDialog
        open={Boolean(pinToDelete)}
        onOpenChange={(isOpen) => !isOpen && !deletingPin && setPinToDelete(null)}
        onConfirm={() => {
          if (pinToDelete) void handleDeletePin(pinToDelete, true);
        }}
        variant="destructive"
        icon={Trash2}
        title={`Delete PIN ${pinToDelete?.pinNumber ?? ''}?`}
        description={
          <>
            <strong className="text-foreground">{pinToDelete?.projectName}</strong> and all{' '}
            <strong className="text-foreground">{pinToDelete?.itemCount ?? 0}</strong> budget line
            item{pinToDelete?.itemCount === 1 ? '' : 's'} will be permanently removed. This
            can&rsquo;t be undone.
          </>
        }
        confirmText="Delete PIN"
        cancelText="Cancel"
        isLoading={deletingPin}
      />
    </div>
  );
}

interface PinCreateEditDialogProps {
  open: boolean;
  editingPinId: string | null;
  savingPin: boolean;
  pinForm: PinFormData;
  setPinForm: React.Dispatch<React.SetStateAction<PinFormData>>;
  pinErrors: PinFieldErrors;
  setPinErrors: React.Dispatch<React.SetStateAction<PinFieldErrors>>;
  draftTotalBudget: number;
  validatePinDetails: () => PinFieldErrors;
  onClose: () => void;
  onSubmit: (event?: React.FormEvent) => void;
  /** Wraps the dialog body; used to focus the first invalid field after a failed submit. */
  containerRef: React.RefObject<HTMLDivElement | null>;
}

function PinCreateEditDialog({
  open,
  editingPinId,
  savingPin,
  pinForm,
  setPinForm,
  pinErrors,
  setPinErrors,
  draftTotalBudget,
  validatePinDetails,
  onClose,
  onSubmit,
  containerRef,
}: PinCreateEditDialogProps) {
  const lov = useOptionalLov();
  const { warning: toastWarning } = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [itemComposerMode, setItemComposerMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingDraftIndex, setEditingDraftIndex] = useState<number | null>(null);
  const [draftItem, setDraftItem] = useState<PinBudgetItemFormData>(() => emptyBudgetItemForm([]));
  const [draftItemErrors, setDraftItemErrors] = useState<BudgetItemFieldErrors>({});
  const [draftBudgetIdTouched, setDraftBudgetIdTouched] = useState(false);
  const [lastAddedNotice, setLastAddedNotice] = useState<string | null>(null);
  const [draftCatalogCode, setDraftCatalogCode] = useState('');
  const [draftSaveToCatalog, setDraftSaveToCatalog] = useState(true);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setItemComposerMode('closed');
    setEditingDraftIndex(null);
    setDraftItem(emptyBudgetItemForm(pinForm.items.map((item) => item.budgetId)));
    setDraftItemErrors({});
    setDraftBudgetIdTouched(false);
    setLastAddedNotice(null);
    setDraftCatalogCode('');
    setDraftSaveToCatalog(true);
    // Reset wizard state only when opening or switching PIN target
  }, [open, editingPinId]);

  const goToStep2 = () => {
    const errors = validatePinDetails();
    if (Object.keys(errors).length > 0) {
      setPinErrors(errors);
      focusFirstInvalid(containerRef.current);
      return;
    }
    setPinErrors({});
    setStep(2);
  };

  const openAddItemComposer = () => {
    const existingIds = pinForm.items.map((item) => item.budgetId);
    const lastType = pinForm.items[pinForm.items.length - 1]?.budgetType || 'Initial Budget';
    setEditingDraftIndex(null);
    setDraftItem(emptyBudgetItemForm(existingIds, lastType));
    setDraftBudgetIdTouched(false);
    setDraftItemErrors({});
    setLastAddedNotice(null);
    setDraftCatalogCode('');
    setDraftSaveToCatalog(true);
    setItemComposerMode('add');
  };

  const openEditItemComposer = (index: number) => {
    const target = pinForm.items[index];
    if (!target) return;
    setEditingDraftIndex(index);
    setDraftItem({ ...target });
    setDraftBudgetIdTouched(true);
    setDraftItemErrors({});
    setLastAddedNotice(null);
    setDraftCatalogCode('');
    setDraftSaveToCatalog(false);
    setItemComposerMode('edit');
  };

  const closeItemComposer = () => {
    setItemComposerMode('closed');
    setEditingDraftIndex(null);
    setDraftItemErrors({});
    setLastAddedNotice(null);
  };

  const existingItemsExcludingEdited = useMemo(
    () => pinForm.items.filter((_, idx) => idx !== editingDraftIndex),
    [pinForm.items, editingDraftIndex],
  );

  const projectedPinTotal = useMemo(() => {
    const currentLineTotal = calculateBudgetItemTotal(
      draftItem.quantity,
      draftItem.noOfDays,
      draftItem.unitCost,
    );
    const otherTotal = calculateDraftItemsTotal(existingItemsExcludingEdited);
    return calculatePinTotalBudget([{ totalCost: otherTotal }, { totalCost: currentLineTotal }]);
  }, [draftItem.quantity, draftItem.noOfDays, draftItem.unitCost, existingItemsExcludingEdited]);

  const handleSaveComposerItem = (keepOpenForAnother: boolean) => {
    const errors = validateBudgetItemFields(draftItem, existingItemsExcludingEdited);
    if (Object.keys(errors).length > 0) {
      setDraftItemErrors(errors);
      focusFirstInvalid(containerRef.current);
      return;
    }

    const cleanedItem: PinBudgetItemFormData = {
      ...draftItem,
      budgetId: draftItem.budgetId.trim(),
      budgetType: draftItem.budgetType.trim(),
      description: draftItem.description.trim(),
    };

    if (itemComposerMode === 'edit' && editingDraftIndex !== null) {
      setPinForm((prev) => ({
        ...prev,
        items: prev.items.map((item, idx) => (idx === editingDraftIndex ? cleanedItem : item)),
      }));
      closeItemComposer();
      return;
    }

    const nextItems = [...pinForm.items, cleanedItem];
    setPinForm((prev) => ({ ...prev, items: nextItems }));
    if (!draftCatalogCode && draftSaveToCatalog) {
      void persistLineItemToCatalog(lov, cleanedItem).then((catalogError) => {
        if (catalogError)
          toastWarning(`Item saved, but not added to the line item catalog: ${catalogError}`);
      });
    }
    if (keepOpenForAnother) {
      setDraftItem(
        emptyBudgetItemForm(
          nextItems.map((item) => item.budgetId),
          cleanedItem.budgetType,
        ),
      );
      setDraftBudgetIdTouched(false);
      setDraftItemErrors({});
      setDraftCatalogCode('');
      setDraftSaveToCatalog(true);
      setLastAddedNotice(`Added ${cleanedItem.budgetId} — ${cleanedItem.description}`);
    } else {
      closeItemComposer();
    }
  };

  const removeDraftRow = (index: number) => {
    setPinForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index),
    }));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => !isOpen && !savingPin && onClose()}
      className="max-w-3xl"
      showCloseButton={!savingPin}
      closeOnEscape={!savingPin}
    >
      <div ref={containerRef}>
        {/* Dialog Header */}
        <div className="mb-4 pr-8">
          <DialogTitle className="text-lg">
            {editingPinId ? 'Edit Project PIN' : 'Create Project PIN'}
          </DialogTitle>
        </div>

        {/* 2-Step Progress Indicator */}
        <nav aria-label="PIN creation steps" className="grid grid-cols-2 gap-2.5 mb-4">
          <button
            type="button"
            onClick={() => {
              if (itemComposerMode === 'closed') setStep(1);
            }}
            disabled={itemComposerMode !== 'closed'}
            aria-current={step === 1 ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors',
              step === 1
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground',
              itemComposerMode !== 'closed' && 'opacity-60 cursor-not-allowed',
            )}
          >
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                step === 1 ? 'bg-primary text-primary-foreground' : 'bg-success/15 text-success',
              )}
            >
              {step === 1 ? '1' : <Check className="h-3.5 w-3.5" aria-label="Done" />}
            </span>
            <p className="text-xs font-bold truncate">1. Project Details</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (step === 1) goToStep2();
            }}
            aria-current={step === 2 ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors',
              step === 2
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground',
            )}
          >
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                step === 2
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              2
            </span>
            <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
              <p className="text-xs font-bold truncate">2. Budget Items</p>
              <span className="rounded-full bg-background/80 border border-border/60 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                {pinForm.items.length === 0
                  ? 'Optional'
                  : `${pinForm.items.length} · ₱${formatCurrency(draftTotalBudget)}`}
              </span>
            </div>
          </button>
        </nav>

        {pinErrors.form && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
          >
            {pinErrors.form}
          </div>
        )}

        {/* STEP 1: Project Details */}
        {step === 1 && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              goToStep2();
            }}
            className="space-y-4"
          >
            <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="pin-project-name" className="text-sm font-semibold">
                  Project Name{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                  <span className="sr-only">(required)</span>
                </Label>
                <Input
                  id="pin-project-name"
                  autoFocus
                  value={pinForm.projectName}
                  {...errorProps('pin-project-name', pinErrors.projectName)}
                  className={cn('h-10 text-sm', inputErrorClass(pinErrors.projectName))}
                  onChange={(e) => {
                    setPinErrors((prev) => ({ ...prev, projectName: undefined, form: undefined }));
                    setPinForm((prev) => ({ ...prev, projectName: e.target.value }));
                  }}
                  placeholder="e.g. 2026 PMFTC BA Deployment - MB TTKD Festival 2026"
                  required
                />
                <FieldError id="pin-project-name-error" message={pinErrors.projectName} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="pin-number" className="text-sm font-semibold">
                    Pin Number{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                    <span className="sr-only">(required)</span>
                  </Label>
                  <Input
                    id="pin-number"
                    value={pinForm.pinNumber}
                    {...errorProps('pin-number', pinErrors.pinNumber)}
                    className={cn('h-10 text-sm font-mono', inputErrorClass(pinErrors.pinNumber))}
                    onChange={(e) => {
                      setPinErrors((prev) => ({ ...prev, pinNumber: undefined, form: undefined }));
                      setPinForm((prev) => ({ ...prev, pinNumber: e.target.value }));
                    }}
                    placeholder="e.g. 2100.PMFT.BH08.RG05.2610-020"
                    required
                  />
                  <FieldError id="pin-number-error" message={pinErrors.pinNumber} />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="pin-status" className="text-sm font-semibold">
                      Status
                    </Label>
                    <StatusBadge status={pinForm.status} />
                  </div>
                  <Select
                    id="pin-status"
                    value={pinForm.status}
                    onChange={(e) =>
                      setPinForm((prev) => ({ ...prev, status: e.target.value as PinStatus }))
                    }
                    className="h-10 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </Select>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border/50">
              <Button type="button" variant="outline" onClick={onClose} disabled={savingPin}>
                Cancel
              </Button>
              <div className="flex flex-col sm:flex-row gap-2">
                {editingPinId ? (
                  <>
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={savingPin}
                      className="gap-1.5"
                    >
                      <span>Next: Manage Budget Items</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <Button type="button" onClick={() => void onSubmit()} loading={savingPin}>
                      Save PIN Changes
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void onSubmit()}
                      loading={savingPin}
                    >
                      Create PIN Without Items
                    </Button>
                    <Button type="submit" disabled={savingPin} className="gap-1.5">
                      <span>Next: Add Budget Items</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </form>
        )}

        {/* STEP 2: Budget Items */}
        {step === 2 && (
          <div className="space-y-4">
            {/* PIN Context Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground truncate">{pinForm.projectName}</p>
                <p className="text-xs font-mono text-primary mt-0.5">{pinForm.pinNumber}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="text-xs font-medium text-muted-foreground">
                    {pinForm.items.length} budget item{pinForm.items.length === 1 ? '' : 's'}
                  </p>
                  <p className="text-base font-extrabold font-mono tabular-nums text-foreground">
                    ₱{formatCurrency(draftTotalBudget)}
                  </p>
                </div>
              </div>
            </div>

            {/* List Mode */}
            {itemComposerMode === 'closed' && (
              <>
                {pinForm.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/10 px-6 py-7 text-center space-y-3">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <FolderKanban className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">
                      No budget items added yet
                    </p>
                    <div>
                      <Button type="button" onClick={openAddItemComposer} className="gap-1.5">
                        <Plus className="h-4 w-4" />
                        Add Budget Item
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        Added Budget Items ({pinForm.items.length})
                      </h3>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={openAddItemComposer}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Another Item
                      </Button>
                    </div>

                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {pinForm.items.map((item, idx) => {
                        const rowTotal = calculateBudgetItemTotal(
                          item.quantity,
                          item.noOfDays,
                          item.unitCost,
                        );
                        return (
                          <div
                            key={`${item.budgetId}-${idx}`}
                            className="rounded-xl border border-border bg-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[11px] font-bold"
                                >
                                  {item.budgetId}
                                </Badge>
                                <Badge variant="secondary" className="text-[11px]">
                                  {item.budgetType}
                                </Badge>
                                {item.forms && (
                                  <Badge variant="primary-soft" className="font-mono text-[11px]">
                                    {item.forms}
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm font-semibold text-foreground break-words">
                                {item.description}
                              </p>
                              <p className="text-xs text-muted-foreground font-mono">
                                {item.quantity} {item.uom || 'unit'} × {item.noOfDays} day
                                {item.noOfDays === 1 ? '' : 's'} × ₱{formatCurrency(item.unitCost)}
                              </p>
                              {(item.glNumber || item.glCategory || item.remarks) && (
                                <p className="text-[11px] text-muted-foreground">
                                  {[
                                    item.glNumber ? `GL: ${item.glNumber}` : '',
                                    item.glCategory,
                                    item.remarks,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                              <span className="text-base font-extrabold font-mono tabular-nums text-primary">
                                ₱{formatCurrency(rowTotal)}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEditItemComposer(idx)}
                                  className="h-7 px-2.5 text-xs gap-1"
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => removeDraftRow(idx)}
                                  className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
                                  title="Remove budget item"
                                  aria-label={`Remove ${item.budgetId}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Outer Footer (Only visible in List Mode) */}
                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border/50">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setStep(1)}
                    disabled={savingPin}
                    className="gap-1.5 justify-start"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Details
                  </Button>
                  <div className="flex flex-col-reverse sm:flex-row gap-2">
                    <Button type="button" variant="outline" onClick={onClose} disabled={savingPin}>
                      Cancel
                    </Button>
                    <Button type="button" onClick={() => void onSubmit()} loading={savingPin}>
                      {editingPinId
                        ? 'Save PIN Changes'
                        : pinForm.items.length > 0
                          ? `Create PIN (${pinForm.items.length} item${pinForm.items.length === 1 ? '' : 's'})`
                          : 'Create PIN'}
                    </Button>
                  </div>
                </div>
              </>
            )}

            {/* Focused Item Composer Mode */}
            {itemComposerMode !== 'closed' && (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveComposerItem(false);
                }}
                className="rounded-xl border-2 border-primary/30 bg-card p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                  <h3 className="text-sm font-bold text-foreground">
                    {itemComposerMode === 'edit' ? 'Edit Budget Item' : 'Add Budget Item'}
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={closeItemComposer}
                    className="h-8 gap-1 text-xs"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Back to Item List
                  </Button>
                </div>

                {lastAddedNotice && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs font-medium text-success"
                  >
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{lastAddedNotice}</span>
                  </div>
                )}

                <BudgetItemFormFields
                  idPrefix="wizard-item"
                  value={draftItem}
                  onChange={setDraftItem}
                  errors={draftItemErrors}
                  onClearError={(field) =>
                    setDraftItemErrors((prev) => ({ ...prev, [field]: undefined }))
                  }
                  existingItems={existingItemsExcludingEdited}
                  budgetIdTouched={draftBudgetIdTouched}
                  onBudgetIdTouched={() => setDraftBudgetIdTouched(true)}
                  allowAutoSuggestBudgetId={itemComposerMode === 'add'}
                  autoFocusDescription
                  projectedPinTotal={projectedPinTotal}
                  showCatalogPicker={itemComposerMode === 'add'}
                  selectedCatalogCode={draftCatalogCode}
                  onSelectCatalogCode={setDraftCatalogCode}
                  saveToCatalog={draftSaveToCatalog}
                  onSaveToCatalogChange={
                    itemComposerMode === 'add' ? setDraftSaveToCatalog : undefined
                  }
                />

                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border/50">
                  <Button type="button" variant="outline" onClick={closeItemComposer}>
                    Cancel
                  </Button>
                  <div className="flex flex-col sm:flex-row gap-2">
                    {itemComposerMode === 'add' && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleSaveComposerItem(true)}
                      >
                        Save &amp; Add Another
                      </Button>
                    )}
                    <Button type="submit">
                      {itemComposerMode === 'edit' ? 'Update Item' : 'Save Item'}
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
