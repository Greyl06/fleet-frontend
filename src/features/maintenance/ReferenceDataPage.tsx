import React, { useState, useMemo, useRef } from 'react';
import { downloadCsv } from '@/lib/csv';
import { useLov } from '@/features/lov';
import type {
  LovItem,
  LovAttribute,
  LovList,
  LovItemFormData,
  LovListFormData,
  LovAttributeType,
} from '@/features/lov';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Building2,
  Truck,
  Wrench,
  Package,
  Settings2,
  Search,
  Download,
  Upload,
  Database,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ListPlus,
  Columns,
  Layers,
  PanelLeft,
  PanelLeftClose,
  FolderKanban,
  Tag,
  Wallet,
  Ruler,
  FileText,
  BookOpen,
  ClipboardList,
  SearchX,
} from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { Dialog, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Pagination } from '@/components/ui/pagination';
import { parseReferenceDataCsv, serializeReferenceDataCsv } from './referenceDataCsv';
import { PinManagementPanel } from './PinManagementPanel';

// ─── Constants ────────────────────────────────────────────────────────────────

type Density = 'compact' | 'comfortable' | 'spacious';
type SortDir = 'asc' | 'desc' | null;
type ModalMode = 'item' | 'list' | 'attributes' | null;

const LIST_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  DEPARTMENTS: Building2,
  VEHICLE_TYPES: Truck,
  MAINTENANCE_CATEGORIES: Wrench,
  VENDORS: Package,
  PROJECT_PINS: FolderKanban,
  WORKFLOW_STATUSES: Tag,
  BUDGET_TYPES: Wallet,
  UOM: Ruler,
  BUDGET_FORMS: FileText,
  GL_ACCOUNTS: BookOpen,
  LINE_ITEMS: ClipboardList,
};

const PROJECT_PINS_CATALOG: LovList = {
  id: 'core-project-pins',
  code: 'PROJECT_PINS',
  name: 'Project PINs',
  description: 'Project Identification Numbers & BOQ Budgets',
  isSystem: true,
  supportsHierarchy: false,
  status: 'active',
};

const DENSITY_LABELS: Record<Density, string> = {
  compact: 'Compact',
  comfortable: 'Comfortable',
  spacious: 'Spacious',
};
const DENSITY_PADDING: Record<Density, string> = {
  compact: 'py-1.5',
  comfortable: 'py-3',
  spacious: 'py-5',
};

const CATEGORY_COLORS: Record<string, string> = {
  heavy: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
  medium: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20',
  special: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
  light: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
};

// ─── Helper Components ────────────────────────────────────────────────────────

function StatusBadge({ active }: { active: boolean }) {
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

function ActionButtons({
  itemName,
  onEdit,
  onDelete,
}: {
  itemName: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onEdit}
        className="text-muted-foreground hover:text-primary hover:bg-primary/10"
        aria-label={`Edit ${itemName}`}
        title="Edit"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onDelete}
        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
        aria-label={`Delete ${itemName}`}
        title="Delete"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Column header that sorts: a real button inside the th, with aria-sort on the th. */
function SortableHead({
  children,
  field,
  sortField,
  sortDir,
  onSort,
}: {
  children: React.ReactNode;
  field: string;
  sortField: string | null;
  sortDir: SortDir;
  onSort: (f: string) => void;
}) {
  const isActive = sortField === field && sortDir !== null;
  return (
    <th
      scope="col"
      aria-sort={isActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className="h-10 px-2 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap"
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={cn(
          'inline-flex h-8 items-center gap-1 rounded-md px-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive && 'text-foreground',
        )}
      >
        {children}
        {isActive && sortDir === 'asc' ? (
          <ChevronUp className="h-3 w-3" aria-hidden="true" />
        ) : isActive && sortDir === 'desc' ? (
          <ChevronDown className="h-3 w-3" aria-hidden="true" />
        ) : (
          <ChevronsUpDown className="h-3 w-3 opacity-40" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

// ─── Tweak Panel ──────────────────────────────────────────────────────────────

interface TweakSettings {
  density: Density;
  showCode: boolean;
  showStatus: boolean;
  attrVisibility: Record<string, boolean>;
  striped: boolean;
  bordered: boolean;
  highlightHover: boolean;
}

function defaultTweakForAttrs(attrs: LovAttribute[]): TweakSettings {
  const vis: Record<string, boolean> = {};
  attrs.forEach((a) => {
    vis[a.key] = a.showInGrid;
  });
  return {
    density: 'comfortable',
    showCode: true,
    showStatus: true,
    attrVisibility: vis,
    striped: false,
    bordered: true,
    highlightHover: true,
  };
}

/** One labelled on/off row in Table Settings. Module-level so it isn't remounted each render. */
function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const id = React.useId();
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-border/50 last:border-0">
      <label htmlFor={id} className="text-sm text-foreground cursor-pointer">
        {label}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onToggle} />
    </div>
  );
}

const DENSITY_OPTIONS = (['compact', 'comfortable', 'spacious'] as Density[]).map((d) => ({
  value: d,
  label: DENSITY_LABELS[d],
}));

function TweakPanel({
  id,
  settings,
  onChange,
  attributes,
  onClose,
}: {
  id: string;
  settings: TweakSettings;
  onChange: (s: TweakSettings) => void;
  attributes: LovAttribute[];
  onClose: () => void;
}) {
  const toggleBool = (key: keyof TweakSettings) => onChange({ ...settings, [key]: !settings[key] });

  const toggleAttr = (attrKey: string) =>
    onChange({
      ...settings,
      attrVisibility: { ...settings.attrVisibility, [attrKey]: !settings.attrVisibility[attrKey] },
    });

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="w-full lg:w-72 bg-card border border-border rounded-xl shadow-lg overflow-hidden animate-pop-in [--pop-origin:top_right]"
    >
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-muted/30">
        <h2
          id={`${id}-title`}
          className="flex items-center gap-2 text-sm font-semibold text-foreground"
        >
          <Settings2 className="h-4 w-4 text-primary" aria-hidden="true" />
          Table settings
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close table settings"
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="p-4 space-y-5 overflow-y-auto max-h-[calc(100dvh-200px)]">
        {/* Density */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-muted-foreground">Row density</h3>
          <SegmentedControl
            label="Row density"
            size="sm"
            options={DENSITY_OPTIONS}
            value={settings.density}
            onValueChange={(d) => onChange({ ...settings, density: d })}
          />
        </div>

        {/* Column Visibility */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground mb-1">Visible columns</h3>
          <ToggleRow
            label="Code / Key"
            checked={settings.showCode}
            onToggle={() => toggleBool('showCode')}
          />
          <ToggleRow
            label="Status"
            checked={settings.showStatus}
            onToggle={() => toggleBool('showStatus')}
          />
          {attributes.map((attr) => (
            <ToggleRow
              key={attr.key}
              label={attr.label}
              checked={settings.attrVisibility[attr.key] ?? true}
              onToggle={() => toggleAttr(attr.key)}
            />
          ))}
        </div>

        {/* Style */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground mb-1">Table style</h3>
          <ToggleRow
            label="Striped rows"
            checked={settings.striped}
            onToggle={() => toggleBool('striped')}
          />
          <ToggleRow
            label="Bordered cells"
            checked={settings.bordered}
            onToggle={() => toggleBool('bordered')}
          />
          <ToggleRow
            label="Highlight on hover"
            checked={settings.highlightHover}
            onToggle={() => toggleBool('highlightHover')}
          />
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(defaultTweakForAttrs(attributes))}
          className="w-full text-muted-foreground"
        >
          Reset to defaults
        </Button>
      </div>
    </section>
  );
}

// ─── Attribute Value Renderer ─────────────────────────────────────────────────

function AttrCell({
  value,
  attr,
}: {
  value: string | number | boolean | undefined;
  attr: LovAttribute;
}) {
  if (value === undefined || value === '') return <span className="text-muted-foreground">—</span>;

  if (attr.type === 'boolean') {
    return <span>{value ? 'Yes' : 'No'}</span>;
  }

  if (attr.type === 'number') {
    return (
      <span className="font-mono tabular-nums">
        {Number(value).toLocaleString()}
        {attr.key.includes('km') ? ' km' : ''}
      </span>
    );
  }

  if (attr.type === 'select' && attr.key === 'category') {
    const color = CATEGORY_COLORS[String(value)] || 'bg-muted text-muted-foreground border-border';
    return (
      <span
        className={`inline-flex text-xs px-2 py-0.5 rounded-full font-semibold border capitalize ${color}`}
      >
        {String(value)}
      </span>
    );
  }

  return <span>{String(value)}</span>;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function ReferenceDataPage() {
  const {
    lists,
    getAttributes,
    getItems,
    getActiveItems,
    syncError,
    apiAvailable,
    isLoading: lovLoading,
    retrySync,
    addList,
    deleteList,
    addItem,
    importItems,
    updateItem,
    deleteItem,
    addAttribute,
    updateAttribute,
    deleteAttribute,
  } = useLov();
  const { success: toastSuccess, error: toastError } = useToast();
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<Array<{ row: number; message: string }>>([]);

  const [pinCount, setPinCount] = useState(0);

  React.useEffect(() => {
    let cancelled = false;
    void apiFetch('/api/pins')
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && Array.isArray(data)) {
          setPinCount(data.length);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const lovActiveLists = lists.filter((l) => l.status === 'active');
  const activeLists = useMemo(() => [...lovActiveLists, PROJECT_PINS_CATALOG], [lovActiveLists]);
  const [activeTabCode, setActiveTabCode] = useState<string>(
    lovActiveLists[0]?.code || 'PROJECT_PINS',
  );
  const isPinTab = activeTabCode === 'PROJECT_PINS';
  const activeList = activeLists.find((l) => l.code === activeTabCode);
  const activeAttrs = isPinTab ? [] : getAttributes(activeTabCode);
  const activeItems = isPinTab ? [] : getItems(activeTabCode);

  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<LovItem | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const [attrToDelete, setAttrToDelete] = useState<LovAttribute | null>(null);
  const [isDeletingAttr, setIsDeletingAttr] = useState(false);
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [isSavingList, setIsSavingList] = useState(false);
  const [isSavingAttr, setIsSavingAttr] = useState(false);
  const [listToDelete, setListToDelete] = useState<LovList | null>(null);
  const [isDeletingList, setIsDeletingList] = useState(false);
  const [search, setSearch] = useState('');
  const [showTweak, setShowTweak] = useState(false);
  const [tweakMap, setTweakMap] = useState<Record<string, TweakSettings>>({});
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);

  // Navigator & Filter state
  const [listSearch, setListSearch] = useState('');
  const [listCategory, setListCategory] = useState<'all' | 'core' | 'custom'>('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Reset page on tab, search, status, or sort change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [activeTabCode, search, statusFilter, sortField, sortDir]);

  // List classification
  const CORE_LIST_CODES = useMemo(
    () =>
      new Set([
        'DEPARTMENTS',
        'VEHICLE_TYPES',
        'MAINTENANCE_CATEGORIES',
        'VENDORS',
        'ENTITIES',
        'PROJECT_PINS',
      ]),
    [],
  );

  const filteredLists = useMemo(() => {
    return activeLists.filter((list) => {
      const matchesSearch =
        !listSearch ||
        list.name.toLowerCase().includes(listSearch.toLowerCase()) ||
        list.code.toLowerCase().includes(listSearch.toLowerCase()) ||
        (list.description && list.description.toLowerCase().includes(listSearch.toLowerCase()));
      if (!matchesSearch) return false;
      if (listCategory === 'core') return CORE_LIST_CODES.has(list.code);
      if (listCategory === 'custom') return !CORE_LIST_CODES.has(list.code);
      return true;
    });
  }, [activeLists, listSearch, listCategory, CORE_LIST_CODES]);

  const coreCount = useMemo(
    () => activeLists.filter((l) => CORE_LIST_CODES.has(l.code)).length,
    [activeLists, CORE_LIST_CODES],
  );
  const customCount = activeLists.length - coreCount;

  const activeCount = useMemo(
    () => activeItems.filter((i) => i.status === 'active').length,
    [activeItems],
  );
  const inactiveCount = activeItems.length - activeCount;

  // Item form state
  const [itemForm, setItemForm] = useState<LovItemFormData>({
    code: '',
    label: '',
    status: 'active',
    attrs: {},
    approvalUserId: null,
  });
  const [departmentApprovers, setDepartmentApprovers] = useState<
    Array<{ id: string; name: string; email: string }>
  >([]);
  // List form state
  const [listForm, setListForm] = useState<LovListFormData>({
    code: '',
    name: '',
    description: '',
    supportsHierarchy: false,
  });
  // Attribute form state
  const [attrForm, setAttrForm] = useState<Omit<LovAttribute, 'id' | 'listCode'>>({
    key: '',
    label: '',
    type: 'text',
    required: false,
    showInGrid: true,
    sortOrder: 0,
    options: [],
  });
  const [editingAttrId, setEditingAttrId] = useState<string | null>(null);
  const [attrOptionsText, setAttrOptionsText] = useState('');

  React.useEffect(() => {
    if (activeTabCode !== 'DEPARTMENTS' || modalMode !== 'item') return;
    let cancelled = false;
    void apiFetch('/api/users')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Unable to load approver accounts.');
        const eligible = (
          result as Array<{ id: string; name: string; email: string; role: string; status: string }>
        )
          .filter(
            (user) =>
              user.status === 'active' &&
              ['approver', 'admin', 'superadmin', 'system_admin'].includes(user.role),
          )
          .map(({ id, name, email }) => ({ id, name, email }));
        if (!cancelled) setDepartmentApprovers(eligible);
      })
      .catch((error: unknown) => {
        if (!cancelled) setDepartmentApprovers([]);
        if (!cancelled)
          toastError(error instanceof Error ? error.message : 'Unable to load approver accounts.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeTabCode, modalMode, toastError]);

  const tweak = tweakMap[activeTabCode] || defaultTweakForAttrs(activeAttrs);
  const setTweak = (s: TweakSettings) => setTweakMap((prev) => ({ ...prev, [activeTabCode]: s }));

  const showToast = (msg: string) => toastSuccess(msg);

  // ── Filtering & Sorting ─────────────────────────────────────────────────

  const filteredItems = useMemo(() => {
    let result = activeItems;
    if (statusFilter !== 'all') {
      result = result.filter((item) => item.status === statusFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      result = result.filter((item) => {
        if (item.code.toLowerCase().includes(q)) return true;
        if (item.label.toLowerCase().includes(q)) return true;
        return Object.values(item.attrs).some((v) => String(v).toLowerCase().includes(q));
      });
    }
    if (sortField && sortDir) {
      result = [...result].sort((a, b) => {
        const av =
          sortField === 'code'
            ? a.code
            : sortField === 'label'
              ? a.label
              : String(a.attrs[sortField] ?? '');
        const bv =
          sortField === 'code'
            ? b.code
            : sortField === 'label'
              ? b.label
              : String(b.attrs[sortField] ?? '');
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    return result;
  }, [activeItems, search, statusFilter, sortField, sortDir]);

  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedItems = useMemo(() => {
    return filteredItems.slice(startIndex, endIndex);
  }, [filteredItems, startIndex, endIndex]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : prev === 'desc' ? null : 'asc'));
      if (sortDir === 'desc') setSortField(null);
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  // ── Tab switching ───────────────────────────────────────────────────────

  const switchTab = (code: string) => {
    setActiveTabCode(code);
    setEditingId(null);
    setItemToDelete(null);
    setModalMode(null);
    setSortField(null);
    setSortDir(null);
    setSearch('');
    setStatusFilter('all');
  };

  // ── Item form handlers ──────────────────────────────────────────────────

  const resetItemForm = () => {
    setItemForm({ code: '', label: '', status: 'active', attrs: {}, approvalUserId: null });
    setEditingId(null);
    setModalMode(null);
  };

  const openAddItem = () => {
    const defaultAttrs: Record<string, string | number | boolean> = {};
    activeAttrs.forEach((a) => {
      if (a.type === 'number') defaultAttrs[a.key] = 0;
      else if (a.type === 'boolean') defaultAttrs[a.key] = false;
      else defaultAttrs[a.key] = '';
    });
    setItemForm({
      code: '',
      label: '',
      status: 'active',
      attrs: defaultAttrs,
      approvalUserId: null,
    });
    setEditingId(null);
    setModalMode('item');
  };

  const openEditItem = (item: LovItem) => {
    setItemForm({
      code: item.code,
      label: item.label,
      status: item.status,
      attrs: { ...item.attrs },
      approvalUserId: item.approvalUserId ?? null,
    });
    setEditingId(item.id);
    setModalMode('item');
  };

  // Writes are confirmed by the server before any success message; the server
  // records them in the activity log. On failure the form stays open as typed.
  const failed = (action: string, err: unknown) =>
    toastError(`${action}: ${err instanceof Error ? err.message : 'Request failed.'}`);

  const handleItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingItem) return;
    setIsSavingItem(true);
    try {
      if (editingId) {
        await updateItem(editingId, itemForm);
        showToast(`"${itemForm.label}" updated.`);
      } else {
        await addItem(activeTabCode, itemForm);
        showToast(`"${itemForm.label}" added.`);
      }
      resetItemForm();
    } catch (err) {
      failed(`"${itemForm.label}" not saved`, err);
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleDeleteItem = async (item: LovItem) => {
    setIsDeletingItem(true);
    try {
      await deleteItem(item.id);
      showToast(`"${item.label}" deleted.`);
      setItemToDelete(null);
    } catch (err) {
      failed(`"${item.label}" not deleted`, err);
    } finally {
      setIsDeletingItem(false);
    }
  };

  // ── List form handlers ──────────────────────────────────────────────────

  const openAddList = () => {
    setListForm({ code: '', name: '', description: '', supportsHierarchy: false });
    setModalMode('list');
  };

  const handleListSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code =
      listForm.code ||
      listForm.name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/(^_|_$)/g, '');
    if (isSavingList) return;
    setIsSavingList(true);
    try {
      await addList({ ...listForm, code });
    } catch (err) {
      failed(`List "${listForm.name}" not created`, err);
      return;
    } finally {
      setIsSavingList(false);
    }
    showToast(`List "${listForm.name}" created.`);
    setModalMode(null);
    setActiveTabCode(code);
  };

  const handleDeleteListConfirm = async () => {
    if (!listToDelete) return;
    setIsDeletingList(true);
    try {
      await deleteList(listToDelete.id);
      showToast(`Reference list "${listToDelete.name}" deleted successfully.`);
      if (activeTabCode === listToDelete.code) {
        const remaining = activeLists.filter((l) => l.id !== listToDelete.id);
        const fallback = remaining.find((l) => CORE_LIST_CODES.has(l.code)) || remaining[0];
        if (fallback) {
          switchTab(fallback.code);
        }
      }
      setListToDelete(null);
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Failed to delete list.');
    } finally {
      setIsDeletingList(false);
    }
  };

  // ── Attribute form handlers ─────────────────────────────────────────────

  const openManageAttributes = () => {
    setAttrForm({
      key: '',
      label: '',
      type: 'text',
      required: false,
      showInGrid: true,
      sortOrder: activeAttrs.length,
      options: [],
    });
    setAttrOptionsText('');
    setEditingAttrId(null);
    setModalMode('attributes');
  };

  const openEditAttribute = (attr: LovAttribute) => {
    setAttrForm({
      key: attr.key,
      label: attr.label,
      type: attr.type,
      required: attr.required,
      showInGrid: attr.showInGrid,
      sortOrder: attr.sortOrder,
      options: attr.options,
    });
    setAttrOptionsText(attr.options.join(', '));
    setEditingAttrId(attr.id);
  };

  const handleAttrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts =
      attrForm.type === 'select'
        ? attrOptionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const key =
      attrForm.key ||
      attrForm.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/(^_|_$)/g, '');
    if (isSavingAttr) return;
    setIsSavingAttr(true);
    try {
      if (editingAttrId) {
        await updateAttribute(editingAttrId, { ...attrForm, key, options: opts });
        showToast(`Attribute "${attrForm.label}" updated.`);
      } else {
        await addAttribute(activeTabCode, { ...attrForm, key, options: opts });
        showToast(`Attribute "${attrForm.label}" added.`);
      }
    } catch (err) {
      failed(`Attribute "${attrForm.label}" not saved`, err);
      return;
    } finally {
      setIsSavingAttr(false);
    }
    setAttrForm({
      key: '',
      label: '',
      type: 'text',
      required: false,
      showInGrid: true,
      sortOrder: activeAttrs.length,
      options: [],
    });
    setAttrOptionsText('');
    setEditingAttrId(null);
  };

  const handleDeleteAttribute = async (attr: LovAttribute) => {
    setIsDeletingAttr(true);
    try {
      await deleteAttribute(attr.id);
      showToast(`Attribute "${attr.label}" removed.`);
      setAttrToDelete(null);
      if (editingAttrId === attr.id) setEditingAttrId(null);
    } catch (err) {
      failed(`Attribute "${attr.label}" not removed`, err);
    } finally {
      setIsDeletingAttr(false);
    }
  };

  /** Items in the active list that hold a value for an attribute (shown in the delete confirm). */
  const itemsUsingAttr = (attr: LovAttribute) =>
    activeItems.filter((item) => {
      const v = item.attrs[attr.key];
      return v !== undefined && v !== null && v !== '';
    }).length;

  // ── CSV Export ──────────────────────────────────────────────────────────

  const exportCSV = () => {
    downloadCsv(
      `${activeTabCode.toLowerCase()}.csv`,
      serializeReferenceDataCsv(activeAttrs, filteredItems),
    );
    showToast('Exported to CSV.');
  };

  const importCSV = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    setIsImporting(true);
    setImportErrors([]);
    try {
      const result = parseReferenceDataCsv(await file.text(), activeAttrs);
      if (result.errors.length > 0) {
        setImportErrors(result.errors);
        toastError(`CSV import found ${result.errors.length} error(s). No items were imported.`);
        return;
      }
      await importItems(activeTabCode, result.rows);
      showToast(`Imported ${result.rows.length} item(s).`);
    } catch (error) {
      toastError(
        `CSV import failed: ${error instanceof Error ? error.message : 'unable to read the file'}. No items were imported.`,
      );
    } finally {
      setIsImporting(false);
    }
  };

  // ── Visible attribute columns ───────────────────────────────────────────

  const visibleAttrs = activeAttrs.filter((a) => tweak.attrVisibility[a.key] !== false);
  const densityClass = DENSITY_PADDING[tweak.density];
  const cellClass = `${densityClass} ${tweak.bordered ? 'border-r border-border last:border-r-0' : ''}`;
  const isStripedRow = (i: number) => tweak.striped && i % 2 === 1;
  const rowClass = (i: number) =>
    cn(
      'group transition-colors',
      isStripedRow(i) && 'bg-muted/20',
      tweak.highlightHover && 'hover:bg-muted/40',
    );
  // The Actions column stays pinned while the table scrolls sideways. Its background must be
  // opaque, so the stripe/hover tints are layered on as background images to match the row.
  const stickyActionsCell = (i: number) =>
    cn(
      'sticky right-0 z-10 bg-card shadow-[inset_1px_0_0_hsl(var(--border))]',
      isStripedRow(i) && 'bg-[linear-gradient(hsl(var(--muted)/0.2),hsl(var(--muted)/0.2))]',
      tweak.highlightHover &&
        'group-hover:bg-[linear-gradient(hsl(var(--muted)/0.4),hsl(var(--muted)/0.4))]',
    );
  const filtersActive = search !== '' || statusFilter !== 'all';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
  };
  const tweakPanelId = 'ref-table-settings';

  const categoryOptions: Array<{ value: 'all' | 'core' | 'custom'; label: string; count: number }> =
    [
      { value: 'all', label: 'All', count: activeLists.length },
      { value: 'core', label: 'Core', count: coreCount },
      { value: 'custom', label: 'Custom', count: customCount },
    ];

  return (
    <div className="space-y-6">
      {syncError && !lovLoading && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <p>{syncError} Showing built-in sample data; changes can&apos;t be saved.</p>
          <Button type="button" size="sm" variant="outline" onClick={retrySync}>
            Retry
          </Button>
        </div>
      )}
      {importErrors.length > 0 && (
        <section
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <p>CSV import was not applied. Fix these rows and try again:</p>
          <ul className="mt-1 list-inside list-disc">
            {importErrors.slice(0, 10).map((error, index) => (
              <li key={`${error.row}-${index}`}>
                Row {error.row}: {error.message}
              </li>
            ))}
          </ul>
          {importErrors.length > 10 && <p>And {importErrors.length - 10} more error(s).</p>}
        </section>
      )}

      <PageHeader
        title="Reference Data Hub"
        description="Centralized master data management for system taxonomies, dropdowns, and lookup tables."
        icon={Database}
        className="border-b border-border/40 pb-4"
        actions={
          !isPinTab && (
            <>
              <Button
                id="btn-manage-attrs"
                type="button"
                variant="outline"
                size="sm"
                onClick={openManageAttributes}
                className="gap-1.5"
                aria-label="Manage attributes"
                title="Manage columns / attributes for this list"
              >
                <Columns className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Attributes</span>
              </Button>
              <Button
                id="btn-tweak-ui"
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowTweak(!showTweak)}
                aria-label="Customize table"
                aria-expanded={showTweak}
                aria-controls={showTweak ? tweakPanelId : undefined}
                className={cn('gap-1.5', showTweak && 'border-primary text-primary bg-primary/5')}
              >
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Customize</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={exportCSV}
                className="gap-1.5"
                aria-label="Export CSV"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Export</span>
              </Button>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={importCSV}
                aria-label="Import reference data CSV"
                tabIndex={-1}
              />
              <Button
                id="btn-import-ref"
                type="button"
                variant="outline"
                size="sm"
                onClick={() => csvInputRef.current?.click()}
                disabled={!apiAvailable}
                loading={isImporting}
                className="gap-1.5"
                title={!apiAvailable ? 'Import requires the reference data API.' : 'Import CSV'}
              >
                {!isImporting && <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{isImporting ? 'Importing…' : 'Import'}</span>
              </Button>
              <Button
                id="btn-add-ref"
                type="button"
                size="sm"
                onClick={openAddItem}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Item</span>
              </Button>
            </>
          )
        }
      />

      {/* Mobile Reference List Selector (<lg screens) */}
      <div className="lg:hidden flex flex-col gap-2 p-3 rounded-xl border border-border bg-card/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label
            htmlFor="ref-catalog-select"
            className="text-xs font-semibold text-muted-foreground"
          >
            Active catalog
          </Label>
          <div className="flex items-center gap-1.5">
            {activeList && !activeList.isSystem && !CORE_LIST_CODES.has(activeList.code) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setListToDelete(activeList)}
                className="text-destructive hover:text-destructive hover:bg-destructive/10 gap-1 px-2"
                aria-label={`Delete catalog ${activeList.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={openAddList}
              className="text-primary gap-1 px-2"
            >
              <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
              New List
            </Button>
          </div>
        </div>
        <Select
          id="ref-catalog-select"
          value={activeTabCode}
          onChange={(e) => switchTab(e.target.value)}
          className="w-full h-10 text-sm font-medium"
        >
          {activeLists.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name} · {l.code} ({l.code === 'PROJECT_PINS' ? pinCount : getItems(l.code).length})
            </option>
          ))}
        </Select>
      </div>

      {/* Main Two-Column Master-Detail Layout */}
      <div className="flex flex-col lg:flex-row gap-5 lg:items-start">
        {/* Left Column: Reference Lists Navigator */}
        {!sidebarCollapsed && (
          <nav
            aria-labelledby="ref-catalogs-heading"
            className="hidden lg:flex flex-col w-72 xl:w-80 shrink-0 rounded-2xl border border-border/70 bg-card/80 p-3.5 space-y-3.5 shadow-sm"
          >
            {/* Sidebar Header */}
            <div className="flex items-center justify-between pb-1 border-b border-border/40">
              <h2
                id="ref-catalogs-heading"
                className="flex items-center gap-2 text-sm font-semibold text-foreground"
              >
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                Catalogs{' '}
                <span className="font-normal text-muted-foreground tabular-nums">
                  ({activeLists.length})
                </span>
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={openAddList}
                className="px-2 text-primary hover:text-primary hover:bg-primary/10 gap-1"
                title="Create new reference data list"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>New List</span>
              </Button>
            </div>

            {/* List Search Bar */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Filter catalogs"
                placeholder="Filter lists..."
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                className="pl-8 pr-8 h-8 text-xs bg-muted/30"
              />
              {listSearch && (
                <button
                  type="button"
                  aria-label="Clear catalog filter"
                  onClick={() => setListSearch('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Category Filter Pills */}
            <div
              role="group"
              aria-label="Catalog type"
              className="grid grid-cols-3 gap-1 p-0.5 bg-muted/40 rounded-lg"
            >
              {categoryOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={listCategory === option.value}
                  onClick={() => setListCategory(option.value)}
                  className={cn(
                    'h-7 rounded-md text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    listCategory === option.value
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option.label} <span className="tabular-nums">({option.count})</span>
                </button>
              ))}
            </div>

            {/* List Catalog Items (Scrollable) */}
            <div className="space-y-1 max-h-[calc(100dvh-320px)] overflow-y-auto pr-1">
              {filteredLists.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground space-y-2">
                  <p>
                    {listSearch
                      ? `No catalogs match "${listSearch}".`
                      : 'No catalogs in this group.'}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setListSearch('');
                      setListCategory('all');
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : (
                filteredLists.map((list) => {
                  const Icon = LIST_ICONS[list.code] || Database;
                  const isActive = activeTabCode === list.code;
                  const count =
                    list.code === 'PROJECT_PINS' ? pinCount : getItems(list.code).length;
                  const isDeletable = !list.isSystem && !CORE_LIST_CODES.has(list.code);
                  return (
                    <div key={list.code} className="group relative">
                      <button
                        type="button"
                        id={`ref-tab-${list.code.toLowerCase()}`}
                        onClick={() => switchTab(list.code)}
                        aria-current={isActive ? 'true' : undefined}
                        className={cn(
                          'w-full text-left p-2.5 rounded-xl transition-colors flex items-start gap-2.5 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isDeletable && 'pr-10',
                          isActive
                            ? 'bg-primary/10 border-primary/40'
                            : 'bg-transparent hover:bg-muted/60 border-transparent hover:border-border/40 text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'p-2 rounded-lg shrink-0 mt-0.5 transition-colors',
                            isActive
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted/70 text-muted-foreground group-hover:bg-muted group-hover:text-foreground',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="flex items-center justify-between gap-1">
                            <span
                              className={cn(
                                'text-xs font-semibold truncate',
                                isActive ? 'text-foreground' : 'text-foreground/80',
                              )}
                            >
                              {list.name}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums',
                                isActive
                                  ? 'bg-primary/20 text-primary'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              <span className="sr-only">, </span>
                              {count}
                              <span className="sr-only"> items</span>
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[11px] text-muted-foreground truncate">
                              {list.code}
                            </span>
                            {list.supportsHierarchy && (
                              <span className="text-[11px] px-1 rounded bg-warning/10 text-warning font-medium">
                                Tree
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                      {isDeletable && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setListToDelete(list)}
                          className="absolute right-1.5 bottom-1.5 h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/15"
                          aria-label={`Delete catalog ${list.name}`}
                          title={`Delete catalog "${list.name}"`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </nav>
        )}

        {/* Tweak Panel: above the table on small screens, beside it on large ones */}
        {!isPinTab && showTweak && (
          <div className="order-first lg:order-last w-full lg:w-auto shrink-0">
            <TweakPanel
              id={tweakPanelId}
              settings={tweak}
              onChange={setTweak}
              attributes={activeAttrs}
              onClose={() => setShowTweak(false)}
            />
          </div>
        )}

        {/* Right Column: Active Reference Data Workspace */}
        {isPinTab ? (
          <div className="flex-1 min-w-0">
            <PinManagementPanel
              onPinCountChange={setPinCount}
              sidebarCollapsed={sidebarCollapsed}
              onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
            />
          </div>
        ) : (
          <div className="flex-1 min-w-0 space-y-4">
            {/* Active Catalog Overview Card */}
            <div className="p-4 rounded-2xl border border-border/70 bg-card/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                    className="hidden lg:inline-flex text-muted-foreground hover:text-foreground"
                    aria-label={
                      sidebarCollapsed
                        ? 'Show catalog sidebar'
                        : 'Hide catalog sidebar for wider view'
                    }
                    aria-expanded={!sidebarCollapsed}
                    title={
                      sidebarCollapsed
                        ? 'Show catalog sidebar'
                        : 'Hide catalog sidebar for wider view'
                    }
                  >
                    {sidebarCollapsed ? (
                      <PanelLeft className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                  {activeList && (
                    <div className="flex items-center gap-2.5 min-w-0">
                      {React.createElement(LIST_ICONS[activeList.code] || Database, {
                        className: 'h-5 w-5 shrink-0 text-primary',
                      })}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-bold text-foreground">{activeList.name}</h2>
                          <Badge variant="outline" className="font-mono text-[11px] px-1.5 py-0">
                            {activeList.code}
                          </Badge>
                          {activeList.supportsHierarchy && (
                            <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                              Hierarchy enabled
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {activeList.description ||
                            'Master reference values configured for this catalog.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Summary Stats */}
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <Badge variant="neutral" className="tabular-nums">
                    Total: <span className="text-foreground">{activeItems.length}</span>
                  </Badge>
                  <Badge variant="success-soft" className="tabular-nums">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                    {activeCount} Active
                  </Badge>
                  {inactiveCount > 0 && (
                    <Badge variant="neutral" className="tabular-nums">
                      {inactiveCount} Inactive
                    </Badge>
                  )}
                  {activeList && !activeList.isSystem && !CORE_LIST_CODES.has(activeList.code) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setListToDelete(activeList)}
                      className="text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30 gap-1"
                      title={`Delete catalog "${activeList.name}"`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Delete Catalog</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Table Toolbar & In-Table Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 max-w-xl">
                <div className="relative flex-1 min-w-[min(100%,200px)]">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="ref-search"
                    type="search"
                    aria-label={`Search ${activeList?.name ?? 'items'}`}
                    placeholder="Search code, label, or attributes..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 pr-8 h-9 text-xs"
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearch('')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Status Filter */}
                <Select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="h-9 w-auto text-xs"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active only</option>
                  <option value="inactive">Inactive only</option>
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {filtersActive && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    className="text-primary gap-1"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    Clear filters
                  </Button>
                )}
                <p className="tabular-nums" aria-live="polite">
                  Showing <strong>{filteredItems.length}</strong> of {activeItems.length} entries
                </p>
              </div>
            </div>

            {/* Dynamic Table. Until the server snapshot arrives the lists hold seed data, so
                show a skeleton instead of entries that may be about to change. */}
            {lovLoading ? (
              <ListSkeleton rows={6} label="Loading reference data…" />
            ) : activeItems.length === 0 ? (
              <EmptyState
                icon={activeList ? LIST_ICONS[activeList.code] || Database : Database}
                title={`No entries in ${activeList?.name ?? 'this list'} yet`}
                description="Add the first entry, or import a CSV with the same columns as Export."
                action={
                  <Button type="button" size="sm" onClick={openAddItem} className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add first entry
                  </Button>
                }
              />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="No entries match your filters"
                description="Try a different search term or status."
                action={
                  <Button type="button" size="sm" variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="rounded-xl border border-border overflow-hidden bg-card">
                <div className="overflow-x-auto">
                  <table className="w-full caption-bottom text-sm">
                    <caption className="sr-only">
                      {activeList?.name ?? 'Reference data'} entries. Scroll sideways to see all
                      columns.
                    </caption>
                    <thead className="bg-muted/40 border-b border-border">
                      <tr>
                        {tweak.showCode && (
                          <SortableHead
                            field="code"
                            sortField={sortField}
                            sortDir={sortDir}
                            onSort={handleSort}
                          >
                            Code
                          </SortableHead>
                        )}
                        <SortableHead
                          field="label"
                          sortField={sortField}
                          sortDir={sortDir}
                          onSort={handleSort}
                        >
                          {activeList?.name === 'Vendors'
                            ? 'Vendor Name'
                            : activeList?.name
                              ? `${activeList.name.replace(/s$/, '')} Name`
                              : 'Name'}
                        </SortableHead>
                        {visibleAttrs.map((attr) => (
                          <SortableHead
                            key={attr.key}
                            field={attr.key}
                            sortField={sortField}
                            sortDir={sortDir}
                            onSort={handleSort}
                          >
                            {attr.label}
                          </SortableHead>
                        ))}
                        {tweak.showStatus && (
                          <th
                            scope="col"
                            className="h-10 px-4 text-left text-xs font-semibold text-muted-foreground"
                          >
                            Status
                          </th>
                        )}
                        <th
                          scope="col"
                          className="sticky right-0 z-20 h-10 px-4 text-right text-xs font-semibold text-muted-foreground bg-card bg-[linear-gradient(hsl(var(--muted)/0.4),hsl(var(--muted)/0.4))] shadow-[inset_1px_0_0_hsl(var(--border))]"
                        >
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedItems.map((item, i) => (
                        <tr
                          key={item.id}
                          className={cn('border-b border-border last:border-0', rowClass(i))}
                        >
                          {tweak.showCode && (
                            <td
                              className={`px-4 font-mono text-xs text-muted-foreground whitespace-nowrap ${cellClass}`}
                            >
                              {item.code}
                            </td>
                          )}
                          <td className={`px-4 font-medium min-w-[10rem] ${cellClass}`}>
                            {item.label}
                          </td>
                          {visibleAttrs.map((attr) => (
                            <td
                              key={attr.key}
                              className={`px-4 text-sm ${attr.type === 'number' ? 'font-mono' : 'text-muted-foreground'} ${cellClass}`}
                            >
                              <AttrCell value={item.attrs[attr.key]} attr={attr} />
                            </td>
                          ))}
                          {tweak.showStatus && (
                            <td className={`px-4 ${cellClass}`}>
                              <StatusBadge active={item.status === 'active'} />
                            </td>
                          )}
                          <td className={cn('px-2 text-right', densityClass, stickyActionsCell(i))}>
                            <ActionButtons
                              itemName={item.label}
                              onEdit={() => openEditItem(item)}
                              onDelete={() => setItemToDelete(item)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-border px-3 py-1 bg-card/60">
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
              </div>
            )}

            {/* Row count summary */}
            <p className="text-xs text-muted-foreground tabular-nums">
              {totalItems} total {activeList?.name?.toLowerCase() || 'items'}
              {sortField && sortDir && (
                <span className="ml-2 text-primary">
                  · Sorted by {sortField} ({sortDir === 'asc' ? 'A–Z' : 'Z–A'})
                </span>
              )}
            </p>
          </div>
        )}
      </div>

      {/* ── Item Form Modal ── */}
      <Dialog
        open={modalMode === 'item'}
        onOpenChange={(isOpen) => !isOpen && !isSavingItem && resetItemForm()}
        className="max-w-md"
        showCloseButton={!isSavingItem}
        closeOnEscape={!isSavingItem}
      >
        <div className="mb-5 pr-8">
          <DialogTitle className="text-lg">
            {editingId ? 'Edit' : 'Add'} {activeList?.name?.replace(/s$/, '') || 'Item'}
          </DialogTitle>
        </div>

        <form onSubmit={handleItemSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lov-item-code">Code</Label>
              <Input
                id="lov-item-code"
                value={itemForm.code}
                onChange={(e) => setItemForm({ ...itemForm, code: e.target.value.toUpperCase() })}
                placeholder="UNIQUE_CODE"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lov-item-label">Name / Label</Label>
              <Input
                id="lov-item-label"
                value={itemForm.label}
                onChange={(e) => setItemForm({ ...itemForm, label: e.target.value })}
                placeholder="Display name"
                required
              />
            </div>
          </div>

          {activeTabCode === 'DEPARTMENTS' && (
            <div className="space-y-1.5">
              <Label htmlFor="department-approver">Department head approver</Label>
              <Select
                id="department-approver"
                value={itemForm.approvalUserId ?? ''}
                onChange={(event) => {
                  const selected = departmentApprovers.find(
                    (user) => user.id === event.target.value,
                  );
                  setItemForm({
                    ...itemForm,
                    approvalUserId: selected?.id ?? null,
                    attrs: { ...itemForm.attrs, head: selected?.name ?? '' },
                  });
                }}
              >
                <option value="">No department head assigned</option>
                {departmentApprovers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} · {user.email}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-muted-foreground">
                The user must be active and have the Approver or Administrator role.
              </p>
            </div>
          )}

          {/* Dynamic attribute fields */}
          {activeAttrs
            .filter((attr) => !(activeTabCode === 'DEPARTMENTS' && attr.key === 'head'))
            .map((attr) => {
              if (activeTabCode === 'LINE_ITEMS') {
                const currentVal = String(itemForm.attrs[attr.key] ?? '');
                if (attr.key === 'budget_type') {
                  const options = getActiveItems('BUDGET_TYPES');
                  const hasCurrent = !currentVal || options.some((o) => o.label === currentVal);
                  return (
                    <div key={attr.key} className="space-y-1.5">
                      <Label htmlFor={`lov-attr-${attr.key}`}>{attr.label}</Label>
                      <Select
                        id={`lov-attr-${attr.key}`}
                        value={currentVal}
                        onChange={(e) =>
                          setItemForm({
                            ...itemForm,
                            attrs: { ...itemForm.attrs, budget_type: e.target.value },
                          })
                        }
                      >
                        <option value="">Select type...</option>
                        {!hasCurrent && <option value={currentVal}>{currentVal}</option>}
                        {options.map((opt) => (
                          <option key={opt.id} value={opt.label}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                }
                if (attr.key === 'uom') {
                  const options = getActiveItems('UOM');
                  const hasCurrent = !currentVal || options.some((o) => o.code === currentVal);
                  return (
                    <div key={attr.key} className="space-y-1.5">
                      <Label htmlFor={`lov-attr-${attr.key}`}>{attr.label}</Label>
                      <Select
                        id={`lov-attr-${attr.key}`}
                        value={currentVal}
                        onChange={(e) =>
                          setItemForm({
                            ...itemForm,
                            attrs: { ...itemForm.attrs, uom: e.target.value },
                          })
                        }
                      >
                        <option value="">Select UOM...</option>
                        {!hasCurrent && <option value={currentVal}>{currentVal}</option>}
                        {options.map((opt) => (
                          <option key={opt.id} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                }
                if (attr.key === 'forms') {
                  const options = getActiveItems('BUDGET_FORMS');
                  const hasCurrent = !currentVal || options.some((o) => o.code === currentVal);
                  return (
                    <div key={attr.key} className="space-y-1.5">
                      <Label htmlFor={`lov-attr-${attr.key}`}>{attr.label}</Label>
                      <Select
                        id={`lov-attr-${attr.key}`}
                        value={currentVal}
                        onChange={(e) =>
                          setItemForm({
                            ...itemForm,
                            attrs: { ...itemForm.attrs, forms: e.target.value },
                          })
                        }
                      >
                        <option value="">None</option>
                        {!hasCurrent && <option value={currentVal}>{currentVal}</option>}
                        {options.map((opt) => (
                          <option key={opt.id} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                }
                if (attr.key === 'gl_category') {
                  const options = getActiveItems('GL_ACCOUNTS');
                  const hasCurrent = !currentVal || options.some((o) => o.label === currentVal);
                  return (
                    <div key={attr.key} className="space-y-1.5">
                      <Label htmlFor={`lov-attr-${attr.key}`}>{attr.label}</Label>
                      <Select
                        id={`lov-attr-${attr.key}`}
                        value={currentVal}
                        onChange={(e) => {
                          const nextCategory = e.target.value;
                          if (!nextCategory) {
                            setItemForm({
                              ...itemForm,
                              attrs: { ...itemForm.attrs, gl_category: '', gl_number: '' },
                            });
                            return;
                          }
                          const matched = options.find((o) => o.label === nextCategory);
                          setItemForm({
                            ...itemForm,
                            attrs: {
                              ...itemForm.attrs,
                              gl_category: nextCategory,
                              gl_number: matched
                                ? matched.code
                                : String(itemForm.attrs.gl_number ?? ''),
                            },
                          });
                        }}
                      >
                        <option value="">Select category...</option>
                        {!hasCurrent && <option value={currentVal}>{currentVal}</option>}
                        {options.map((opt) => (
                          <option key={opt.id} value={opt.label}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                }
                if (attr.key === 'gl_number') {
                  const options = getActiveItems('GL_ACCOUNTS');
                  const hasCurrent = !currentVal || options.some((o) => o.code === currentVal);
                  return (
                    <div key={attr.key} className="space-y-1.5">
                      <Label htmlFor={`lov-attr-${attr.key}`}>{attr.label}</Label>
                      <Select
                        id={`lov-attr-${attr.key}`}
                        value={currentVal}
                        onChange={(e) => {
                          const nextNumber = e.target.value;
                          if (!nextNumber) {
                            setItemForm({
                              ...itemForm,
                              attrs: { ...itemForm.attrs, gl_number: '', gl_category: '' },
                            });
                            return;
                          }
                          const matched = options.find((o) => o.code === nextNumber);
                          setItemForm({
                            ...itemForm,
                            attrs: {
                              ...itemForm.attrs,
                              gl_number: nextNumber,
                              gl_category: matched
                                ? matched.label
                                : String(itemForm.attrs.gl_category ?? ''),
                            },
                          });
                        }}
                      >
                        <option value="">Select GL no...</option>
                        {!hasCurrent && <option value={currentVal}>{currentVal}</option>}
                        {options.map((opt) => (
                          <option key={opt.id} value={opt.code}>
                            {opt.code} — {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                }
              }

              return (
                <div key={attr.key} className="space-y-1.5">
                  <Label htmlFor={`lov-attr-${attr.key}`}>{attr.label}</Label>
                  {attr.type === 'text' && (
                    <Input
                      id={`lov-attr-${attr.key}`}
                      value={String(itemForm.attrs[attr.key] ?? '')}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          attrs: { ...itemForm.attrs, [attr.key]: e.target.value },
                        })
                      }
                      required={attr.required}
                    />
                  )}
                  {attr.type === 'number' && (
                    <Input
                      id={`lov-attr-${attr.key}`}
                      type="number"
                      step="any"
                      value={Number(itemForm.attrs[attr.key] ?? 0)}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          attrs: { ...itemForm.attrs, [attr.key]: Number(e.target.value) },
                        })
                      }
                      required={attr.required}
                    />
                  )}
                  {attr.type === 'boolean' && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        id={`lov-attr-${attr.key}`}
                        type="checkbox"
                        checked={!!itemForm.attrs[attr.key]}
                        onChange={(e) =>
                          setItemForm({
                            ...itemForm,
                            attrs: { ...itemForm.attrs, [attr.key]: e.target.checked },
                          })
                        }
                        className="h-4 w-4 rounded accent-primary"
                      />
                      <span className="text-sm text-muted-foreground">Enabled</span>
                    </label>
                  )}
                  {attr.type === 'select' && (
                    <Select
                      id={`lov-attr-${attr.key}`}
                      value={String(itemForm.attrs[attr.key] ?? '')}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          attrs: { ...itemForm.attrs, [attr.key]: e.target.value },
                        })
                      }
                    >
                      <option value="">Select...</option>
                      {attr.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              );
            })}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              id="lov-item-active"
              type="checkbox"
              checked={itemForm.status === 'active'}
              onChange={(e) =>
                setItemForm({ ...itemForm, status: e.target.checked ? 'active' : 'inactive' })
              }
              className="h-4 w-4 rounded accent-primary"
            />
            <Label htmlFor="lov-item-active" className="cursor-pointer">
              Active
            </Label>
          </label>

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 pt-3 border-t border-border/50 [&>button]:w-full [&>button]:sm:w-auto [&>button]:flex-1">
            <Button type="button" variant="outline" onClick={resetItemForm} disabled={isSavingItem}>
              Cancel
            </Button>
            <Button type="submit" loading={isSavingItem}>
              {editingId ? 'Save Changes' : 'Add Entry'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* ── New List Modal ── */}
      <Dialog
        open={modalMode === 'list'}
        onOpenChange={(isOpen) => !isOpen && !isSavingList && setModalMode(null)}
        className="max-w-md"
        showCloseButton={!isSavingList}
        closeOnEscape={!isSavingList}
      >
        <div className="mb-5 pr-8">
          <DialogTitle className="text-lg">Create New List</DialogTitle>
        </div>
        <form onSubmit={handleListSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="lov-list-name">List Name</Label>
            <Input
              id="lov-list-name"
              value={listForm.name}
              onChange={(e) => setListForm({ ...listForm, name: e.target.value })}
              placeholder="e.g. Nature of Request"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lov-list-code">Code (auto-generated if blank)</Label>
            <Input
              id="lov-list-code"
              value={listForm.code}
              onChange={(e) =>
                setListForm({
                  ...listForm,
                  code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
                })
              }
              placeholder="NATURE_OF_REQUEST"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lov-list-desc">Description</Label>
            <Input
              id="lov-list-desc"
              value={listForm.description}
              onChange={(e) => setListForm({ ...listForm, description: e.target.value })}
              placeholder="Short description"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={listForm.supportsHierarchy}
              onChange={(e) => setListForm({ ...listForm, supportsHierarchy: e.target.checked })}
              className="h-4 w-4 rounded accent-primary"
            />
            <span className="text-sm text-foreground">Supports hierarchy (parent/child items)</span>
          </label>
          <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 pt-3 border-t border-border/50 [&>button]:w-full [&>button]:sm:w-auto [&>button]:flex-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalMode(null)}
              disabled={isSavingList}
            >
              Cancel
            </Button>
            <Button type="submit" loading={isSavingList}>
              Create List
            </Button>
          </div>
        </form>
      </Dialog>

      {/* ── Manage Attributes Modal ── */}
      <Dialog
        open={modalMode === 'attributes'}
        onOpenChange={(isOpen) => !isOpen && setModalMode(null)}
        className="max-w-lg"
      >
        <div className="mb-5 pr-8">
          <DialogTitle className="text-lg">Attributes — {activeList?.name}</DialogTitle>
        </div>

        {/* Existing attributes */}
        {activeAttrs.length > 0 && (
          <section aria-labelledby="ref-attrs-current" className="space-y-2 mb-5">
            <h3 id="ref-attrs-current" className="text-sm font-semibold text-foreground">
              Current attributes
            </h3>
            {activeAttrs.map((attr) => (
              <div
                key={attr.id}
                className={cn(
                  'flex items-center justify-between gap-2 p-2.5 rounded-md border text-sm',
                  editingAttrId === attr.id
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-border bg-muted/30',
                )}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-foreground">{attr.label}</span>
                  <span className="text-muted-foreground text-xs font-mono">{attr.key}</span>
                  <Badge variant="outline" className="text-[11px]">
                    {attr.type}
                  </Badge>
                  {attr.required && (
                    <Badge variant="secondary" className="text-[11px]">
                      required
                    </Badge>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit attribute ${attr.label}`}
                    onClick={() => openEditAttribute(attr)}
                    className="text-muted-foreground hover:text-primary hover:bg-primary/10"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  {!activeList?.isSystem && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete attribute ${attr.label}`}
                      onClick={() => setAttrToDelete(attr)}
                      className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Add / edit attribute form */}
        <section aria-labelledby="ref-attrs-form" className="border-t border-border pt-4">
          <h3 id="ref-attrs-form" className="text-sm font-semibold text-foreground mb-3">
            {editingAttrId ? 'Edit attribute' : 'Add attribute'}
          </h3>
          <form onSubmit={handleAttrSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="attr-label">Label</Label>
                <Input
                  id="attr-label"
                  value={attrForm.label}
                  onChange={(e) => setAttrForm({ ...attrForm, label: e.target.value })}
                  placeholder="Display Name"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="attr-type">Type</Label>
                <Select
                  id="attr-type"
                  value={attrForm.type}
                  onChange={(e) =>
                    setAttrForm({ ...attrForm, type: e.target.value as LovAttributeType })
                  }
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="boolean">Boolean</option>
                  <option value="select">Select (dropdown)</option>
                </Select>
              </div>
            </div>

            {attrForm.type === 'select' && (
              <div className="space-y-1.5">
                <Label htmlFor="attr-options">Options (comma-separated)</Label>
                <Input
                  id="attr-options"
                  value={attrOptionsText}
                  onChange={(e) => setAttrOptionsText(e.target.value)}
                  placeholder="light, medium, heavy, special"
                  required
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={attrForm.required}
                  onChange={(e) => setAttrForm({ ...attrForm, required: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                Required
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={attrForm.showInGrid}
                  onChange={(e) => setAttrForm({ ...attrForm, showInGrid: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                Show in table
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 pt-3 border-t border-border/50 [&>button]:w-full [&>button]:sm:w-auto [&>button]:flex-1">
              {editingAttrId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingAttrId(null);
                    setAttrForm({
                      key: '',
                      label: '',
                      type: 'text',
                      required: false,
                      showInGrid: true,
                      sortOrder: activeAttrs.length,
                      options: [],
                    });
                    setAttrOptionsText('');
                  }}
                >
                  Cancel Edit
                </Button>
              )}
              <Button type="submit" loading={isSavingAttr}>
                {editingAttrId ? 'Update Attribute' : 'Add Attribute'}
              </Button>
            </div>
          </form>
        </section>
      </Dialog>

      {/* ── Delete Attribute (column) Confirmation ── */}
      <ConfirmDialog
        open={Boolean(attrToDelete)}
        onOpenChange={(isOpen) => !isOpen && !isDeletingAttr && setAttrToDelete(null)}
        onConfirm={() => {
          if (attrToDelete) void handleDeleteAttribute(attrToDelete);
        }}
        variant="destructive"
        icon={Trash2}
        title={`Delete attribute "${attrToDelete?.label ?? ''}"?`}
        description={
          <>
            The <strong className="text-foreground">{attrToDelete?.label}</strong> column will be
            removed from {activeList?.name ?? 'this list'}
            {attrToDelete && itemsUsingAttr(attrToDelete) > 0 ? (
              <>
                , and the values stored on{' '}
                <strong className="text-foreground">
                  {itemsUsingAttr(attrToDelete)} entr
                  {itemsUsingAttr(attrToDelete) === 1 ? 'y' : 'ies'}
                </strong>{' '}
                will no longer be shown or exported
              </>
            ) : null}
            . Forms and imports that rely on this attribute may stop working.
          </>
        }
        confirmText="Delete attribute"
        isLoading={isDeletingAttr}
      />

      {/* ── Delete Item Confirmation ── */}
      <ConfirmDialog
        open={Boolean(itemToDelete)}
        onOpenChange={(isOpen) => !isOpen && !isDeletingItem && setItemToDelete(null)}
        onConfirm={() => {
          if (itemToDelete) void handleDeleteItem(itemToDelete);
        }}
        variant="destructive"
        icon={Trash2}
        title={`Delete "${itemToDelete?.label ?? ''}"?`}
        description={
          <>
            <span className="font-mono text-foreground">{itemToDelete?.code}</span> will be removed
            from {activeList?.name ?? 'this list'}. Dropdowns that offered it will no longer show
            it.
          </>
        }
        confirmText="Delete entry"
        isLoading={isDeletingItem}
      />

      {/* ── Delete Catalog Confirmation Modal ── */}
      <ConfirmDialog
        open={Boolean(listToDelete)}
        onOpenChange={(isOpen) => !isOpen && !isDeletingList && setListToDelete(null)}
        onConfirm={handleDeleteListConfirm}
        variant="destructive"
        icon={Trash2}
        title={`Delete catalog "${listToDelete?.name ?? ''}"?`}
        confirmText="Delete Catalog"
        cancelText="Cancel"
        isLoading={isDeletingList}
      >
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-foreground space-y-2">
          <p className="font-semibold text-destructive">
            Are you sure you want to delete this catalog?
          </p>
          <p className="text-muted-foreground leading-relaxed">
            You are about to delete{' '}
            <strong className="text-foreground">{listToDelete?.name}</strong> (
            <span className="font-mono text-foreground font-semibold">{listToDelete?.code}</span>
            ).
          </p>
          <p className="text-muted-foreground leading-relaxed">
            This will permanently remove the catalog, along with its{' '}
            <strong className="text-foreground">
              {listToDelete ? getAttributes(listToDelete.code).length : 0} defined attributes
            </strong>{' '}
            and all{' '}
            <strong className="text-foreground">
              {listToDelete ? getItems(listToDelete.code).length : 0} items
            </strong>
            . This action cannot be undone.
          </p>
        </div>
      </ConfirmDialog>

      {/* (toast rendered globally) */}
    </div>
  );
}
