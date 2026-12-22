import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Copy,
  Download,
  GripVertical,
  Eye,
  Save,
  Send,
  Trash2,
  ChevronUp,
  ChevronDown,
  Upload,
  Undo2,
  Redo2,
  Plus,
  SlidersHorizontal,
  Sliders,
  X,
  Layers,
  LayoutTemplate,
  Type,
  ShieldCheck,
  GitBranch,
  Lock,
  ArrowLeft,
  Edit3,
  FolderKanban,
  CheckCircle2,
  Tag,
  GitCompare,
  Loader2,
  AlertCircle,
  CircleDot,
  MoreHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { scrollBehavior } from '@/lib/motion';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import { FormRenderer } from './FormRenderer';
import { TSRF_V1, TSRF_WORKFLOW } from './seed';
import { useLov } from '@/features/lov';
import { useAuth } from '@/features/auth/AuthContext';
import { apiFetch } from '@/lib/api';
import { validateFormDefinition, validateFormWorkflow, pruneWorkflowForFields } from './validation';
import { stagePermissionsForRole } from './preview';
import { conditionLeaves, requirementMode, sectionAccessKey } from './rules';
import type {
  FieldType,
  FormDefinition,
  FormDirectoryItem,
  FormField,
  FormSection,
  FormWorkflow,
} from './types';
export type { FormDirectoryItem };
import { moveFieldWithinSections } from './reorder';
import { parseFormDefinitionImport } from './importSchema';
import { diffFormDefinitions, diffFormWorkflows } from './versionDiff';
import { resolveDraftSaveRequest } from './draftPersistence';
import { useFormsDirectory } from './useFormsDirectory';
import { createEditorHistory, editorHistoryReducer, historyShortcut } from './editorHistory';
import { FieldPaletteSidebar, PALETTE, PALETTE_META } from './components/FieldPaletteSidebar';
import {
  VisibilityEditor,
  FieldOptionsEditor,
  RequirementSelect,
} from './components/FieldLogicEditors';
import { FormBuilderModals } from './components/FormBuilderModals';
import {
  PublishProblemsDialog,
  PublishReviewDialog,
  VersionChangeList,
} from './components/PublishReviewDialogs';
import { describePublishProblems } from './publishProblems';
import type { PublishProblem, PublishProblemTarget } from './publishProblems';
import { WorkflowStageMatrix, WORKFLOW_ROLES } from './components/WorkflowStageMatrix';
import { StageFieldAccessMatrix } from './components/StageFieldAccessMatrix';
import { FormDesignPanel } from './components/FormDesignPanel';
import { MAX_STEP_NAME_LENGTH, listStepNames, resolveRepeaterDisplay } from './layout';

function flattenPermissionFields(
  fields: FormField[],
  prefix = '',
): Array<{ key: string; label: string }> {
  return fields.flatMap((field) => {
    const key = prefix ? `${prefix}.${field.key}` : field.key;
    return [
      { key, label: `${prefix ? `${prefix} / ` : ''}${field.label}` },
      ...flattenPermissionFields(field.rowFields ?? [], key),
    ];
  });
}

function collectFieldIds(fields: FormField[]): string[] {
  return fields.flatMap((field) => [field.id, ...collectFieldIds(field.rowFields ?? [])]);
}

function extractAllFieldKeys(def: FormDefinition | null | undefined): Set<string> {
  if (!def || !Array.isArray(def.sections)) return new Set();
  const keys = new Set<string>();
  const collect = (fieldsList: FormField[], prefix = '') => {
    fieldsList.forEach((f) => {
      const fullKey = prefix ? `${prefix}.${f.key}` : f.key;
      keys.add(fullKey);
      if (Array.isArray(f.rowFields)) {
        collect(f.rowFields, fullKey);
      }
    });
  };
  def.sections.forEach((sec) => {
    if (Array.isArray(sec.fields)) {
      collect(sec.fields);
    }
  });
  return keys;
}

function toFieldKeySlug(label: string, fallback: string): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return slug || fallback;
}

const REPEATER_ROW_FIELD_TYPES: Array<{ type: FieldType; label: string }> = [
  { type: 'text', label: 'Text' },
  { type: 'textarea', label: 'Long Text' },
  { type: 'number', label: 'Number' },
  { type: 'date', label: 'Date' },
  { type: 'time', label: 'Time' },
  { type: 'select', label: 'Select Dropdown' },
  { type: 'checkbox', label: 'Checkbox' },
  { type: 'lookup', label: 'LOV Lookup' },
  { type: 'entity_lookup', label: 'Entity Lookup' },
];

function makeUniqueFieldKey(
  baseKey: string,
  excludeFieldId: string,
  def: FormDefinition,
  reservedKeys?: Set<string>,
): string {
  const existingKeys = new Set<string>(reservedKeys ?? []);
  def.sections.forEach((section) => {
    section.fields.forEach((field) => {
      if (field.id !== excludeFieldId && field.key) {
        existingKeys.add(field.key);
      }
    });
  });
  if (!existingKeys.has(baseKey)) return baseKey;
  let suffix = 2;
  while (existingKeys.has(`${baseKey}_${suffix}`)) {
    suffix += 1;
  }
  return `${baseKey}_${suffix}`;
}

function makeUniqueRowFieldKey(
  baseKey: string,
  excludeRowFieldId: string,
  rowFields: FormField[],
  repeaterKey: string,
  reservedKeys?: Set<string>,
): string {
  const existingKeys = new Set<string>();
  rowFields.forEach((field) => {
    if (field.id !== excludeRowFieldId && field.key) {
      existingKeys.add(field.key);
    }
  });
  const isTaken = (candidate: string) =>
    existingKeys.has(candidate) || Boolean(reservedKeys?.has(`${repeaterKey}.${candidate}`));
  if (!isTaken(baseKey)) return baseKey;
  let suffix = 2;
  while (isTaken(`${baseKey}_${suffix}`)) {
    suffix += 1;
  }
  return `${baseKey}_${suffix}`;
}

function isAutoGeneratedFieldKey(field: FormField): boolean {
  const prevSlug = toFieldKeySlug(field.label, field.type);
  const hasNumericSuffix = (prefix: string) =>
    field.key.startsWith(`${prefix}_`) && /^\d+$/.test(field.key.slice(prefix.length + 1));
  return field.key === prevSlug || hasNumericSuffix(prevSlug) || hasNumericSuffix(field.type);
}

function cloneDefinition(): FormDefinition {
  return structuredClone(TSRF_V1);
}

export function parseFormBuilderPath(pathname: string): {
  formKey?: string;
  version?: string;
  role?: string;
  stage?: string;
  isPreview: boolean;
} {
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  const segments = clean.split('/').map(decodeURIComponent);
  if (segments[0] !== 'form-builder') {
    return { isPreview: false };
  }
  const rest = segments.slice(1);
  let formKey: string | undefined;
  let remaining = rest;

  if (remaining[0] === 'forms' && remaining[1]) {
    formKey = remaining[1];
    remaining = remaining.slice(2);
  }

  let role: string | undefined;
  let stage: string | undefined;
  let version: string | undefined;
  let isPreview = false;

  if (remaining[0] === 'preview') {
    isPreview = true;
    role = remaining[1] || undefined;
    stage = remaining[2] || undefined;
    version = remaining[3] || undefined;
  } else if (remaining[0] === 'versions') {
    version = remaining[1] || undefined;
  }

  return { formKey, version, role, stage, isPreview };
}

export function FormBuilderLoadingSkeleton({ formKey }: { formKey: string }) {
  return (
    <div className="space-y-4">
      {/* Top Header Skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <div className="h-8 w-24 rounded-md bg-muted/60 animate-pulse" />
          <span className="text-muted-foreground/30">/</span>
          <div className="h-6 w-48 rounded-md bg-muted/70 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 rounded-md bg-muted/50 animate-pulse" />
          <div className="h-8 w-20 rounded-md bg-muted/50 animate-pulse" />
        </div>
      </div>

      {/* Main Studio Banner & Centered Status */}
      <div className="relative overflow-hidden rounded-xl border border-border bg-card p-8 shadow-sm min-h-[460px] flex flex-col items-center justify-center">
        <div className="relative z-10 flex flex-col items-center text-center max-w-sm space-y-3.5">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted border border-border">
            <Loader2 className="h-7 w-7 text-primary animate-spin" aria-hidden="true" />
          </div>

          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground tracking-tight">
              Loading Form Canvas
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Retrieving schema definition, workflow stages, and access permissions for{' '}
              <span className="font-mono text-foreground font-medium">{formKey}</span>...
            </p>
          </div>
        </div>

        {/* Shimmering wireframe background */}
        <div className="w-full max-w-3xl mt-10 grid grid-cols-1 md:grid-cols-3 gap-3 opacity-30 pointer-events-none">
          <div className="space-y-2 p-3 rounded-lg border border-border/60 bg-muted/40">
            <div className="h-4 w-3/4 rounded bg-muted animate-pulse" />
            <div className="h-8 w-full rounded bg-muted animate-pulse" />
            <div className="h-8 w-full rounded bg-muted animate-pulse" />
          </div>
          <div className="space-y-2 p-3 rounded-lg border border-border/60 bg-muted/40 md:col-span-2">
            <div className="h-4 w-1/2 rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

function formatSavedTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** Persistent save state next to the Save button; a toast alone disappears too quickly. */
function SaveStatusChip({
  saving,
  failed,
  dirty,
  lastSavedAt,
  onRetry,
}: {
  saving: boolean;
  failed: boolean;
  dirty: boolean;
  lastSavedAt: Date | null;
  onRetry: () => void;
}) {
  const tone = saving
    ? 'border-border bg-muted text-muted-foreground'
    : failed
      ? 'border-destructive/30 bg-destructive/10 text-destructive'
      : dirty
        ? 'border-warning/30 bg-warning/10 text-warning'
        : 'border-success/30 bg-success/10 text-success';
  return (
    <span className="inline-flex items-center gap-1">
      <span
        role="status"
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tabular-nums whitespace-nowrap',
          tone,
        )}
      >
        {saving ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            Saving…
          </>
        ) : failed ? (
          <>
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
            Autosave failed
          </>
        ) : dirty ? (
          <>
            <CircleDot className="h-3 w-3" aria-hidden="true" />
            Unsaved changes
          </>
        ) : (
          <>
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            {lastSavedAt ? `Saved · ${formatSavedTime(lastSavedAt)}` : 'Saved'}
          </>
        )}
      </span>
      {failed && !saving && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-7 px-1.5 text-xs text-destructive"
          onClick={onRetry}
        >
          Retry
        </Button>
      )}
    </span>
  );
}

interface HeaderMoreAction {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
}

/**
 * Disclosure for secondary header actions (rename, tag, import/export, delete). Escape or an outside
 * click closes it; focus returns to the trigger so dialogs opened from it restore focus correctly.
 */
function HeaderMoreMenu({ actions }: { actions: HeaderMoreAction[] }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = React.useId();

  useEffect(() => {
    if (!open) return;
    const items = () =>
      Array.from(
        containerRef.current?.querySelectorAll<HTMLButtonElement>('[data-more-item]:not(:disabled)') ??
          [],
      );
    items()[0]?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const list = items();
      if (list.length === 0) return;
      event.preventDefault();
      const index = list.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === 'ArrowDown'
          ? (index + 1) % list.length
          : (index - 1 + list.length) % list.length;
      list[next]?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        className="h-9 gap-1.5 text-xs"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        More
      </Button>
      {open && (
        <div
          id={menuId}
          className="animate-pop-in absolute right-0 top-full z-40 mt-1 w-56 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
          style={{ '--pop-origin': 'top right' } as React.CSSProperties}
        >
          <ul className="space-y-0.5">
            {actions.map((action) => {
              const Icon = action.icon;
              return (
                <li key={action.label}>
                  {action.separatorBefore && (
                    <div role="separator" className="my-1 h-px bg-border" />
                  )}
                  <button
                    type="button"
                    data-more-item
                    disabled={action.disabled}
                    onClick={() => {
                      setOpen(false);
                      triggerRef.current?.focus();
                      action.onSelect();
                    }}
                    className={cn(
                      'flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
                      action.destructive
                        ? 'text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10'
                        : 'text-foreground hover:bg-muted focus-visible:bg-muted',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {action.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function FormBuilderPage() {
  const location = useLocation();
  const rawParams = useParams<{
    formKey?: string;
    version?: string;
    role?: string;
    stage?: string;
  }>();
  const parsedPath = useMemo(() => parseFormBuilderPath(location.pathname), [location.pathname]);
  const routeFormKey = rawParams.formKey ?? parsedPath.formKey;
  const routeVersion = rawParams.version ?? parsedPath.version;
  const routeRole = rawParams.role ?? parsedPath.role;
  const routeStage = rawParams.stage ?? parsedPath.stage;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { success: toastSuccess, error: toastError, warning: toastWarning } = useToast();
  const activeFormKey = routeFormKey ?? searchParams.get('form') ?? 'tsrf';
  const basePath = routeFormKey
    ? `/form-builder/forms/${encodeURIComponent(routeFormKey)}`
    : activeFormKey !== 'tsrf'
      ? `/form-builder/forms/${encodeURIComponent(activeFormKey)}`
      : '/form-builder';

  const [editorHistory, dispatchEditorHistory] = useReducer(
    editorHistoryReducer,
    {
      definition: cloneDefinition(),
      workflow: structuredClone(TSRF_WORKFLOW),
    },
    createEditorHistory,
  );
  const definition = editorHistory.present.definition;
  const workflow = editorHistory.present.workflow;
  const [editRevision, setEditRevision] = useState(0);
  const [isDefinitionLoaded, setIsDefinitionLoaded] = useState(false);
  const savedRevisionRef = useRef(0);
  const autosaveErrorRevisionRef = useRef<number | null>(null);
  const saveDraftRef = useRef<(automatic: boolean, revision: number) => Promise<void>>(
    async () => undefined,
  );
  const setDefinition = (update: React.SetStateAction<FormDefinition>) => {
    autosaveErrorRevisionRef.current = null;
    setEditRevision((revision) => revision + 1);
    dispatchEditorHistory({
      type: 'update',
      update: (snapshot) => ({
        ...snapshot,
        definition: typeof update === 'function' ? update(snapshot.definition) : update,
      }),
    });
  };
  const setWorkflow = (update: React.SetStateAction<FormWorkflow>) => {
    autosaveErrorRevisionRef.current = null;
    setEditRevision((revision) => revision + 1);
    dispatchEditorHistory({
      type: 'update',
      update: (snapshot) => ({
        ...snapshot,
        workflow: typeof update === 'function' ? update(snapshot.workflow) : update,
      }),
    });
  };
  const [selectedId, setSelectedId] = useState(definition.sections[1]?.fields[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<'canvas' | 'design' | 'workflow' | 'permissions'>(
    'canvas',
  );
  const handleTabChange = useCallback(
    (nextTab: 'canvas' | 'design' | 'workflow' | 'permissions') => setActiveTab(nextTab),
    [],
  );
  const [sidebarTab, setSidebarTab] = useState<'palette' | 'outline'>('palette');
  const [paletteSearch, setPaletteSearch] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'settings' | 'logic' | 'governance'>('settings');
  const [showAdvancedFieldKey, setShowAdvancedFieldKey] = useState(false);
  const autoKeyFieldIdsRef = useRef<Set<string>>(new Set());
  const manuallyEditedKeyIdsRef = useRef<Set<string>>(new Set());
  const [mobileStudioView, setMobileStudioView] = useState<'canvas' | 'palette' | 'properties'>(
    'canvas',
  );
  // Between 1024px and 1536px the palette and the inspector share one column.
  const [desktopSidePanel, setDesktopSidePanel] = useState<'palette' | 'properties'>('properties');
  const [isDeletingDraft, setIsDeletingDraft] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showRetireConfirmModal, setShowRetireConfirmModal] = useState(false);
  const [restrictedStagesToConfirm, setRestrictedStagesToConfirm] = useState<string[]>([]);
  const [showRestrictedConfirm, setShowRestrictedConfirm] = useState(false);
  const [publishProblems, setPublishProblems] = useState<PublishProblem[]>([]);
  const [showPublishReview, setShowPublishReview] = useState(false);
  const [retiredKeysToConfirm, setRetiredKeysToConfirm] = useState<string[]>([]);
  const [fieldToDeletePrompt, setFieldToDeletePrompt] = useState<{
    field: FormField;
    sectionId: string;
  } | null>(null);
  const [sectionToDeletePrompt, setSectionToDeletePrompt] = useState<{
    sectionId: string;
    title: string;
    publishedFieldKeys: string[];
  } | null>(null);
  const propertiesPanelRef = useRef<HTMLDivElement>(null);

  const selectFieldAndScroll = (fieldId: string) => {
    setSelectedId(fieldId);
    setShowAdvancedFieldKey(false);
    setDesktopSidePanel('properties');
    if (window.innerWidth < 1024) {
      setMobileStudioView('properties');
    }
    propertiesPanelRef.current?.scrollTo?.({ top: 0 });
  };
  const [preview, setPreview] = useState(() => Boolean(routeRole && routeStage));
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);
  const [definitionId, setDefinitionId] = useState<string | null>(null);
  const [draftVersionId, setDraftVersionId] = useState<string | null>(null);
  const [publishedFieldIds, setPublishedFieldIds] = useState<Set<string>>(() => new Set());
  const [publishedBaseline, setPublishedBaseline] = useState<FormDefinition | null>(null);
  const [publishedWorkflowBaseline, setPublishedWorkflowBaseline] = useState<FormWorkflow | null>(
    null,
  );
  const publishedFieldKeys = React.useMemo(
    () => extractAllFieldKeys(publishedBaseline),
    [publishedBaseline],
  );
  const [availableVersions, setAvailableVersions] = useState<
    Array<{ id?: string; version: number; status: string; versionName?: string | null }>
  >([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [showRenameFormModal, setShowRenameFormModal] = useState(false);
  const [showEditVersionNameModal, setShowEditVersionNameModal] = useState(false);
  const [showActivateVersionModal, setShowActivateVersionModal] = useState(false);
  const [isActivatingVersion, setIsActivatingVersion] = useState(false);
  const [editingFormName, setEditingFormName] = useState(definition.name);
  const [editingVersionName, setEditingVersionName] = useState(definition.versionName ?? '');
  const [isUpdatingFormName, setIsUpdatingFormName] = useState(false);
  const [isUpdatingVersionName, setIsUpdatingVersionName] = useState(false);
  const [saving, setSaving] = useState(false);
  // Drives the persistent save-status chip (the toast alone disappears).
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [autosaveFailedRevision, setAutosaveFailedRevision] = useState<number | null>(null);

  const {
    availableForms,
    loadAvailableForms,
    allFormsList,
    formsDirectoryCounts,
    filteredFormsDirectory,
    formsDirectoryOpen,
    setFormsDirectoryOpen,
    formsDirectorySearch,
    setFormsDirectorySearch,
    formsDirectoryFilter,
    setFormsDirectoryFilter,
    formsDirectorySort,
    setFormsDirectorySort,
    switchForm,
    formToDelete,
    setFormToDelete,
    deleteForm,
    isDeletingForm,
    newFormModalOpen,
    setNewFormModalOpen,
    openNewFormModal,
    newFormTitle,
    newFormKey,
    setNewFormKey,
    newFormVersionName,
    setNewFormVersionName,
    newFormTemplate,
    setNewFormTemplate,
    setIsKeyManuallyEdited,
    handleTitleChange,
    handleCreateNewForm,
    isCreatingForm,
  } = useFormsDirectory({
    activeFormKey,
    hasUnsavedWork: () => saving || editRevision > savedRevisionRef.current,
  });
  const saveInFlightRef = useRef(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [permissionRole, setPermissionRole] = useState(() => routeRole || 'department_requester');
  const [permissionStageId, setPermissionStageId] = useState(
    () => routeStage || workflow.initialStage || workflow.stages[0]?.id || 'dispatch_assignment',
  );
  const [isBulkStageMode, setIsBulkStageMode] = useState(false);
  const [bulkSelectedStageIds, setBulkSelectedStageIds] = useState<string[]>([]);
  const { lists, getActiveItems, getAttributes } = useLov();
  const { currentUser } = useAuth();
  const fields = useMemo(
    () => definition.sections.flatMap((section) => section.fields),
    [definition.sections],
  );
  const selectedField = useMemo(
    () => fields.find((field) => field.id === selectedId),
    [fields, selectedId],
  );
  const selectedRuleCount =
    (selectedField?.rules?.length ?? 0) +
    [selectedField?.visibility, selectedField?.requireWhen, selectedField?.editableWhen].reduce(
      (count, group) => count + (group ? conditionLeaves(group).length : 0),
      0,
    );
  const conditionSources = useMemo(
    () =>
      fields.map((field) => {
        if (field.dataSource?.kind !== 'lov') return field;
        const options = getActiveItems(field.dataSource.listCode).map((item) => ({
          value: item.code,
          label: item.label,
        }));
        return { ...field, options: options.length > 0 ? options : field.options };
      }),
    [fields, getActiveItems],
  );
  const permissionFields = useMemo(
    () =>
      definition.sections.flatMap((section) => [
        { key: sectionAccessKey(section.id), label: `Section: ${section.title}` },
        ...flattenPermissionFields(section.fields),
      ]),
    [definition.sections],
  );
  const selectedPermissionStage = useMemo(
    () => workflow.stages.find((stage) => stage.id === permissionStageId) ?? workflow.stages[0],
    [workflow.stages, permissionStageId],
  );
  const previewProjection = useMemo(() => {
    if (!preview || !selectedPermissionStage) {
      return { definition, fieldAccess: {} };
    }
    // Mirror live intake and the backend: unset fields default to editable at the initial stage.
    const defaultField = selectedPermissionStage.id === workflow.initialStage ? 'edit' : undefined;
    return {
      definition,
      fieldAccess: stagePermissionsForRole(
        definition,
        selectedPermissionStage,
        permissionRole,
        defaultField,
      ),
    };
  }, [preview, definition, selectedPermissionStage, permissionRole, workflow.initialStage]);
  const previewUnavailableSources = useMemo(() => {
    if (!preview) return [];
    const sources = new Set<string>();
    const labels = new Map<string, string>();
    const indexFields = (items: FormField[], prefix = '') =>
      items.forEach((field) => {
        const path = prefix ? `${prefix}.${field.key}` : field.key;
        labels.set(path, field.label);
        indexFields(field.rowFields ?? [], path);
      });
    definition.sections.forEach((section) => indexFields(section.fields));
    const resolveSource = (key: string, prefix: string) => {
      let scope = prefix;
      while (scope) {
        const path = `${scope}.${key}`;
        if (labels.has(path)) return path;
        scope = scope.includes('.') ? scope.slice(0, scope.lastIndexOf('.')) : '';
      }
      return key;
    };
    const collect = (items: FormField[], prefix = '') =>
      items.forEach((field) => {
        field.rules?.forEach((rule) => sources.add(resolveSource(rule.when.field, prefix)));
        [field.visibility, field.requireWhen, field.editableWhen].forEach(
          (group) =>
            group &&
            conditionLeaves(group).forEach((condition) =>
              sources.add(resolveSource(condition.field, prefix)),
            ),
        );
        const path = prefix ? `${prefix}.${field.key}` : field.key;
        collect(field.rowFields ?? [], path);
      });
    previewProjection.definition.sections.forEach((section) => {
      section.rules?.forEach((rule) => sources.add(rule.when.field));
      if (section.visibility)
        conditionLeaves(section.visibility).forEach((condition) => sources.add(condition.field));
      collect(section.fields);
    });
    return [...sources]
      .filter((key) => previewProjection.fieldAccess[key] !== 'edit')
      .map((key) => ({
        key,
        label: labels.get(key) ?? key,
        access: previewProjection.fieldAccess[key] === 'read' ? 'read-only' : 'hidden',
      }));
  }, [preview, previewProjection, definition.sections]);
  const versionChanges = useMemo(() => {
    if (definition.status !== 'draft' || !publishedBaseline) return [];
    return [
      ...diffFormDefinitions(publishedBaseline, definition),
      ...diffFormWorkflows(publishedWorkflowBaseline, workflow),
    ];
  }, [definition.status, publishedBaseline, definition, publishedWorkflowBaseline, workflow]);
  const previewUrl = (role: string, stageId?: string) => {
    const targetStageId =
      stageId ||
      selectedPermissionStage?.id ||
      workflow.initialStage ||
      workflow.stages[0]?.id ||
      '';
    return `${basePath}/preview/${encodeURIComponent(role)}/${encodeURIComponent(targetStageId)}${routeVersion ? `/${encodeURIComponent(routeVersion)}` : ''}`;
  };
  const openPreview = () => {
    if (editRevision > savedRevisionRef.current) {
      void saveDraftRef.current(true, editRevision);
    }
    const stageId =
      selectedPermissionStage?.id ?? workflow.initialStage ?? workflow.stages[0]?.id ?? '';
    navigate(previewUrl(permissionRole, stageId));
    setPreview(true);
  };
  const leavePreview = () => {
    navigate(routeVersion ? `${basePath}/versions/${routeVersion}` : basePath);
    setPreview(false);
  };
  const selectVersion = (version: string) => {
    if (saving || editRevision > savedRevisionRef.current) {
      toastWarning('Save the current changes before switching versions.');
      return;
    }
    navigate(version === 'working' ? basePath : `${basePath}/versions/${version}`);
  };

  useEffect(() => {
    if (!isDefinitionLoaded) return;
    if (!routeRole && !routeStage) {
      setPreview(false);
      return;
    }
    const validRole = WORKFLOW_ROLES.includes(routeRole ?? '') ? routeRole! : WORKFLOW_ROLES[0];
    const validStage = workflow.stages.some((stage) => stage.id === routeStage)
      ? routeStage!
      : workflow.initialStage || workflow.stages[0]?.id;

    if (!validStage) {
      navigate(basePath, { replace: true });
      return;
    }

    if (validRole !== routeRole || validStage !== routeStage) {
      navigate(previewUrl(validRole, validStage), { replace: true });
      return;
    }

    setPermissionRole(validRole);
    setPermissionStageId(validStage);
    setPreview(true);
  }, [
    basePath,
    isDefinitionLoaded,
    navigate,
    routeRole,
    routeStage,
    workflow.stages,
    workflow.initialStage,
  ]);

  useEffect(() => {
    let cancelled = false;
    setIsDefinitionLoaded(false);
    apiFetch(`/api/forms/${encodeURIComponent(activeFormKey)}`)
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error('Unable to load saved form versions.');
        return response.json();
      })
      .then((saved) => {
        if (cancelled) return;
        if (!saved) {
          setIsDefinitionLoaded(true);
          return;
        }
        setDefinitionId(saved.id);
        const versions = [...saved.versions].sort((a, b) => b.version - a.version);
        setAvailableVersions(
          versions.map((version) => ({
            id: version.id,
            version: version.version,
            status: version.status,
            versionName: version.versionName ?? version.schema?.versionName ?? null,
          })),
        );
        const published = versions.find((version) => version.status === 'published');
        setPublishedWorkflowBaseline(published?.workflow ?? null);
        setPublishedBaseline(
          published?.schema
            ? {
                ...published.schema,
                name: saved.name || published.schema.name,
                version: published.version,
                versionName: published.versionName ?? published.schema.versionName ?? null,
                status: 'published',
              }
            : null,
        );
        setPublishedFieldIds(
          published?.schema
            ? new Set(
                collectFieldIds(
                  published.schema.sections.flatMap(
                    (section: { fields?: FormField[] }) => section.fields ?? [],
                  ),
                ),
              )
            : new Set(),
        );
        const activeDraft = versions.find((version) => version.status === 'draft');
        const requestedVersion = routeVersion
          ? versions.find((version) => String(version.version) === routeVersion)
          : undefined;
        if (routeVersion && !requestedVersion) {
          toastWarning(`Form version ${routeVersion} was not found.`);
        }
        const selected =
          requestedVersion ??
          activeDraft ??
          versions.find((version) => version.status === 'published');
        if (selected?.schema) {
          savedRevisionRef.current = 0;
          setEditRevision(0);
          const resolvedVersionName = selected.versionName ?? selected.schema?.versionName ?? null;
          dispatchEditorHistory({
            type: 'reset',
            snapshot: {
              definition: {
                ...selected.schema,
                name: saved.name || selected.schema.name,
                version: selected.version,
                versionName: resolvedVersionName,
                status: selected.status,
              },
              workflow: selected.workflow?.stages
                ? selected.workflow
                : structuredClone(TSRF_WORKFLOW),
            },
          });
          setSelectedVersionId(selected.id ?? null);
          setDraftVersionId(selected.status === 'draft' ? selected.id : null);
          setSelectedId(
            selected.schema.sections[1]?.fields[0]?.id ??
              selected.schema.sections[0]?.fields[0]?.id ??
              '',
          );
          const loadedStages = selected.workflow?.stages ?? TSRF_WORKFLOW.stages;
          const loadedInitialStage = selected.workflow?.initialStage ?? loadedStages[0]?.id;
          if (
            loadedInitialStage &&
            !loadedStages.some((s: { id: string }) => s.id === permissionStageId)
          ) {
            setPermissionStageId(loadedInitialStage);
          }
        }
        setIsDefinitionLoaded(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toastError(error instanceof Error ? error.message : 'Unable to load form definition.');
          setIsDefinitionLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, activeFormKey, routeVersion]);

  const saveDraft = async (automatic = false, revision = editRevision) => {
    if (saving || saveInFlightRef.current) return;
    const saveRequest = resolveDraftSaveRequest({
      loaded: isDefinitionLoaded,
      definitionId,
      draftVersionId,
      hasChanges: revision > savedRevisionRef.current,
    });
    if (!saveRequest) {
      if (!automatic)
        toastWarning(isDefinitionLoaded ? 'No unsaved changes.' : 'Wait for the form to load.');
      return;
    }
    saveInFlightRef.current = true;
    setSaving(true);
    try {
      const draft = { ...definition, status: 'draft' as const };
      const response = await apiFetch(saveRequest.url, {
        method: saveRequest.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: draft.key,
          name: draft.name,
          versionName: draft.versionName,
          schema: draft,
          workflow,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Unable to save draft.');

      // Safely extract version metadata whether returned as an object or top-level row
      const versionObj =
        typeof result.version === 'object' && result.version !== null ? result.version : result;
      const versionNum =
        typeof result.version === 'number'
          ? result.version
          : typeof versionObj?.version === 'number'
            ? versionObj.version
            : (definition.version ?? 1);
      const savedVersionId =
        (typeof versionObj?.id === 'string' ? versionObj.id : undefined) ?? result.id;
      const resolvedDefId =
        result.formDefinitionId ??
        versionObj?.formDefinitionId ??
        (typeof result.version === 'object' ? result.id : definitionId);

      if (resolvedDefId) setDefinitionId(resolvedDefId);
      if (savedVersionId) {
        setDraftVersionId(savedVersionId);
        setSelectedVersionId(savedVersionId);
      }

      savedRevisionRef.current = Math.max(savedRevisionRef.current, revision);
      autosaveErrorRevisionRef.current = null;
      setAutosaveFailedRevision(null);
      setLastSavedAt(new Date());

      dispatchEditorHistory({
        type: 'replace-present',
        update: (snapshot) => ({
          ...snapshot,
          definition: { ...snapshot.definition, version: versionNum, status: 'draft' },
        }),
      });

      setAvailableVersions((prev) => {
        const exists = prev.some((v) => v.version === versionNum);
        if (exists) {
          return prev.map((v) =>
            v.version === versionNum
              ? { ...v, id: savedVersionId, status: 'draft', versionName: draft.versionName }
              : v,
          );
        }
        return [
          {
            id: savedVersionId,
            version: versionNum,
            status: 'draft',
            versionName: draft.versionName,
          },
          ...prev,
        ].sort((a, b) => b.version - a.version);
      });

      if (!automatic) {
        toastSuccess(`Draft v${versionNum} saved successfully.`);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unable to save draft.';
      if (automatic) {
        autosaveErrorRevisionRef.current = revision;
        setAutosaveFailedRevision(revision);
        toastError(`Autosave failed: ${detail}`);
      } else {
        toastError(detail);
      }
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };
  saveDraftRef.current = saveDraft;

  useEffect(() => {
    if (
      !isDefinitionLoaded ||
      saving ||
      editRevision <= savedRevisionRef.current ||
      autosaveErrorRevisionRef.current === editRevision
    ) {
      return;
    }
    const revision = editRevision;
    const timer = window.setTimeout(() => {
      void saveDraftRef.current(true, revision);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [editRevision, isDefinitionLoaded, saving]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (editRevision > savedRevisionRef.current || saving) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [editRevision, saving]);

  const removeFieldDirectly = (fieldId: string) => {
    let removedFieldLabel: string | null = null;
    const updatedSections = definition.sections.map((s) => {
      const match = s.fields.find((f) => f.id === fieldId);
      if (match) removedFieldLabel = match.label;
      return {
        ...s,
        fields: s.fields.filter((f) => f.id !== fieldId),
      };
    });
    const updatedDefinition = { ...definition, sections: updatedSections };
    const allRemainingFields = updatedSections.flatMap((s) => s.fields);
    const pruned = pruneWorkflowForFields(
      workflow,
      allRemainingFields,
      updatedSections.map((section) => section.id),
    );
    autosaveErrorRevisionRef.current = null;
    setEditRevision((revision) => revision + 1);
    dispatchEditorHistory({
      type: 'apply',
      snapshot: { definition: updatedDefinition, workflow: pruned.workflow },
    });
    if (selectedId === fieldId) {
      setSelectedId('');
    }
    notifyUndoable(`${removedFieldLabel ? `Field "${removedFieldLabel}"` : 'Field'} removed.`);
  };

  const publish = async (
    bypassRetireCheck = false,
    acknowledgeRestrictedStages: string[] = [],
    reviewed = false,
  ) => {
    const pruned = pruneWorkflowForFields(
      workflow,
      fields,
      definition.sections.map((section) => section.id),
    );
    const activeWorkflow = pruned.workflow;
    const availableLovCodes = new Set(lists.map((list) => list.code));
    const statusListCode = activeWorkflow.statusListCode?.trim() || 'WORKFLOW_STATUSES';
    const activeStatusItems = getActiveItems(statusListCode);
    const allowedStatuses =
      activeStatusItems.length > 0
        ? new Set(activeStatusItems.map((item) => item.code))
        : statusListCode === 'WORKFLOW_STATUSES'
          ? undefined
          : new Set<string>();
    const errors = [
      ...validateFormDefinition(definition, availableLovCodes),
      ...validateFormWorkflow(
        activeWorkflow,
        fields,
        definition.sections.map((section) => section.id),
        allowedStatuses,
        availableLovCodes,
      ),
    ];
    if (errors.length) {
      setPublishProblems(describePublishProblems(errors, definition.sections));
      return;
    }
    setPublishProblems([]);
    if (!draftVersionId) {
      toastWarning('Save a draft before publishing.');
      return;
    }
    if (editRevision > savedRevisionRef.current) {
      toastWarning('Wait for the current draft changes to save before publishing.');
      return;
    }

    // Authors see exactly what goes live before it does. Later confirmations (retired fields,
    // restricted stages) arrive with bypassRetireCheck set, after this review was accepted.
    if (!bypassRetireCheck && !reviewed) {
      setShowPublishReview(true);
      return;
    }
    // Applied only once publishing goes ahead: storing it earlier counts as an unsaved edit.
    if (pruned.modified) {
      setWorkflow(activeWorkflow);
    }

    const currentPublishedKeys = extractAllFieldKeys(publishedBaseline);
    const currentKeys = extractAllFieldKeys(definition);
    const retiredKeys = [...currentPublishedKeys].filter((k) => !currentKeys.has(k));

    if (!bypassRetireCheck && retiredKeys.length > 0) {
      setRetiredKeysToConfirm(retiredKeys);
      setShowRetireConfirmModal(true);
      return;
    }

    setSaving(true);
    try {
      const response = await apiFetch(
        `/api/forms/versions/${encodeURIComponent(draftVersionId)}/publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            acknowledgeRestrictedStages,
            ...(retiredKeys.length > 0
              ? { confirmRetiredKeys: retiredKeys, acknowledgeFieldRetirement: true }
              : {}),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        if (result.code === 'RESTRICTED_STAGE_ACCESS' && Array.isArray(result.restrictedStages)) {
          setRestrictedStagesToConfirm(result.restrictedStages);
          setShowRestrictedConfirm(true);
          return;
        }
        if (
          result.canRetire &&
          Array.isArray(result.removedKeys) &&
          result.removedKeys.length > 0
        ) {
          setRetiredKeysToConfirm(result.removedKeys);
          setShowRetireConfirmModal(true);
          return;
        }
        throw new Error(result.error ?? 'Unable to publish form.');
      }
      const published = {
        ...definition,
        version: result.version,
        versionName: result.versionName ?? definition.versionName,
        status: 'published' as const,
      };
      savedRevisionRef.current = editRevision;
      dispatchEditorHistory({
        type: 'reset',
        snapshot: { definition: published, workflow: activeWorkflow },
      });
      setPublishedBaseline(published);
      setPublishedWorkflowBaseline(activeWorkflow);
      setPublishedFieldIds(new Set(collectFieldIds(fields)));
      setDraftVersionId(null);
      setShowRetireConfirmModal(false);
      setShowRestrictedConfirm(false);

      setAvailableVersions((prev) =>
        prev
          .map((v) => {
            if (v.version === result.version)
              return { ...v, status: 'published', versionName: published.versionName };
            if (v.status === 'published') return { ...v, status: 'archived' };
            return v;
          })
          .sort((a, b) => b.version - a.version),
      );

      const retiredNote =
        result.retiredKeys && result.retiredKeys.length > 0
          ? ` (Retired fields: ${result.retiredKeys.join(', ')})`
          : '';
      toastSuccess(`Form v${result.version} published successfully!${retiredNote}`);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to publish form.');
    } finally {
      setSaving(false);
    }
  };

  const showPublishProblem = (target: PublishProblemTarget) => {
    setPublishProblems([]);
    if (target.kind === 'workflow') {
      handleTabChange('workflow');
      return;
    }
    handleTabChange('canvas');
    if (target.kind === 'field') {
      selectFieldAndScroll(target.fieldId);
      return;
    }
    window.setTimeout(() => {
      const section = document.getElementById(`section-${target.sectionId}`);
      if (section && typeof section.scrollIntoView === 'function') {
        section.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      }
    }, 0);
  };

  const deleteDraft = async () => {
    if (!draftVersionId) {
      toastWarning('No active draft version selected to delete.');
      return;
    }
    setIsDeletingDraft(true);
    try {
      const response = await apiFetch(`/api/forms/versions/${encodeURIComponent(draftVersionId)}`, {
        method: 'DELETE',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Unable to delete draft.');

      const deletedVer = result.deletedVersion ?? definition.version;
      toastSuccess(`Draft v${deletedVer} deleted successfully.`);

      const remainingVersions = availableVersions.filter((v) => v.version !== deletedVer);
      setAvailableVersions(remainingVersions);
      setShowDeleteConfirm(false);
      setDraftVersionId(null);

      // Navigate to latest published version if available, or base form-builder
      const latestPublished = remainingVersions.find((v) => v.status === 'published');
      const latestDraft = remainingVersions.find((v) => v.status === 'draft');
      const nextTarget = latestPublished ?? latestDraft;
      if (nextTarget) {
        navigate(`${basePath}/versions/${nextTarget.version}`);
      } else {
        navigate(basePath);
      }
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to delete draft.');
    } finally {
      setIsDeletingDraft(false);
    }
  };

  const publishedVersionsList = React.useMemo(
    () => availableVersions.filter((v) => v.status === 'published'),
    [availableVersions],
  );
  const draftVersionsList = React.useMemo(
    () => availableVersions.filter((v) => v.status === 'draft'),
    [availableVersions],
  );
  const archivedVersionsList = React.useMemo(
    () => availableVersions.filter((v) => v.status === 'archived'),
    [availableVersions],
  );

  const handleRenameForm = async () => {
    const trimmed = editingFormName.trim();
    if (!trimmed) {
      toastWarning('Form template name cannot be empty.');
      return;
    }
    setIsUpdatingFormName(true);
    try {
      if (definitionId || activeFormKey) {
        const targetId = definitionId || activeFormKey;
        const response = await apiFetch(`/api/forms/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to rename form template.');
        }
      }
      dispatchEditorHistory({
        type: 'apply',
        snapshot: {
          definition: {
            ...definition,
            name: trimmed,
          },
          workflow,
        },
      });
      setEditRevision((rev) => rev + 1);
      setShowRenameFormModal(false);
      await loadAvailableForms();
      toastSuccess(`Form renamed to "${trimmed}".`);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to rename form.');
    } finally {
      setIsUpdatingFormName(false);
    }
  };

  const handleEditVersionName = async () => {
    const trimmed = editingVersionName.trim() || null;
    setIsUpdatingVersionName(true);
    try {
      const currentVerId = draftVersionId || selectedVersionId;
      if (currentVerId) {
        const response = await apiFetch(`/api/forms/versions/${encodeURIComponent(currentVerId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ versionName: trimmed }),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to update release label.');
        }
      }
      dispatchEditorHistory({
        type: 'apply',
        snapshot: {
          definition: {
            ...definition,
            versionName: trimmed ?? undefined,
          },
          workflow,
        },
      });
      setEditRevision((rev) => rev + 1);
      setAvailableVersions((prev) =>
        prev.map((v) => (v.version === definition.version ? { ...v, versionName: trimmed } : v)),
      );
      setShowEditVersionNameModal(false);
      await loadAvailableForms();
      toastSuccess(
        trimmed ? `Version release label set to "${trimmed}".` : 'Version release label cleared.',
      );
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to update release label.');
    } finally {
      setIsUpdatingVersionName(false);
    }
  };

  const handleSetActiveVersion = async () => {
    const targetId = selectedVersionId || draftVersionId;
    if (!targetId) return;
    setIsActivatingVersion(true);
    try {
      const response = await apiFetch(
        `/api/forms/versions/${encodeURIComponent(targetId)}/activate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to activate version.');
      }
      toastSuccess(`Version v${definition.version} is now the active live form template.`);
      setShowActivateVersionModal(false);

      // Clear the draft pointer – this version is now published, not a draft.
      setDraftVersionId(null);

      // Update status without bumping editRevision (which would trigger autosave)
      dispatchEditorHistory({
        type: 'replace-present',
        update: (snapshot) => ({
          ...snapshot,
          definition: { ...snapshot.definition, status: 'published' },
        }),
      });

      // Sync savedRevision so autosave doesn't re-trigger for the status-only change
      savedRevisionRef.current = editRevision;
      autosaveErrorRevisionRef.current = null;

      setAvailableVersions((prev) =>
        prev.map((v) => {
          if (v.id === targetId || v.version === definition.version) {
            return { ...v, status: 'published' };
          }
          if (v.status === 'published') {
            return { ...v, status: 'archived' };
          }
          return v;
        }),
      );
      await loadAvailableForms();
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to activate form version.');
    } finally {
      setIsActivatingVersion(false);
    }
  };

  const undoEdit = () => {
    if (editorHistory.past.length === 0) return;
    autosaveErrorRevisionRef.current = null;
    setEditRevision((revision) => revision + 1);
    dispatchEditorHistory({ type: 'undo' });
  };
  const redoEdit = () => {
    if (editorHistory.future.length === 0) return;
    autosaveErrorRevisionRef.current = null;
    setEditRevision((revision) => revision + 1);
    dispatchEditorHistory({ type: 'redo' });
  };
  const historyActionsRef = useRef({ undo: undoEdit, redo: redoEdit });
  historyActionsRef.current = { undo: undoEdit, redo: redoEdit };
  const editRevisionRef = useRef(editRevision);
  editRevisionRef.current = editRevision;
  const canUndoRef = useRef(false);
  canUndoRef.current = editorHistory.past.length > 0;

  /**
   * Confirms a removal with an Undo button. Call it right after the edit is applied: the button
   * only undoes while that removal is still the latest edit, so it can never revert something else.
   */
  const notifyUndoable = (message: string) => {
    const revisionAfterEdit = editRevisionRef.current + 1;
    toastSuccess(message, {
      action: {
        label: 'Undo',
        onClick: () => {
          if (editRevisionRef.current !== revisionAfterEdit || !canUndoRef.current) {
            toastWarning(
              "This can't be undone from here because the form changed afterwards. Use Undo in the toolbar to step back.",
            );
            return;
          }
          historyActionsRef.current.undo();
        },
      },
    });
  };
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // A dialog owns the keyboard while it is open.
      if (document.querySelector('[role="dialog"]')) return;
      const action = historyShortcut(event);
      if (!action) return;
      event.preventDefault();
      historyActionsRef.current[action]();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const updateField = (updates: Partial<FormField>) =>
    setDefinition((current) => ({
      ...current,
      sections: current.sections.map((section) => ({
        ...section,
        fields: section.fields.map((field) =>
          field.id === selectedId ? { ...field, ...updates } : field,
        ),
      })),
    }));
  const handleFieldLabelChange = (newLabel: string) => {
    if (!selectedField) return;
    const isPublished =
      publishedFieldKeys.has(selectedField.key) || publishedFieldIds.has(selectedField.id);
    const canAutoSlug =
      !isPublished &&
      !manuallyEditedKeyIdsRef.current.has(selectedField.id) &&
      (autoKeyFieldIdsRef.current.has(selectedField.id) || isAutoGeneratedFieldKey(selectedField));

    if (canAutoSlug) {
      autoKeyFieldIdsRef.current.add(selectedField.id);
      const trimmed = newLabel.trim();
      if (trimmed) {
        const nextKey = makeUniqueFieldKey(
          toFieldKeySlug(trimmed, selectedField.type),
          selectedField.id,
          definition,
          publishedFieldKeys,
        );
        updateField({ label: newLabel, key: nextKey });
        return;
      }
    }
    updateField({ label: newLabel });
  };
  const updateRepeaterRowField = (index: number, updater: (item: FormField) => FormField) => {
    if (!selectedField || selectedField.type !== 'repeater') return;
    updateField({
      rowFields: (selectedField.rowFields ?? []).map((item, itemIndex) =>
        itemIndex === index ? updater(item) : item,
      ),
    });
  };
  const addRepeaterRowField = (type: FieldType = 'text') => {
    if (!selectedField || selectedField.type !== 'repeater') return;
    const existingRows = selectedField.rowFields ?? [];
    const newId = `${selectedField.id}-row-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const defaultLabel = type === 'lookup' ? 'New LOV field' : 'New row field';
    const baseSlug = type === 'lookup' ? 'lov_field' : 'item';
    const nextKey = makeUniqueRowFieldKey(
      baseSlug,
      '',
      existingRows,
      selectedField.key,
      publishedFieldKeys,
    );
    autoKeyFieldIdsRef.current.add(newId);
    updateField({
      rowFields: [
        ...existingRows,
        {
          id: newId,
          key: nextKey,
          type,
          label: defaultLabel,
          section: selectedField.section,
          ...(type === 'select' ? { options: [{ value: 'option_1', label: 'Option 1' }] } : {}),
          ...(type === 'entity_lookup'
            ? {
                dataSource: {
                  kind: 'entity' as const,
                  entity: 'vehicles' as const,
                  valueField: 'id' as const,
                  labelField: 'plateNumber' as const,
                },
              }
            : {}),
        },
      ],
    });
  };
  const updateWorkflow = (updates: Partial<FormWorkflow>) =>
    setWorkflow((current) => ({ ...current, ...updates }));
  const updateStage = (index: number, updates: Partial<FormWorkflow['stages'][number]>) =>
    updateWorkflow({
      stages: workflow.stages.map((stage, stageIndex) =>
        stageIndex === index ? { ...stage, ...updates } : stage,
      ),
    });
  const updateTransition = (index: number, updates: Partial<FormWorkflow['transitions'][number]>) =>
    updateWorkflow({
      transitions: workflow.transitions.map((transition, transitionIndex) =>
        transitionIndex === index ? { ...transition, ...updates } : transition,
      ),
    });
  const addField = (type: FieldType, targetSectionId?: string) => {
    let sectionId = targetSectionId;
    if (!sectionId) {
      sectionId = selectedField ? selectedField.section : definition.sections[0]?.id;
    }
    const defaultLabel = `New ${type.replace(/_/g, ' ').replace(/\b[a-z]/g, (m) => m.toUpperCase())}`;
    const baseKey = makeUniqueFieldKey(
      toFieldKeySlug(defaultLabel, type),
      '',
      definition,
      publishedFieldKeys,
    );
    const newId = `field-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const field: FormField = {
      id: newId,
      key: baseKey,
      type,
      label: defaultLabel,
      section: sectionId || 'trip-details',
      width: 'half',
      required: false,
      ...(type === 'select' || type === 'radio'
        ? { options: [{ value: 'option_1', label: 'Option 1' }] }
        : {}),
      ...(type === 'repeater'
        ? {
            minRows: 0,
            rowFields: [
              {
                id: `field-${Date.now()}-row-1`,
                key: 'item',
                type: 'text' as const,
                label: 'Item',
                section: sectionId || 'trip-details',
              },
            ],
          }
        : {}),
      ...(type === 'entity_lookup'
        ? {
            dataSource: {
              kind: 'entity' as const,
              entity: 'vehicles' as const,
              valueField: 'id' as const,
              labelField: 'plateNumber' as const,
            },
          }
        : {}),
    };
    autoKeyFieldIdsRef.current.add(newId);
    setDefinition((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id === sectionId ? { ...section, fields: [...section.fields, field] } : section,
      ),
    }));
    setSelectedId(field.id);
    setShowAdvancedFieldKey(false);
    if (window.innerWidth < 1024) {
      setMobileStudioView('canvas');
    }
    propertiesPanelRef.current?.scrollTo?.({ top: 0 });
  };

  const duplicateField = (fieldId: string) => {
    setDefinition((current) => {
      let createdField: FormField | null = null;
      const newSections = current.sections.map((sec) => {
        const idx = sec.fields.findIndex((f) => f.id === fieldId);
        if (idx === -1) return sec;
        const target = sec.fields[idx];
        const newId = `field-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const copyLabel = `${target.label} (Copy)`;
        const newKey = makeUniqueFieldKey(
          toFieldKeySlug(copyLabel, target.type),
          '',
          current,
          publishedFieldKeys,
        );
        autoKeyFieldIdsRef.current.add(newId);
        createdField = {
          ...structuredClone(target),
          id: newId,
          key: newKey,
          label: copyLabel,
        };
        const updatedFields = [...sec.fields];
        updatedFields.splice(idx + 1, 0, createdField);
        return { ...sec, fields: updatedFields };
      });
      if (createdField) {
        setSelectedId((createdField as FormField).id);
        setShowAdvancedFieldKey(false);
        propertiesPanelRef.current?.scrollTo?.({ top: 0 });
      }
      return { ...current, sections: newSections };
    });
  };
  const moveField = (targetId: string | null, toSectionId?: string, explicitDraggedId?: string) => {
    const sourceFieldId = explicitDraggedId ?? draggedId;
    if (!sourceFieldId || (!toSectionId && sourceFieldId === targetId)) return;
    setDefinition((current) => {
      let sourceSectionIndex = -1;
      let sourceFieldIndex = -1;
      let targetSectionIndex = -1;
      let targetFieldIndex = -1;

      current.sections.forEach((s, sIdx) => {
        const fIdx = s.fields.findIndex((f) => f.id === sourceFieldId);
        if (fIdx >= 0) {
          sourceSectionIndex = sIdx;
          sourceFieldIndex = fIdx;
        }
        if (toSectionId) {
          if (s.id === toSectionId) {
            targetSectionIndex = sIdx;
          }
        } else if (targetId) {
          const tIdx = s.fields.findIndex((f) => f.id === targetId);
          if (tIdx >= 0) {
            targetSectionIndex = sIdx;
            targetFieldIndex = tIdx;
          }
        }
      });

      if (sourceSectionIndex < 0 || targetSectionIndex < 0) return current;

      const newSections = [...current.sections];
      const sourceSection = { ...newSections[sourceSectionIndex] };
      sourceSection.fields = [...sourceSection.fields];

      const [rawMovedField] = sourceSection.fields.splice(sourceFieldIndex, 1);
      const movedField: FormField = {
        ...rawMovedField,
        section: newSections[targetSectionIndex].id,
      };

      if (sourceSectionIndex === targetSectionIndex) {
        if (toSectionId && targetFieldIndex === -1) {
          sourceSection.fields.push(movedField);
        } else {
          sourceSection.fields.splice(targetFieldIndex, 0, movedField);
        }
        newSections[sourceSectionIndex] = sourceSection;
      } else {
        const targetSection = { ...newSections[targetSectionIndex] };
        targetSection.fields = [...targetSection.fields];
        if (toSectionId && targetFieldIndex === -1) {
          targetSection.fields.push(movedField);
        } else {
          targetSection.fields.splice(targetFieldIndex, 0, movedField);
        }
        newSections[sourceSectionIndex] = sourceSection;
        newSections[targetSectionIndex] = targetSection;
      }

      return { ...current, sections: newSections };
    });
    setDraggedId(null);
    setDragOverSectionId(null);
  };
  const moveFieldByOffset = (fieldId: string, offset: -1 | 1) =>
    setDefinition((current) => ({
      ...current,
      sections: moveFieldWithinSections(current.sections, fieldId, offset),
    }));

  const addSection = () => {
    const newSectionId = `section-${Date.now()}`;
    setDefinition((current) => ({
      ...current,
      sections: [
        ...current.sections,
        {
          id: newSectionId,
          title: 'New Section',
          fields: [],
        },
      ],
    }));
  };

  const updateSection = (
    id: string,
    updates: Partial<
      Pick<
        FormSection,
        | 'title'
        | 'description'
        | 'rules'
        | 'visibility'
        | 'columnSpan'
        | 'styleVariant'
        | 'badgeText'
        | 'step'
      >
    >,
  ) => {
    setDefinition((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id === id ? { ...section, ...updates } : section,
      ),
    }));
  };

  const performRemoveSection = (id: string) => {
    const targetSection = definition.sections.find((section) => section.id !== id);
    const sectionTitle = targetSection?.title || 'Section';
    const updatedSections = definition.sections.filter((section) => section.id !== id);
    const updatedDefinition = { ...definition, sections: updatedSections };
    const allRemainingFields = updatedSections.flatMap((s) => s.fields);
    const pruned = pruneWorkflowForFields(
      workflow,
      allRemainingFields,
      updatedSections.map((section) => section.id),
    );
    autosaveErrorRevisionRef.current = null;
    setEditRevision((revision) => revision + 1);
    dispatchEditorHistory({
      type: 'apply',
      snapshot: { definition: updatedDefinition, workflow: pruned.workflow },
    });
    if (
      targetSection?.fields.some((f) => f.id === selectedId) ||
      !allRemainingFields.some((f) => f.id === selectedId)
    ) {
      setSelectedId('');
    }
    notifyUndoable(`Section "${sectionTitle}" removed.`);
  };

  const removeSection = (id: string) => {
    const targetSection = definition.sections.find((s) => s.id === id);
    const publishedFieldsInSection =
      targetSection?.fields.filter((f) => publishedFieldKeys.has(f.key)) ?? [];
    if (publishedFieldsInSection.length > 0) {
      setSectionToDeletePrompt({
        sectionId: id,
        title: targetSection?.title || 'Untitled Section',
        publishedFieldKeys: publishedFieldsInSection.map((f) => f.key),
      });
      return;
    }
    performRemoveSection(id);
  };

  const moveSectionByOffset = (sectionId: string, offset: -1 | 1) => {
    setDefinition((current) => {
      const idx = current.sections.findIndex((s) => s.id === sectionId);
      if (idx < 0 || idx + offset < 0 || idx + offset >= current.sections.length) return current;
      const next = [...current.sections];
      const [moved] = next.splice(idx, 1);
      next.splice(idx + offset, 0, moved);
      return { ...current, sections: next };
    });
  };

  const handleDragOverScroll = (e: React.DragEvent) => {
    e.preventDefault();
    const container = (e.currentTarget.closest('main') || document.documentElement) as HTMLElement;
    const rect = container.getBoundingClientRect();
    const buffer = 100;
    const speed = 20;

    if (e.clientY - rect.top < buffer) {
      container.scrollBy({ top: -speed, behavior: 'auto' });
    } else if (rect.bottom - e.clientY < buffer) {
      container.scrollBy({ top: speed, behavior: 'auto' });
    }
  };

  const exportJson = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(definition, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${definition.key}-v${definition.version}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const importJson = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    try {
      const result = parseFormDefinitionImport(
        await file.text(),
        new Set(lists.map((list) => list.code)),
      );
      if (!result.definition) {
        toastWarning(result.errors.join(' '));
        return;
      }
      if (result.definition.key !== definition.key) {
        toastWarning(
          `This file is for "${result.definition.key}"; the current form is "${definition.key}".`,
        );
        return;
      }
      const imported = {
        ...result.definition,
        version: definition.version,
        status: 'draft' as const,
      };
      setDefinition(imported);
      setSelectedId(
        imported.sections.find((section) => section.fields.length > 0)?.fields[0].id ?? '',
      );
      toastSuccess('Schema imported locally. Save Draft to persist the changes.');
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to read the JSON file.');
    }
  };

  const publishDisabledReason = saving
    ? 'Wait for the draft to finish saving.'
    : definition.status === 'published'
      ? 'This version is already published. Edit the form to start a new draft.'
      : editRevision > savedRevisionRef.current
        ? 'Save your changes before publishing.'
        : null;

  if (!isDefinitionLoaded) {
    return <FormBuilderLoadingSkeleton formKey={activeFormKey} />;
  }

  if (preview)
    return (
      <div className="space-y-4 relative">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Preview: {definition.name}</h1>
          <Button variant="outline" onClick={leavePreview}>
            <Eye className="mr-2 h-4 w-4" />
            Back to Design
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
          <div className="min-w-48">
            <label htmlFor="preview-stage" className="mb-1 block text-xs font-semibold">
              Workflow stage
            </label>
            <Select
              id="preview-stage"
              value={selectedPermissionStage?.id ?? permissionStageId}
              onChange={(event) => {
                const stageId = event.target.value;
                setPermissionStageId(stageId);
                navigate(previewUrl(permissionRole, stageId), { replace: true });
              }}
            >
              {workflow.stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-48">
            <label htmlFor="preview-role" className="mb-1 block text-xs font-semibold">
              Role
            </label>
            <Select
              id="preview-role"
              value={permissionRole}
              onChange={(event) => {
                const role = event.target.value;
                setPermissionRole(role);
                navigate(previewUrl(role, selectedPermissionStage?.id ?? permissionStageId), {
                  replace: true,
                });
              }}
            >
              {WORKFLOW_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role.replaceAll('_', ' ')}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Preview applies the selected stage and role permissions first. Conditions can hide fields
          or sections, but cannot grant access or editing rights.
        </p>
        {previewUnavailableSources.length > 0 && (
          <div
            role="status"
            className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs"
          >
            To test these conditions, select a role and stage where their source fields are
            editable:{' '}
            {previewUnavailableSources
              .map((source) => `${source.label} (${source.access})`)
              .join(', ')}
            .
          </div>
        )}
        <FormRenderer
          key={`${selectedPermissionStage?.id ?? ''}:${permissionRole}`}
          definition={previewProjection.definition}
          fieldAccess={previewProjection.fieldAccess}
          validationOnly
        />
      </div>
    );

  return (
    <div className="space-y-4 relative">
      {/* Forms Directory & Switcher Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
        <nav aria-label="Form directory" className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFormsDirectoryOpen(true)}
            className="h-8 gap-2 px-3 text-xs font-semibold"
            title="Browse all forms in directory"
          >
            <FolderKanban className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>All Forms</span>
            <span className="inline-flex items-center justify-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary border border-primary/20">
              {allFormsList.length}
            </span>
          </Button>

          <span aria-hidden="true" className="text-muted-foreground/60">
            /
          </span>

          <div className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-1 text-xs">
            <span className="font-semibold text-foreground max-w-[200px] sm:max-w-xs truncate">
              {definition.name}
            </span>
            <span className="font-mono text-xs text-muted-foreground bg-background px-1.5 py-0.5 rounded border border-border/50">
              {definition.key}
            </span>
          </div>
        </nav>

        <Button type="button" size="sm" onClick={openNewFormModal} className="h-8 gap-1.5 px-3 text-xs">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New Form
        </Button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight break-words">{definition.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge
              variant={
                definition.status === 'published'
                  ? 'success-soft'
                  : definition.status === 'draft'
                    ? 'warning-soft'
                    : 'neutral'
              }
              className="text-xs font-semibold capitalize"
            >
              {definition.status}
            </Badge>
            {definition.versionName && (
              <span className="inline-flex items-center gap-1 font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-md text-xs border border-primary/20">
                <Tag className="h-3 w-3" aria-hidden="true" />
                {definition.versionName}
              </span>
            )}
          </div>
        </div>

        {/* Studio Command Toolbar: primary actions stay visible, the rest live under "More". */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Version Picker & Activation */}
          {availableVersions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="form-version" className="sr-only">
                Form version
              </label>
              <Select
                id="form-version"
                value={routeVersion ?? 'working'}
                onChange={(event) => selectVersion(event.target.value)}
                className="text-xs h-9 w-full min-w-[210px] sm:w-auto bg-background border-border/70"
              >
                <option value="working">Current working version</option>

                {publishedVersionsList.length > 0 && (
                  <optgroup label="Live Published Release">
                    {publishedVersionsList.map((item) => (
                      <option key={item.version} value={item.version}>
                        {item.versionName
                          ? `${item.versionName} (v${item.version})`
                          : `v${item.version}`}{' '}
                        [Live]
                      </option>
                    ))}
                  </optgroup>
                )}

                {draftVersionsList.length > 0 && (
                  <optgroup label="Working Drafts">
                    {draftVersionsList.map((item) => (
                      <option key={item.version} value={item.version}>
                        {item.versionName
                          ? `${item.versionName} (v${item.version})`
                          : `v${item.version}`}{' '}
                        [Draft]
                      </option>
                    ))}
                  </optgroup>
                )}

                {archivedVersionsList.length > 0 && (
                  <optgroup label="Archived Releases">
                    {archivedVersionsList.map((item) => (
                      <option key={item.version} value={item.version}>
                        {item.versionName
                          ? `${item.versionName} (v${item.version})`
                          : `v${item.version}`}{' '}
                        [Archived]
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>

              {definition.status !== 'published' && (selectedVersionId || draftVersionId) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowActivateVersionModal(true)}
                  disabled={isActivatingVersion || saving}
                  className="h-9 gap-1.5 px-3 text-xs font-semibold text-success border-success/40 hover:bg-success/10 hover:text-success"
                  title={`Set version v${definition.version} as the active live template`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Set as Active
                </Button>
              )}
            </div>
          )}

          <div aria-hidden="true" className="h-5 w-px bg-border/60 hidden sm:block mx-0.5" />

          {/* Canvas Tools */}
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 text-xs font-medium"
              onClick={openPreview}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Preview
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground hover:text-foreground"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              aria-keyshortcuts="Control+Z"
              disabled={editorHistory.past.length === 0}
              onClick={undoEdit}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground hover:text-foreground"
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              aria-keyshortcuts="Control+Y"
              disabled={editorHistory.future.length === 0}
              onClick={redoEdit}
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div aria-hidden="true" className="h-5 w-px bg-border/60 hidden sm:block mx-0.5" />

          {/* Save status, Save, Publish, overflow */}
          <div className="flex flex-wrap items-center gap-1.5">
            <SaveStatusChip
              saving={saving}
              failed={autosaveFailedRevision !== null && autosaveFailedRevision === editRevision}
              dirty={editRevision > savedRevisionRef.current || !definitionId}
              lastSavedAt={lastSavedAt}
              onRetry={() => void saveDraft(false, editRevision)}
            />
            <Button
              size="sm"
              variant={
                editRevision > savedRevisionRef.current || !definitionId ? 'default' : 'outline'
              }
              className="h-9 gap-1.5 text-xs"
              onClick={() => void saveDraft()}
              disabled={
                saving ||
                !isDefinitionLoaded ||
                (Boolean(definitionId) && editRevision <= savedRevisionRef.current)
              }
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Draft
            </Button>

            <span title={publishDisabledReason ?? undefined} className="inline-flex">
              <Button
                size="sm"
                className="h-9 gap-1.5 text-xs font-semibold"
                onClick={() => void publish()}
                disabled={Boolean(publishDisabledReason)}
                aria-describedby={publishDisabledReason ? 'publish-disabled-reason' : undefined}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Publish
              </Button>
            </span>
            {publishDisabledReason && (
              <span id="publish-disabled-reason" className="sr-only">
                {publishDisabledReason}
              </span>
            )}

            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Import form definition JSON"
              onChange={importJson}
            />
            <HeaderMoreMenu
              actions={[
                {
                  label: 'Rename Form',
                  icon: Edit3,
                  onSelect: () => {
                    setEditingFormName(definition.name);
                    setShowRenameFormModal(true);
                  },
                },
                {
                  label: definition.versionName ? 'Edit Release Label' : 'Tag Release',
                  icon: Tag,
                  onSelect: () => {
                    setEditingVersionName(definition.versionName ?? '');
                    setShowEditVersionNameModal(true);
                  },
                },
                { label: 'Export JSON', icon: Download, onSelect: exportJson, separatorBefore: true },
                {
                  label: 'Import JSON',
                  icon: Upload,
                  onSelect: () => importInputRef.current?.click(),
                },
                ...(definition.status === 'draft' && Boolean(draftVersionId)
                  ? [
                      {
                        label: 'Delete Draft',
                        icon: Trash2,
                        destructive: true,
                        separatorBefore: true,
                        disabled: saving || isDeletingDraft,
                        onSelect: () => setShowDeleteConfirm(true),
                      },
                    ]
                  : []),
                ...(definition.key !== 'tsrf'
                  ? [
                      {
                        label: 'Delete Form',
                        icon: Trash2,
                        destructive: true,
                        separatorBefore: !(definition.status === 'draft' && Boolean(draftVersionId)),
                        onSelect: () => {
                          const target = availableForms.find((f) => f.key === definition.key) ?? {
                            id: definition.key,
                            key: definition.key,
                            name: definition.name,
                            versionCount: availableVersions.length || 1,
                            publishedVersion: publishedBaseline?.version ?? null,
                            publishedVersionName: definition.versionName ?? null,
                            hasDraft: Boolean(draftVersionId),
                            latestVersion: definition.version ?? 1,
                          };
                          setFormToDelete(target);
                        },
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </div>

      {/* Modal Dialogs */}
      <PublishProblemsDialog
        problems={publishProblems}
        onClose={() => setPublishProblems([])}
        onShow={showPublishProblem}
      />
      <PublishReviewDialog
        open={showPublishReview}
        onOpenChange={setShowPublishReview}
        onConfirm={() => {
          setShowPublishReview(false);
          void publish(false, [], true);
        }}
        changes={versionChanges}
        liveVersion={publishedBaseline?.version ?? null}
        isLoading={saving}
      />
      <FormBuilderModals
        showRestrictedConfirm={showRestrictedConfirm}
        setShowRestrictedConfirm={setShowRestrictedConfirm}
        restrictedStagesToConfirm={restrictedStagesToConfirm}
        onConfirmRestrictedPublish={() => void publish(true, restrictedStagesToConfirm)}
        saving={saving}
        showDeleteConfirm={showDeleteConfirm}
        setShowDeleteConfirm={setShowDeleteConfirm}
        onConfirmDeleteDraft={() => void deleteDraft()}
        isDeletingDraft={isDeletingDraft}
        definition={definition}
        fieldsCount={fields.length}
        showRetireConfirmModal={showRetireConfirmModal}
        setShowRetireConfirmModal={setShowRetireConfirmModal}
        retiredKeysToConfirm={retiredKeysToConfirm}
        onConfirmRetirePublish={() => void publish(true)}
        showRenameFormModal={showRenameFormModal}
        setShowRenameFormModal={setShowRenameFormModal}
        editingFormName={editingFormName}
        setEditingFormName={setEditingFormName}
        onConfirmRenameForm={() => void handleRenameForm()}
        isUpdatingFormName={isUpdatingFormName}
        showEditVersionNameModal={showEditVersionNameModal}
        setShowEditVersionNameModal={setShowEditVersionNameModal}
        editingVersionName={editingVersionName}
        setEditingVersionName={setEditingVersionName}
        onConfirmEditVersionName={() => void handleEditVersionName()}
        isUpdatingVersionName={isUpdatingVersionName}
        showActivateVersionModal={showActivateVersionModal}
        setShowActivateVersionModal={setShowActivateVersionModal}
        onConfirmSetActiveVersion={() => void handleSetActiveVersion()}
        isActivatingVersion={isActivatingVersion}
        formsDirectoryOpen={formsDirectoryOpen}
        setFormsDirectoryOpen={setFormsDirectoryOpen}
        formsDirectorySearch={formsDirectorySearch}
        setFormsDirectorySearch={setFormsDirectorySearch}
        formsDirectorySort={formsDirectorySort}
        setFormsDirectorySort={setFormsDirectorySort}
        formsDirectoryFilter={formsDirectoryFilter}
        setFormsDirectoryFilter={setFormsDirectoryFilter}
        formsDirectoryCounts={formsDirectoryCounts}
        filteredFormsDirectory={filteredFormsDirectory}
        allFormsListLength={allFormsList.length}
        onSwitchForm={switchForm}
        onOpenNewFormModal={openNewFormModal}
        formToDelete={formToDelete}
        setFormToDelete={setFormToDelete}
        onConfirmDeleteForm={() => void deleteForm()}
        isDeletingForm={isDeletingForm}
        activeFormKey={activeFormKey}
        newFormModalOpen={newFormModalOpen}
        setNewFormModalOpen={setNewFormModalOpen}
        newFormTitle={newFormTitle}
        newFormKey={newFormKey}
        newFormVersionName={newFormVersionName}
        newFormTemplate={newFormTemplate}
        setNewFormVersionName={setNewFormVersionName}
        setNewFormTemplate={setNewFormTemplate}
        setIsKeyManuallyEdited={setIsKeyManuallyEdited}
        handleTitleChange={handleTitleChange}
        setNewFormKey={setNewFormKey}
        handleCreateNewForm={handleCreateNewForm}
        isCreatingForm={isCreatingForm}
        fieldToDeletePrompt={fieldToDeletePrompt}
        setFieldToDeletePrompt={setFieldToDeletePrompt}
        onRemoveFieldDirectly={removeFieldDirectly}
        publishedBaseline={publishedBaseline}
        sectionToDeletePrompt={sectionToDeletePrompt}
        setSectionToDeletePrompt={setSectionToDeletePrompt}
        onPerformRemoveSection={performRemoveSection}
      />

      {definition.status === 'draft' && publishedBaseline && (
        <details className="group rounded-xl border border-border/70 bg-card/40 px-3.5 py-2 text-xs transition-colors hover:border-border">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-2 font-medium text-foreground select-none">
            <div className="flex items-center gap-2">
              <GitCompare className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
              <span>
                Draft v{definition.version ?? 'draft'} compared with Live v
                {publishedBaseline.version}
              </span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                versionChanges.length === 0
                  ? 'bg-muted text-muted-foreground'
                  : 'bg-primary/10 text-primary border border-primary/20'
              }`}
            >
              {versionChanges.length === 0
                ? 'No changes'
                : `${versionChanges.length} change${versionChanges.length === 1 ? '' : 's'}`}
            </span>
          </summary>
          {versionChanges.length === 0 ? (
            <p className="mt-2 pt-2 border-t border-border/50 text-xs text-muted-foreground">
              This draft schema and workflow currently match published live v
              {publishedBaseline.version}.
            </p>
          ) : (
            <div className="mt-2 pt-2 border-t border-border/50">
              <VersionChangeList changes={versionChanges} />
            </div>
          )}
        </details>
      )}

      {/* Primary Builder Navigation */}
      <TabList
        label="Form builder sections"
        idBase="form-builder"
        value={activeTab}
        onValueChange={handleTabChange}
        items={[
          { value: 'canvas', label: 'Form Canvas', icon: Sliders, count: fields.length },
          { value: 'design', label: 'Form Design', icon: LayoutTemplate },
          {
            value: 'workflow',
            label: 'Workflow & Stages',
            icon: GitBranch,
            count: workflow.stages.length,
          },
          { value: 'permissions', label: 'Stage Field Access', icon: ShieldCheck },
        ]}
      />

      {activeTab === 'canvas' && (
        <div {...tabPanelProps('form-builder', 'canvas')} className="space-y-3 focus-visible:outline-none">
          {/* Phone / tablet studio switcher (below 1024px one pane shows at a time) */}
          <TabList
            label="Studio panes"
            idBase="form-builder-mobile"
            variant="pill"
            className="lg:hidden w-full"
            value={mobileStudioView}
            onValueChange={setMobileStudioView}
            items={[
              { value: 'canvas', label: 'Canvas', icon: Sliders, count: fields.length },
              { value: 'palette', label: 'Components', icon: Layers, count: PALETTE.length },
              {
                value: 'properties',
                label: selectedField ? (
                  <span className="inline-flex items-center gap-1.5">
                    Properties
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />
                  </span>
                ) : (
                  'Properties'
                ),
                icon: SlidersHorizontal,
              },
            ]}
          />

          <datalist id="section-step-names">
            {listStepNames(definition.sections).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {/*
            Below 1536px the canvas needs the width: palette and inspector share one side column
            (toggled), and only from 2xl do all three columns sit side by side.
          */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr] 2xl:grid-cols-[260px_minmax(0,1fr)_340px] 2xl:grid-rows-[auto] items-start gap-5">
            {/* Left Column: Component Library & Structure Outline */}
            <FieldPaletteSidebar
              id="form-builder-mobile-panel-palette"
              className={cn(
                'lg:col-start-2 lg:row-start-2 2xl:col-start-1 2xl:row-start-1',
                desktopSidePanel === 'palette' ? 'lg:flex' : 'lg:hidden',
                '2xl:flex',
              )}
              mobileStudioView={mobileStudioView}
              sidebarTab={sidebarTab}
              setSidebarTab={setSidebarTab}
              paletteSearch={paletteSearch}
              setPaletteSearch={setPaletteSearch}
              definition={definition}
              selectedId={selectedId}
              addField={addField}
              selectFieldAndScroll={selectFieldAndScroll}
            />

            {/* lg–2xl: switch the shared side column between library and inspector */}
            <TabList
              label="Side panel"
              idBase="form-builder-side"
              variant="pill"
              className="hidden lg:flex 2xl:hidden lg:col-start-2 lg:row-start-1 w-full"
              value={desktopSidePanel}
              onValueChange={setDesktopSidePanel}
              items={[
                { value: 'palette', label: 'Components', icon: Layers },
                { value: 'properties', label: 'Properties', icon: SlidersHorizontal },
              ]}
            />

            {/* Center Column: Canvas */}
            <div
              id="form-builder-mobile-panel-canvas"
              className={cn(
                'space-y-4 min-w-0 pb-16 lg:col-start-1 lg:row-start-1 lg:row-span-2 2xl:col-start-2 2xl:row-span-1',
                mobileStudioView === 'canvas' ? 'block' : 'hidden lg:block',
              )}
            >
              <div className="flex items-center justify-between pb-1">
                <div>
                  <h2 className="text-base font-semibold">Form Canvas</h2>
                  <p className="text-xs text-muted-foreground">
                    {definition.sections.length}{' '}
                    {definition.sections.length === 1 ? 'section' : 'sections'} · {fields.length}{' '}
                    {fields.length === 1 ? 'field' : 'fields'}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={addSection}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Section
                </Button>
              </div>

              {definition.sections.map((section, sectionIndex) => (
                <div
                  key={section.id}
                  id={section.id}
                  className={cn(
                    'space-y-3 rounded-xl border p-4 shadow-sm transition-[border-color,box-shadow,background-color] hover:shadow',
                    dragOverSectionId === section.id
                      ? 'border-primary bg-primary/[0.04] ring-2 ring-primary/40'
                      : section.styleVariant === 'shaded'
                        ? 'border-info/35 bg-info/[0.06]'
                        : section.styleVariant === 'accent'
                          ? 'border-primary/40 bg-primary/[0.04]'
                          : 'border-border bg-card',
                  )}
                  onDragOver={(e) => {
                    handleDragOverScroll(e);
                    if (dragOverSectionId !== section.id) setDragOverSectionId(section.id);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverSectionId((curr) => (curr === section.id ? null : curr));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverSectionId(null);
                    const type = e.dataTransfer.getData('field-type') as FieldType;
                    const droppedFieldId = draggedId || e.dataTransfer.getData('field-id');
                    if (type) {
                      addField(type, section.id);
                    } else if (droppedFieldId) {
                      moveField(null, section.id, droppedFieldId);
                    }
                  }}
                >
                  {/* Section Header */}
                  <div className="flex items-start justify-between gap-3 group border-b border-border/50 pb-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="flex h-6 px-2 items-center justify-center rounded bg-primary/10 text-primary text-xs font-semibold shrink-0">
                        § {sectionIndex + 1}
                      </span>
                      <div className="flex-1 min-w-0 space-y-1">
                        <Input
                          aria-label={`Section ${sectionIndex + 1} title`}
                          value={section.title}
                          onChange={(e) => updateSection(section.id, { title: e.target.value })}
                          className="font-semibold bg-transparent border-transparent hover:border-input focus-visible:border-input text-base h-8 px-2 -ml-2"
                        />
                        <Input
                          aria-label={`Section ${sectionIndex + 1} description`}
                          value={section.description ?? ''}
                          onChange={(e) =>
                            updateSection(section.id, { description: e.target.value })
                          }
                          placeholder="Add a description for this section..."
                          className="text-xs text-muted-foreground bg-transparent border-transparent hover:border-input focus-visible:border-input h-8 px-2 -ml-2"
                        />
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={sectionIndex === 0}
                        onClick={() => moveSectionByOffset(section.id, -1)}
                        aria-label="Move section up"
                        title="Move section up"
                      >
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={sectionIndex === definition.sections.length - 1}
                        onClick={() => moveSectionByOffset(section.id, 1)}
                        aria-label="Move section down"
                        title="Move section down"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => removeSection(section.id)}
                        aria-label={`Remove section ${section.title || sectionIndex + 1}`}
                        title="Remove section"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <details className="rounded-lg border border-border p-3">
                    <summary className="cursor-pointer rounded text-xs font-semibold flex flex-wrap items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span>
                        Section visibility rules
                        {(section.visibility?.conditions.length ?? section.rules?.length)
                          ? ` (${section.visibility?.conditions.length ?? section.rules?.length})`
                          : ''}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground">
                        {section.columnSpan === 'half' && (
                          <span className="rounded bg-muted px-1.5 py-0.5">Half-width</span>
                        )}
                        {section.styleVariant === 'shaded' && (
                          <span className="rounded bg-info/10 text-info px-1.5 py-0.5">
                            Shaded
                          </span>
                        )}
                        {section.badgeText && (
                          <span className="rounded bg-primary/10 text-primary px-1.5 py-0.5">
                            {section.badgeText}
                          </span>
                        )}
                        {section.step?.trim() && (
                          <span className="rounded bg-success/10 text-success px-1.5 py-0.5">
                            Step: {section.step.trim()}
                          </span>
                        )}
                      </span>
                    </summary>
                    <div className="mt-3 space-y-3">
                      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                        <div>
                          <label
                            htmlFor={`sec-span-${section.id}`}
                            className="mb-1 block text-xs font-semibold"
                          >
                            Panel Width
                          </label>
                          <Select
                            id={`sec-span-${section.id}`}
                            value={section.columnSpan ?? 'full'}
                            onChange={(e) =>
                              updateSection(section.id, {
                                columnSpan: e.target.value as 'full' | 'half',
                              })
                            }
                            className="h-8 text-xs"
                          >
                            <option value="full">Full Width</option>
                            <option value="half">Half Width (Side-by-Side)</option>
                          </Select>
                        </div>
                        <div>
                          <label
                            htmlFor={`sec-style-${section.id}`}
                            className="mb-1 block text-xs font-semibold"
                          >
                            Panel Style
                          </label>
                          <Select
                            id={`sec-style-${section.id}`}
                            value={section.styleVariant ?? 'default'}
                            onChange={(e) =>
                              updateSection(section.id, {
                                styleVariant: e.target.value as 'default' | 'shaded' | 'accent',
                              })
                            }
                            className="h-8 text-xs"
                          >
                            <option value="default">Standard Card</option>
                            <option value="shaded">Shaded Panel (Office / Fleet)</option>
                            <option value="accent">Accent Highlight</option>
                          </Select>
                        </div>
                        <div>
                          <label
                            htmlFor={`sec-badge-${section.id}`}
                            className="mb-1 block text-xs font-semibold"
                          >
                            Section Badge
                          </label>
                          <Input
                            id={`sec-badge-${section.id}`}
                            value={section.badgeText ?? ''}
                            onChange={(e) =>
                              updateSection(section.id, { badgeText: e.target.value })
                            }
                            placeholder="e.g. To be filled up by FLEET"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`sec-step-${section.id}`}
                            className="mb-1 block text-xs font-semibold"
                          >
                            Step / Tab Group
                          </label>
                          <Input
                            id={`sec-step-${section.id}`}
                            list="section-step-names"
                            maxLength={MAX_STEP_NAME_LENGTH}
                            value={section.step ?? ''}
                            onChange={(e) =>
                              updateSection(section.id, {
                                step: e.target.value === '' ? undefined : e.target.value,
                              })
                            }
                            placeholder={section.title}
                            title="Sections with the same step name appear together in the Wizard, Tabs and Accordion layouts."
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                      <VisibilityEditor
                        id={`section-${section.id}`}
                        node={section}
                        sources={conditionSources
                          .filter(
                            (field) =>
                              !section.fields.some((ownField) => ownField.key === field.key),
                          )
                          .filter(
                            (field) => !['notice', 'heading', 'repeater'].includes(field.type),
                          )}
                        onChange={(updates) => updateSection(section.id, updates)}
                        section
                      />
                    </div>
                  </details>

                  {/* Fields List */}
                  <div className="space-y-2 min-h-10">
                    {section.fields.map((field, fieldIndex) => {
                      const isSelected = selectedId === field.id;
                      const meta = PALETTE_META[field.type] || { icon: Type, label: field.type };
                      const Icon = meta.icon;
                      return (
                        <div
                          key={field.id}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.setData('field-id', field.id);
                            e.dataTransfer.setData('text/plain', field.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggedId(field.id);
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverSectionId(null);
                          }}
                          onDragOver={(event) => {
                            handleDragOverScroll(event);
                            event.stopPropagation();
                            if (dragOverSectionId !== section.id) {
                              setDragOverSectionId(section.id);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDragOverSectionId(null);
                            const type = e.dataTransfer.getData('field-type') as FieldType;
                            const droppedFieldId = draggedId || e.dataTransfer.getData('field-id');
                            if (type) {
                              addField(type, section.id);
                            } else if (droppedFieldId) {
                              moveField(field.id, undefined, droppedFieldId);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectFieldAndScroll(field.id);
                          }}
                          className={`group flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 transition-colors ${
                            isSelected
                              ? 'border-primary bg-primary/[0.04] ring-2 ring-primary/40 shadow-sm'
                              : 'border-border/80 bg-card hover:border-primary/40 hover:bg-muted/20'
                          }`}
                        >
                          <GripVertical
                            className="h-4 w-4 text-muted-foreground/60 shrink-0 cursor-grab"
                            aria-hidden="true"
                          />
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-muted/60 text-muted-foreground">
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          </div>
                          {/* The card body is a real button so keyboard users can select the field. */}
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectFieldAndScroll(field.id);
                            }}
                            className="flex-1 min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                          >
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-sm font-medium truncate">{field.label}</span>
                              {requirementMode(field) !== 'no' && (
                                <span className="text-xs font-medium text-muted-foreground bg-muted border border-border px-1.5 rounded">
                                  {requirementMode(field) === 'when'
                                    ? 'Required when…'
                                    : 'Required'}
                                </span>
                              )}
                              {field.rules && field.rules.length > 0 && (
                                <span className="text-xs font-medium text-warning bg-warning/10 px-1.5 rounded">
                                  {field.rules.length} {field.rules.length === 1 ? 'rule' : 'rules'}
                                </span>
                              )}
                              {field.visibility && (
                                <span className="text-xs font-medium text-warning bg-warning/10 px-1.5 rounded">
                                  Conditional visibility
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              <span className="font-mono text-[11px] bg-muted/50 px-1 rounded">
                                {field.key}
                              </span>
                              {publishedFieldKeys.has(field.key) && (
                                <span
                                  className="inline-flex items-center gap-1 rounded bg-warning/10 px-1.5 text-xs font-medium text-warning border border-warning/20"
                                  title="Published field. Removing this will schedule it for retirement upon publishing."
                                >
                                  <Lock className="h-3 w-3" aria-hidden="true" /> Published
                                </span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{field.type.replaceAll('_', ' ')}</span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{field.width ?? 'half'} width</span>
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              aria-label={`Move ${field.label} up`}
                              title={`Move ${field.label} up`}
                              disabled={fieldIndex === 0}
                              onClick={(event) => {
                                event.stopPropagation();
                                moveFieldByOffset(field.id, -1);
                              }}
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              aria-label={`Move ${field.label} down`}
                              title={`Move ${field.label} down`}
                              disabled={fieldIndex === section.fields.length - 1}
                              onClick={(event) => {
                                event.stopPropagation();
                                moveFieldByOffset(field.id, 1);
                              }}
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              aria-label={`Duplicate ${field.label}`}
                              title="Duplicate field"
                              onClick={(event) => {
                                event.stopPropagation();
                                duplicateField(field.id);
                              }}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                              title={
                                publishedFieldKeys.has(field.key)
                                  ? 'Retire published field'
                                  : 'Remove field'
                              }
                              aria-label={
                                publishedFieldKeys.has(field.key)
                                  ? `Retire published field ${field.label}`
                                  : `Remove ${field.label}`
                              }
                              onClick={(event) => {
                                event.stopPropagation();
                                if (publishedFieldKeys.has(field.key)) {
                                  setFieldToDeletePrompt({ field, sectionId: section.id });
                                } else {
                                  removeFieldDirectly(field.id);
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}

                    {section.fields.length === 0 && (
                      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-8 text-xs text-muted-foreground bg-muted/5 gap-1">
                        <Copy className="h-4 w-4 opacity-40" />
                        <span>Drag components here from the library, or click Add Field below</span>
                      </div>
                    )}

                    {/* Inline Add Field Button */}
                    <div className="pt-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full border-dashed hover:border-primary hover:text-primary transition-colors text-xs h-9"
                        onClick={() => addField('text', section.id)}
                      >
                        <Plus className="h-3.5 w-3.5 mr-1.5" />
                        Add Field to {section.title}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Right Column: Properties Inspector (Sticky!) */}
            <div
              ref={propertiesPanelRef}
              id="form-builder-mobile-panel-properties"
              aria-label="Field properties"
              role="region"
              className={cn(
                'sticky top-0 self-start max-h-[calc(100vh-8.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm',
                'lg:col-start-2 lg:row-start-2 2xl:col-start-3 2xl:row-start-1',
                mobileStudioView === 'properties' ? 'flex' : 'hidden',
                desktopSidePanel === 'properties' ? 'lg:flex' : 'lg:hidden',
                '2xl:flex',
              )}
            >
              {selectedField ? (
                <>
                  {/* Sticky Header with Field Name, Key, Actions */}
                  <div className="p-3 border-b border-border bg-muted/20 flex items-center justify-between gap-2 shrink-0">
                    <div className="min-w-0 flex items-center gap-2">
                      {(() => {
                        const meta = PALETTE_META[selectedField.type] || {
                          icon: Type,
                          label: selectedField.type,
                        };
                        const Icon = meta.icon;
                        return (
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                        );
                      })()}
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold truncate leading-tight">
                          {selectedField.label}
                        </h2>
                        <p className="text-xs text-muted-foreground truncate mt-0.5 font-mono">
                          {selectedField.key}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="lg:hidden h-7 text-xs px-2 text-muted-foreground hover:text-foreground"
                        onClick={() => setMobileStudioView('canvas')}
                      >
                        <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                        Canvas
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label="Duplicate field"
                        title="Duplicate field"
                        onClick={() => duplicateField(selectedField.id)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                        title={
                          publishedFieldKeys.has(selectedField.key)
                            ? 'Retire published field'
                            : 'Delete field'
                        }
                        aria-label={
                          publishedFieldKeys.has(selectedField.key)
                            ? `Retire published field ${selectedField.label}`
                            : `Delete ${selectedField.label}`
                        }
                        onClick={() => {
                          if (publishedFieldKeys.has(selectedField.key)) {
                            setFieldToDeletePrompt({
                              field: selectedField,
                              sectionId: selectedField.section,
                            });
                          } else {
                            removeFieldDirectly(selectedField.id);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground"
                        aria-label="Close properties"
                        title="Close properties"
                        onClick={() => setSelectedId('')}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {/* Sub-tabs: Settings | Logic & Data | Governance */}
                  <TabList
                    label="Field property groups"
                    idBase="field-inspector"
                    size="sm"
                    className="shrink-0 px-2"
                    value={inspectorTab}
                    onValueChange={setInspectorTab}
                    items={[
                      { value: 'settings', label: 'General' },
                      {
                        value: 'logic',
                        label: 'Data & Logic',
                        count: selectedRuleCount > 0 ? selectedRuleCount : undefined,
                      },
                      { value: 'governance', label: 'Governance' },
                    ]}
                  />

                  {/* Scrollable Form Body */}
                  <div
                    {...tabPanelProps('field-inspector', inspectorTab)}
                    className="flex-1 overflow-y-auto p-4 space-y-4 focus-visible:outline-none"
                  >
                    {inspectorTab === 'settings' && (
                      <div className="space-y-3.5">
                        <div>
                          <label htmlFor="field-label" className="mb-1 block text-xs font-semibold">
                            Label
                          </label>
                          <Input
                            id="field-label"
                            value={selectedField.label}
                            onChange={(event) => handleFieldLabelChange(event.target.value)}
                          />
                        </div>
                        <div>
                          <label htmlFor="field-type" className="mb-1 block text-xs font-semibold">
                            Field Type
                          </label>
                          <Select
                            id="field-type"
                            value={selectedField.type}
                            onChange={(event) => {
                              const type = event.target.value as FieldType;
                              updateField({
                                type,
                                dataSource:
                                  type === 'entity_lookup'
                                    ? {
                                        kind: 'entity',
                                        entity: 'vehicles',
                                        valueField: 'id',
                                        labelField: 'plateNumber',
                                      }
                                    : undefined,
                                options:
                                  type === 'select' || type === 'radio'
                                    ? selectedField.options?.length
                                      ? selectedField.options
                                      : [{ value: 'option_1', label: 'Option 1' }]
                                    : undefined,
                                choiceLayout:
                                  type === 'radio'
                                    ? (selectedField.choiceLayout ?? 'horizontal')
                                    : undefined,
                                calculation:
                                  type === 'number' ? selectedField.calculation : undefined,
                                autoFillFrom:
                                  type === 'text' || type === 'number'
                                    ? selectedField.autoFillFrom
                                    : undefined,
                                rowFields:
                                  type === 'repeater' ? (selectedField.rowFields ?? []) : undefined,
                                minRows:
                                  type === 'repeater' ? (selectedField.minRows ?? 0) : undefined,
                              });
                            }}
                          >
                            {PALETTE.map((item) => (
                              <option key={item.type} value={item.type}>
                                {item.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                        {['text', 'textarea', 'number', 'date', 'time'].includes(
                          selectedField.type,
                        ) && (
                          <div>
                            <label
                              htmlFor="field-placeholder"
                              className="mb-1 block text-xs font-semibold"
                            >
                              Placeholder Text
                            </label>
                            <Input
                              id="field-placeholder"
                              value={selectedField.placeholder ?? ''}
                              placeholder="Enter hint..."
                              onChange={(event) => updateField({ placeholder: event.target.value })}
                            />
                          </div>
                        )}
                        {(selectedField.type === 'heading' || selectedField.type === 'notice') && (
                          <div>
                            <label
                              htmlFor="field-content"
                              className="mb-1 block text-xs font-semibold"
                            >
                              {selectedField.type === 'heading'
                                ? 'Subtitle / Helper Text (Optional)'
                                : 'Notice Content'}
                            </label>
                            <Input
                              id="field-content"
                              value={selectedField.content ?? ''}
                              placeholder={
                                selectedField.type === 'heading'
                                  ? 'Optional description shown below the heading...'
                                  : 'Enter notice message...'
                              }
                              onChange={(event) => updateField({ content: event.target.value })}
                            />
                          </div>
                        )}
                        {selectedField.type !== 'notice' &&
                          selectedField.type !== 'heading' &&
                          selectedField.type !== 'repeater' && (
                            <div>
                              <label
                                htmlFor="field-width"
                                className="mb-1 block text-xs font-semibold"
                              >
                                Field Width
                              </label>
                              <Select
                                id="field-width"
                                value={selectedField.width ?? 'half'}
                                onChange={(event) =>
                                  updateField({ width: event.target.value as FormField['width'] })
                                }
                              >
                                <option value="half">Half Width (2 columns)</option>
                                <option value="full">Full Width (1 column)</option>
                              </Select>
                            </div>
                          )}
                        {selectedField.type !== 'notice' && selectedField.type !== 'heading' && (
                          <div className="pt-1">
                            <RequirementSelect
                              id={`${selectedField.id}-general-requirement`}
                              node={selectedField}
                              sources={conditionSources.filter(
                                (field) =>
                                  field.id !== selectedId &&
                                  !['notice', 'heading', 'repeater'].includes(field.type),
                              )}
                              onChange={updateField}
                              hint={
                                requirementMode(selectedField) === 'when'
                                  ? 'Edit the conditions in the Data & Logic tab.'
                                  : 'Mandatory before stage submission, while visible and editable.'
                              }
                            />
                          </div>
                        )}

                        <div className="pt-2 border-t border-border/70">
                          <button
                            type="button"
                            onClick={() => setShowAdvancedFieldKey((open) => !open)}
                            className="flex min-h-8 w-full items-center justify-between rounded py-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-expanded={showAdvancedFieldKey}
                          >
                            <span>Advanced</span>
                            <ChevronDown
                              aria-hidden="true"
                              className={cn(
                                'h-3.5 w-3.5 transition-transform duration-150',
                                showAdvancedFieldKey && 'rotate-180',
                              )}
                            />
                          </button>
                          {showAdvancedFieldKey && (
                            <div className="mt-2 space-y-1.5 rounded-lg border border-border/70 bg-muted/20 p-3">
                              <div className="flex items-center justify-between">
                                <label htmlFor="field-key" className="block text-xs font-semibold">
                                  Field Key
                                </label>
                                {(publishedFieldKeys.has(selectedField.key) ||
                                  publishedFieldIds.has(selectedField.id)) && (
                                  <span className="text-xs text-warning flex items-center gap-1">
                                    <Lock className="h-3 w-3" aria-hidden="true" /> Published (Locked)
                                  </span>
                                )}
                              </div>
                              <Input
                                id="field-key"
                                aria-describedby="field-key-hint"
                                value={selectedField.key}
                                disabled={
                                  publishedFieldKeys.has(selectedField.key) ||
                                  publishedFieldIds.has(selectedField.id)
                                }
                                onChange={(event) => {
                                  manuallyEditedKeyIdsRef.current.add(selectedField.id);
                                  autoKeyFieldIdsRef.current.delete(selectedField.id);
                                  updateField({ key: event.target.value });
                                }}
                                className="font-mono text-xs bg-background"
                              />
                              <p id="field-key-hint" className="text-xs text-muted-foreground">
                                {publishedFieldKeys.has(selectedField.key) ||
                                publishedFieldIds.has(selectedField.id)
                                  ? 'Immutable to preserve historical submissions and schema integrity.'
                                  : 'Auto-generated from the label. Used internally for submissions, rules, and reporting.'}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {inspectorTab === 'logic' && (
                      <div className="space-y-4">
                        {(selectedField.type === 'select' || selectedField.type === 'radio') && (
                          <div className="space-y-3">
                            {selectedField.type === 'radio' && (
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label
                                    htmlFor="field-choice-layout"
                                    className="mb-1 block text-xs font-semibold"
                                  >
                                    Choice Layout
                                  </label>
                                  <Select
                                    id="field-choice-layout"
                                    value={selectedField.choiceLayout ?? 'horizontal'}
                                    onChange={(e) =>
                                      updateField({
                                        choiceLayout: e.target.value as 'horizontal' | 'vertical',
                                      })
                                    }
                                    className="h-8 text-xs"
                                  >
                                    <option value="horizontal">Horizontal</option>
                                    <option value="vertical">Vertical</option>
                                  </Select>
                                </div>
                                <div>
                                  <label
                                    htmlFor="field-choice-source"
                                    className="mb-1 block text-xs font-semibold"
                                  >
                                    Choices Source
                                  </label>
                                  <Select
                                    id="field-choice-source"
                                    value={
                                      selectedField.dataSource?.kind === 'lov'
                                        ? selectedField.dataSource.listCode
                                        : '__custom__'
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val === '__custom__') {
                                        updateField({
                                          dataSource: undefined,
                                          options: selectedField.options?.length
                                            ? selectedField.options
                                            : [{ value: 'option_1', label: 'Option 1' }],
                                        });
                                      } else {
                                        updateField({
                                          dataSource: { kind: 'lov', listCode: val },
                                        });
                                      }
                                    }}
                                    className="h-8 text-xs"
                                  >
                                    <option value="__custom__">Custom Options</option>
                                    {lists.map((list) => (
                                      <option key={list.code} value={list.code}>
                                        LOV: {list.name}
                                      </option>
                                    ))}
                                  </Select>
                                </div>
                              </div>
                            )}

                            {(selectedField.type === 'select' ||
                              selectedField.dataSource?.kind !== 'lov') && (
                              <FieldOptionsEditor
                                key={selectedField.id}
                                options={selectedField.options ?? []}
                                onChange={(options) => updateField({ options })}
                              />
                            )}
                          </div>
                        )}

                        {selectedField.type === 'repeater' && (
                          <div className="space-y-3">
                            <div>
                              <label
                                htmlFor="repeater-display"
                                className="mb-1 block text-xs font-semibold"
                              >
                                Display Line Items As
                              </label>
                              <Select
                                id="repeater-display"
                                value={resolveRepeaterDisplay(selectedField)}
                                onChange={(event) =>
                                  updateField({
                                    repeaterDisplay: event.target.value as 'table' | 'cards',
                                  })
                                }
                              >
                                <option value="table">Table (spreadsheet rows)</option>
                                <option value="cards">Cards (one card per row)</option>
                              </Select>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label
                                  htmlFor="repeater-min-rows"
                                  className="mb-1 block text-xs font-semibold"
                                >
                                  Min Rows
                                </label>
                                <Input
                                  id="repeater-min-rows"
                                  type="number"
                                  min={0}
                                  value={selectedField.minRows ?? 0}
                                  onChange={(event) =>
                                    updateField({
                                      minRows:
                                        event.target.value === '' ? 0 : Number(event.target.value),
                                    })
                                  }
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor="repeater-max-rows"
                                  className="mb-1 block text-xs font-semibold"
                                >
                                  Max Rows
                                </label>
                                <Input
                                  id="repeater-max-rows"
                                  type="number"
                                  min={selectedField.minRows ?? 0}
                                  value={selectedField.maxRows ?? ''}
                                  onChange={(event) =>
                                    updateField({
                                      maxRows:
                                        event.target.value === ''
                                          ? undefined
                                          : Number(event.target.value),
                                    })
                                  }
                                />
                              </div>
                            </div>
                            <div className="space-y-2">
                              <p className="block text-xs font-semibold">Repeater Row Columns</p>
                              {selectedField.rowFields?.map((rowField, index) => {
                                const rowFieldPath = `${selectedField.key}.${rowField.key}`;
                                const isRowPublished =
                                  publishedFieldKeys.has(rowFieldPath) ||
                                  publishedFieldIds.has(rowField.id);
                                return (
                                  <div
                                    key={rowField.id}
                                    className="rounded-lg border border-border/70 bg-muted/20 p-2.5 space-y-2"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <Input
                                        aria-label={`Repeater field ${index + 1} label`}
                                        placeholder="Column label"
                                        value={rowField.label}
                                        className="text-xs h-8 bg-background"
                                        onChange={(event) => {
                                          const nextLabel = event.target.value;
                                          const canAutoSlug =
                                            !isRowPublished &&
                                            autoKeyFieldIdsRef.current.has(rowField.id) &&
                                            nextLabel.trim().length > 0;
                                          updateRepeaterRowField(index, (item) => ({
                                            ...item,
                                            label: nextLabel,
                                            ...(canAutoSlug
                                              ? {
                                                  key: makeUniqueRowFieldKey(
                                                    toFieldKeySlug(nextLabel.trim(), item.type),
                                                    item.id,
                                                    selectedField.rowFields ?? [],
                                                    selectedField.key,
                                                    publishedFieldKeys,
                                                  ),
                                                }
                                              : {}),
                                          }));
                                        }}
                                      />
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 shrink-0 text-destructive hover:bg-destructive/10"
                                        aria-label={`Remove ${rowField.label}`}
                                        title={`Remove ${rowField.label}`}
                                        onClick={() =>
                                          updateField({
                                            rowFields: selectedField.rowFields?.filter(
                                              (_, itemIndex) => itemIndex !== index,
                                            ),
                                          })
                                        }
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <Select
                                        aria-label={`Repeater field ${index + 1} type`}
                                        value={rowField.type}
                                        className="h-8 flex-1 text-xs bg-background"
                                        onChange={(event) => {
                                          const nextType = event.target.value as FieldType;
                                          updateRepeaterRowField(index, (item) => ({
                                            ...item,
                                            type: nextType,
                                            dataSource:
                                              nextType === 'lookup'
                                                ? item.dataSource?.kind === 'lov'
                                                  ? item.dataSource
                                                  : undefined
                                                : nextType === 'entity_lookup'
                                                  ? item.dataSource?.kind === 'entity'
                                                    ? item.dataSource
                                                    : {
                                                        kind: 'entity',
                                                        entity: 'vehicles',
                                                        valueField: 'id',
                                                        labelField: 'plateNumber',
                                                      }
                                                  : undefined,
                                            options:
                                              nextType === 'select'
                                                ? item.options?.length
                                                  ? item.options
                                                  : [{ value: 'option_1', label: 'Option 1' }]
                                                : undefined,
                                          }));
                                        }}
                                      >
                                        {REPEATER_ROW_FIELD_TYPES.map((option) => (
                                          <option key={option.type} value={option.type}>
                                            {option.label}
                                          </option>
                                        ))}
                                        {!REPEATER_ROW_FIELD_TYPES.some(
                                          (option) => option.type === rowField.type,
                                        ) && (
                                          <option value={rowField.type}>
                                            {PALETTE_META[rowField.type]?.label ?? rowField.type}
                                          </option>
                                        )}
                                      </Select>
                                      <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground shrink-0 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          aria-label={`Repeater field ${index + 1} required`}
                                          checked={Boolean(rowField.required)}
                                          onChange={(event) =>
                                            updateRepeaterRowField(index, (item) => ({
                                              ...item,
                                              required: event.target.checked,
                                            }))
                                          }
                                          className="rounded border-input"
                                        />
                                        Required
                                      </label>
                                    </div>
                                    {rowField.type === 'lookup' && (
                                      <div className="space-y-1">
                                        <label
                                          htmlFor={`repeater-row-lov-${rowField.id}`}
                                          className="block text-[11px] font-medium text-muted-foreground"
                                        >
                                          Reference Data List (LOV)
                                        </label>
                                        <Select
                                          id={`repeater-row-lov-${rowField.id}`}
                                          aria-label={`Repeater field ${index + 1} LOV list`}
                                          value={
                                            rowField.dataSource?.kind === 'lov'
                                              ? rowField.dataSource.listCode
                                              : ''
                                          }
                                          className="h-8 text-xs bg-background"
                                          onChange={(event) => {
                                            const listCode = event.target.value;
                                            const chosenList = lists.find(
                                              (list) => list.code === listCode,
                                            );
                                            const isDefaultLabel =
                                              !rowField.label.trim() ||
                                              rowField.label === 'New row field' ||
                                              rowField.label === 'New LOV field';
                                            updateRepeaterRowField(index, (item) => ({
                                              ...item,
                                              ...(chosenList && isDefaultLabel
                                                ? {
                                                    label: chosenList.name,
                                                    ...(!isRowPublished &&
                                                    autoKeyFieldIdsRef.current.has(item.id)
                                                      ? {
                                                          key: makeUniqueRowFieldKey(
                                                            toFieldKeySlug(
                                                              chosenList.name,
                                                              'lookup',
                                                            ),
                                                            item.id,
                                                            selectedField.rowFields ?? [],
                                                            selectedField.key,
                                                            publishedFieldKeys,
                                                          ),
                                                        }
                                                      : {}),
                                                  }
                                                : {}),
                                              dataSource: listCode
                                                ? { kind: 'lov', listCode }
                                                : undefined,
                                            }));
                                          }}
                                        >
                                          <option value="">Choose a Reference Data List...</option>
                                          {lists.map((list) => (
                                            <option key={list.code} value={list.code}>
                                              {list.name}
                                            </option>
                                          ))}
                                        </Select>
                                        {rowField.dataSource?.kind !== 'lov' && (
                                          <p className="text-xs text-warning">
                                            Choose an LOV list to populate options for this column.
                                          </p>
                                        )}
                                      </div>
                                    )}
                                    {rowField.type === 'select' && (
                                      <FieldOptionsEditor
                                        key={rowField.id}
                                        options={rowField.options ?? []}
                                        onChange={(options) =>
                                          updateRepeaterRowField(index, (item) => ({
                                            ...item,
                                            options,
                                          }))
                                        }
                                      />
                                    )}
                                    {rowField.type === 'entity_lookup' && (
                                      <div className="space-y-1">
                                        <label
                                          htmlFor={`repeater-row-entity-${rowField.id}`}
                                          className="block text-[11px] font-medium text-muted-foreground"
                                        >
                                          Entity Source
                                        </label>
                                        <Select
                                          id={`repeater-row-entity-${rowField.id}`}
                                          aria-label={`Repeater field ${index + 1} entity source`}
                                          value={
                                            rowField.dataSource?.kind === 'entity'
                                              ? rowField.dataSource.entity
                                              : 'vehicles'
                                          }
                                          className="h-8 text-xs bg-background"
                                          onChange={(event) => {
                                            const nextEntity = event.target.value;
                                            let dataSource: FormField['dataSource'];
                                            if (nextEntity === 'drivers') {
                                              dataSource = {
                                                kind: 'entity',
                                                entity: 'drivers',
                                                valueField: 'id',
                                                labelField: 'name',
                                              };
                                            } else if (nextEntity === 'pins') {
                                              dataSource = {
                                                kind: 'entity',
                                                entity: 'pins',
                                                valueField: 'id',
                                                labelField: 'pinNumber',
                                              };
                                            } else if (nextEntity === 'pin_budget_items') {
                                              const firstPinField = fields.find(
                                                (candidate) =>
                                                  candidate.key !== selectedField.key &&
                                                  candidate.dataSource?.kind === 'entity' &&
                                                  candidate.dataSource.entity === 'pins',
                                              );
                                              dataSource = {
                                                kind: 'entity',
                                                entity: 'pin_budget_items',
                                                valueField: 'id',
                                                labelField: 'description',
                                                filterByForm: 'TSRF',
                                                ...(firstPinField
                                                  ? { dependsOnField: firstPinField.key }
                                                  : {}),
                                              };
                                            } else {
                                              dataSource = {
                                                kind: 'entity',
                                                entity: 'vehicles',
                                                valueField: 'id',
                                                labelField: 'plateNumber',
                                              };
                                            }
                                            updateRepeaterRowField(index, (item) => ({
                                              ...item,
                                              dataSource,
                                            }));
                                          }}
                                        >
                                          <option value="vehicles">Active fleet vehicles</option>
                                          <option value="drivers">Active drivers</option>
                                          <option value="pins">Active Project PINs</option>
                                          <option value="pin_budget_items">
                                            PIN Budget Items (BOQ)
                                          </option>
                                        </Select>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              <div className="grid grid-cols-2 gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="w-full text-xs h-7 border-dashed"
                                  onClick={() => addRepeaterRowField('text')}
                                >
                                  <Plus className="h-3 w-3 mr-1" />
                                  Add Row Field
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="w-full text-xs h-7 border-dashed"
                                  onClick={() => addRepeaterRowField('lookup')}
                                >
                                  <Plus className="h-3 w-3 mr-1" />
                                  Add LOV Field
                                </Button>
                              </div>
                            </div>
                          </div>
                        )}

                        {selectedField.type === 'lookup' && (
                          <div>
                            <label
                              htmlFor="field-lov-source"
                              className="mb-1 block text-xs font-semibold"
                            >
                              Reference Data List
                            </label>
                            <Select
                              id="field-lov-source"
                              value={
                                selectedField.dataSource?.kind === 'lov'
                                  ? selectedField.dataSource.listCode
                                  : ''
                              }
                              onChange={(event) => {
                                const val = event.target.value;
                                if (val === '__ENTITY_PINS__') {
                                  updateField({
                                    type: 'entity_lookup',
                                    dataSource: {
                                      kind: 'entity',
                                      entity: 'pins',
                                      valueField: 'id',
                                      labelField: 'pinNumber',
                                    },
                                  });
                                  return;
                                }
                                if (val === '__ENTITY_PIN_ITEMS__') {
                                  const firstPinField = fields.find(
                                    (candidate) =>
                                      candidate.key !== selectedField.key &&
                                      candidate.dataSource?.kind === 'entity' &&
                                      candidate.dataSource.entity === 'pins',
                                  );
                                  updateField({
                                    type: 'entity_lookup',
                                    dataSource: {
                                      kind: 'entity',
                                      entity: 'pin_budget_items',
                                      valueField: 'id',
                                      labelField: 'description',
                                      filterByForm: 'TSRF',
                                      ...(firstPinField
                                        ? { dependsOnField: firstPinField.key }
                                        : {}),
                                    },
                                  });
                                  return;
                                }
                                updateField({
                                  dataSource: val ? { kind: 'lov', listCode: val } : undefined,
                                });
                              }}
                            >
                              <option value="">Choose a list</option>
                              <optgroup label="Reference Data Lists (LOV)">
                                {lists.map((list) => (
                                  <option key={list.code} value={list.code}>
                                    {list.name}
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup label="Project PINs & Budgets (Relational)">
                                <option value="__ENTITY_PINS__">Project PINs (PROJECT_PINS)</option>
                                <option value="__ENTITY_PIN_ITEMS__">
                                  PIN Budget Items — BOQ (TSRF / Forms)
                                </option>
                              </optgroup>
                            </Select>
                          </div>
                        )}

                        {selectedField.type === 'entity_lookup' && (
                          <div className="space-y-3">
                            <div>
                              <label
                                htmlFor="field-entity-source"
                                className="mb-1 block text-xs font-semibold"
                              >
                                Entity Source
                              </label>
                              <Select
                                id="field-entity-source"
                                value={
                                  selectedField.dataSource?.kind === 'entity'
                                    ? selectedField.dataSource.entity
                                    : 'vehicles'
                                }
                                onChange={(event) => {
                                  const nextEntity = event.target.value;
                                  if (nextEntity === 'drivers') {
                                    updateField({
                                      dataSource: {
                                        kind: 'entity',
                                        entity: 'drivers',
                                        valueField: 'id',
                                        labelField: 'name',
                                      },
                                    });
                                  } else if (nextEntity === 'pins') {
                                    updateField({
                                      dataSource: {
                                        kind: 'entity',
                                        entity: 'pins',
                                        valueField: 'id',
                                        labelField: 'pinNumber',
                                      },
                                    });
                                  } else if (nextEntity === 'pin_budget_items') {
                                    const firstPinField = fields.find(
                                      (candidate) =>
                                        candidate.key !== selectedField.key &&
                                        candidate.dataSource?.kind === 'entity' &&
                                        candidate.dataSource.entity === 'pins',
                                    );
                                    updateField({
                                      dataSource: {
                                        kind: 'entity',
                                        entity: 'pin_budget_items',
                                        valueField: 'id',
                                        labelField: 'description',
                                        filterByForm: 'TSRF',
                                        ...(firstPinField
                                          ? { dependsOnField: firstPinField.key }
                                          : {}),
                                      },
                                    });
                                  } else {
                                    updateField({
                                      dataSource: {
                                        kind: 'entity',
                                        entity: 'vehicles',
                                        valueField: 'id',
                                        labelField: 'plateNumber',
                                      },
                                    });
                                  }
                                }}
                              >
                                <option value="vehicles">Active fleet vehicles</option>
                                <option value="drivers">Active drivers</option>
                                <option value="pins">Active Project PINs</option>
                                <option value="pin_budget_items">PIN Budget Items (BOQ)</option>
                              </Select>
                              <p className="mt-1 text-xs text-muted-foreground">
                                The submitted value will be the selected entity record ID.
                              </p>
                            </div>

                            {selectedField.dataSource?.kind === 'entity' &&
                              selectedField.dataSource.entity === 'pin_budget_items' && (
                                <>
                                  <div>
                                    <label
                                      htmlFor="field-pin-filter-form"
                                      className="mb-1 block text-xs font-semibold"
                                    >
                                      Filter by FORMS
                                    </label>
                                    <Input
                                      id="field-pin-filter-form"
                                      value={selectedField.dataSource.filterByForm ?? ''}
                                      placeholder="TSRF (leave blank for all)"
                                      onChange={(event) => {
                                        if (
                                          selectedField.dataSource?.kind === 'entity' &&
                                          selectedField.dataSource.entity === 'pin_budget_items'
                                        ) {
                                          updateField({
                                            dataSource: {
                                              ...selectedField.dataSource,
                                              filterByForm: event.target.value,
                                            },
                                          });
                                        }
                                      }}
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="field-pin-depends-on"
                                      className="mb-1 block text-xs font-semibold"
                                    >
                                      Filter by PIN Field
                                    </label>
                                    <Select
                                      id="field-pin-depends-on"
                                      value={selectedField.dataSource.dependsOnField ?? ''}
                                      onChange={(event) => {
                                        if (
                                          selectedField.dataSource?.kind === 'entity' &&
                                          selectedField.dataSource.entity === 'pin_budget_items'
                                        ) {
                                          updateField({
                                            dataSource: {
                                              ...selectedField.dataSource,
                                              dependsOnField: event.target.value || undefined,
                                            },
                                          });
                                        }
                                      }}
                                    >
                                      <option value="">
                                        None (show items from all active PINs)
                                      </option>
                                      {fields
                                        .filter(
                                          (candidate) =>
                                            candidate.key !== selectedField.key &&
                                            candidate.dataSource?.kind === 'entity' &&
                                            candidate.dataSource.entity === 'pins',
                                        )
                                        .map((pinField) => (
                                          <option key={pinField.id} value={pinField.key}>
                                            {pinField.label} ({pinField.key})
                                          </option>
                                        ))}
                                    </Select>
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="field-pin-filter-gl-cat"
                                      className="mb-1 block text-xs font-semibold"
                                    >
                                      Filter by GL Category
                                    </label>
                                    <Select
                                      id="field-pin-filter-gl-cat"
                                      value={selectedField.dataSource.filterByGlCategory ?? ''}
                                      onChange={(event) => {
                                        if (
                                          selectedField.dataSource?.kind === 'entity' &&
                                          selectedField.dataSource.entity === 'pin_budget_items'
                                        ) {
                                          updateField({
                                            dataSource: {
                                              ...selectedField.dataSource,
                                              filterByGlCategory: event.target.value || undefined,
                                            },
                                          });
                                        }
                                      }}
                                    >
                                      <option value="">All GL Categories</option>
                                      {Array.from(
                                        new Set(
                                          getActiveItems('GL_ACCOUNTS').map((item) => item.label),
                                        ),
                                      ).map((cat) => (
                                        <option key={cat} value={cat}>
                                          {cat}
                                        </option>
                                      ))}
                                    </Select>
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="field-pin-filter-keyword"
                                      className="mb-1 block text-xs font-semibold"
                                    >
                                      Filter by Item Keyword
                                    </label>
                                    <Input
                                      id="field-pin-filter-keyword"
                                      value={selectedField.dataSource.filterByKeyword ?? ''}
                                      placeholder="e.g. Vehicle (blank for all)"
                                      onChange={(event) => {
                                        if (
                                          selectedField.dataSource?.kind === 'entity' &&
                                          selectedField.dataSource.entity === 'pin_budget_items'
                                        ) {
                                          updateField({
                                            dataSource: {
                                              ...selectedField.dataSource,
                                              filterByKeyword: event.target.value || undefined,
                                            },
                                          });
                                        }
                                      }}
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="field-pin-cost-field"
                                      className="mb-1 block text-xs font-semibold"
                                    >
                                      Budget Charge / Cost Field
                                    </label>
                                    <Select
                                      id="field-pin-cost-field"
                                      value={selectedField.dataSource.costField ?? ''}
                                      onChange={(event) => {
                                        if (
                                          selectedField.dataSource?.kind === 'entity' &&
                                          selectedField.dataSource.entity === 'pin_budget_items'
                                        ) {
                                          updateField({
                                            dataSource: {
                                              ...selectedField.dataSource,
                                              costField: event.target.value || undefined,
                                            },
                                          });
                                        }
                                      }}
                                    >
                                      <option value="">Default (BOQ Item Unit Cost)</option>
                                      {fields
                                        .filter(
                                          (candidate) =>
                                            candidate.key !== selectedField.key &&
                                            candidate.type === 'number',
                                        )
                                        .map((numField) => (
                                          <option key={numField.id} value={numField.key}>
                                            {numField.label} ({numField.key})
                                          </option>
                                        ))}
                                    </Select>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      Pending on submit; deducted only when Approved or Completed.
                                    </p>
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="field-pin-overbudget-policy"
                                      className="mb-1 block text-xs font-semibold"
                                    >
                                      Over-Budget Policy
                                    </label>
                                    <Select
                                      id="field-pin-overbudget-policy"
                                      value={selectedField.dataSource.overBudgetPolicy ?? 'warn'}
                                      onChange={(event) => {
                                        if (
                                          selectedField.dataSource?.kind === 'entity' &&
                                          selectedField.dataSource.entity === 'pin_budget_items'
                                        ) {
                                          updateField({
                                            dataSource: {
                                              ...selectedField.dataSource,
                                              overBudgetPolicy:
                                                event.target.value === 'block' ? 'block' : 'warn',
                                            },
                                          });
                                        }
                                      }}
                                    >
                                      <option value="warn">Warn only (allow submission)</option>
                                      <option value="block">
                                        Block when exceeding Remaining Budget
                                      </option>
                                    </Select>
                                  </div>
                                </>
                              )}
                          </div>
                        )}

                        {selectedField.type === 'number' && (
                          <div className="space-y-2.5 rounded-lg border border-border p-3 bg-muted/20">
                            <div>
                              <label
                                htmlFor="field-calc-op"
                                className="mb-1 block text-xs font-semibold"
                              >
                                Formula / Calculation
                              </label>
                              <Select
                                id="field-calc-op"
                                value={selectedField.calculation?.operation ?? ''}
                                onChange={(e) => {
                                  const op = e.target.value as '' | 'sum' | 'multiply' | 'subtract';
                                  if (!op) {
                                    updateField({ calculation: undefined });
                                  } else {
                                    updateField({
                                      autoFillFrom: undefined,
                                      calculation: {
                                        operation: op,
                                        sourceFields: selectedField.calculation?.sourceFields ?? [],
                                      },
                                    });
                                  }
                                }}
                                className="h-8 text-xs"
                              >
                                <option value="">None (Manual Input)</option>
                                <option value="sum">Sum of Fields (+)</option>
                                <option value="multiply">Multiply Fields (×)</option>
                                <option value="subtract">Subtract Fields (−)</option>
                              </Select>
                            </div>
                            {selectedField.calculation && (
                              <div className="space-y-1.5">
                                <span className="block text-[11px] font-medium text-muted-foreground">
                                  Source Numeric Fields
                                </span>
                                <div className="max-h-32 overflow-y-auto space-y-1 rounded border border-border/60 bg-background p-2">
                                  {fields
                                    .filter(
                                      (f) => f.key !== selectedField.key && f.type === 'number',
                                    )
                                    .map((numField) => {
                                      const selectedSources =
                                        selectedField.calculation?.sourceFields ?? [];
                                      return (
                                        <label
                                          key={numField.id}
                                          className="flex items-center gap-2 text-xs cursor-pointer"
                                        >
                                          <input
                                            type="checkbox"
                                            className="rounded border-input text-primary"
                                            checked={selectedSources.includes(numField.key)}
                                            onChange={(e) => {
                                              const nextSources = e.target.checked
                                                ? [...selectedSources, numField.key]
                                                : selectedSources.filter((k) => k !== numField.key);
                                              updateField({
                                                calculation: {
                                                  operation: selectedField.calculation!.operation,
                                                  sourceFields: nextSources,
                                                },
                                              });
                                            }}
                                          />
                                          <span className="truncate">{numField.label}</span>
                                        </label>
                                      );
                                    })}
                                  {fields.filter(
                                    (f) => f.key !== selectedField.key && f.type === 'number',
                                  ).length === 0 && (
                                    <p className="text-[11px] text-muted-foreground">
                                      Add other Number fields to compute from.
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {['text', 'number'].includes(selectedField.type) &&
                          !selectedField.calculation && (
                            <div className="space-y-2.5 rounded-lg border border-border p-3 bg-muted/20">
                              <div>
                                <label
                                  htmlFor="field-autofill-source"
                                  className="mb-1 block text-xs font-semibold"
                                >
                                  Auto-Fill from Lookup Field
                                </label>
                                <Select
                                  id="field-autofill-source"
                                  value={selectedField.autoFillFrom?.sourceField ?? ''}
                                  onChange={(e) => {
                                    const sourceKey = e.target.value;
                                    if (!sourceKey) {
                                      updateField({ autoFillFrom: undefined });
                                    } else {
                                      updateField({
                                        autoFillFrom: {
                                          sourceField: sourceKey,
                                          attributeKey:
                                            selectedField.autoFillFrom?.attributeKey ?? '',
                                        },
                                      });
                                    }
                                  }}
                                  className="h-8 text-xs"
                                >
                                  <option value="">None (Manual Input)</option>
                                  {fields
                                    .filter(
                                      (f) =>
                                        f.key !== selectedField.key &&
                                        (f.type === 'lookup' || f.type === 'entity_lookup'),
                                    )
                                    .map((lookupField) => (
                                      <option key={lookupField.id} value={lookupField.key}>
                                        {lookupField.label} ({lookupField.key})
                                      </option>
                                    ))}
                                </Select>
                              </div>
                              {selectedField.autoFillFrom?.sourceField &&
                                (() => {
                                  const sourceFieldObj = fields.find(
                                    (f) => f.key === selectedField.autoFillFrom?.sourceField,
                                  );
                                  const suggestions: Array<{ key: string; label: string }> =
                                    sourceFieldObj?.dataSource?.kind === 'entity' &&
                                    sourceFieldObj.dataSource.entity === 'pins'
                                      ? [
                                          { key: 'projectName', label: 'Project Name' },
                                          { key: 'pinNumber', label: 'PIN Number' },
                                          { key: 'poNumber', label: 'PO Number' },
                                          { key: 'projectDuration', label: 'Project Duration' },
                                          { key: 'totalBudget', label: 'Total Budget' },
                                          { key: 'remainingBudget', label: 'Remaining Budget' },
                                          { key: 'pendingBudget', label: 'Pending Budget' },
                                        ]
                                      : sourceFieldObj?.dataSource?.kind === 'entity' &&
                                          sourceFieldObj.dataSource.entity === 'pin_budget_items'
                                        ? [
                                            { key: 'description', label: 'Description' },
                                            { key: 'budgetId', label: 'Budget ID' },
                                            { key: 'quantity', label: 'Quantity' },
                                            { key: 'uom', label: 'UOM' },
                                            { key: 'noOfDays', label: 'No. of Days' },
                                            { key: 'unitCost', label: 'Unit Cost' },
                                            { key: 'totalCost', label: 'Total Cost' },
                                            { key: 'glNumber', label: 'GL Number' },
                                            { key: 'glCategory', label: 'GL Category' },
                                            { key: 'remainingBudget', label: 'Remaining Budget' },
                                            { key: 'pendingCost', label: 'Pending Cost' },
                                          ]
                                        : sourceFieldObj?.dataSource?.kind === 'lov'
                                          ? [
                                              { key: 'label', label: 'Display Label' },
                                              ...getAttributes(
                                                sourceFieldObj.dataSource.listCode,
                                              ).map((attr) => ({
                                                key: attr.key,
                                                label: attr.label,
                                              })),
                                            ]
                                          : [];

                                  return (
                                    <div>
                                      <label
                                        htmlFor="field-autofill-attr"
                                        className="mb-1 block text-xs font-semibold"
                                      >
                                        Attribute / Property Key
                                      </label>
                                      <Input
                                        id="field-autofill-attr"
                                        list={`autofill-attrs-${selectedField.id}`}
                                        value={selectedField.autoFillFrom.attributeKey}
                                        onChange={(e) =>
                                          updateField({
                                            autoFillFrom: {
                                              sourceField: selectedField.autoFillFrom!.sourceField,
                                              attributeKey: e.target.value,
                                            },
                                          })
                                        }
                                        placeholder="e.g. projectName or rate_card"
                                        className="h-8 text-xs font-mono"
                                      />
                                      <datalist id={`autofill-attrs-${selectedField.id}`}>
                                        {suggestions.map((s) => (
                                          <option key={s.key} value={s.key}>
                                            {s.label}
                                          </option>
                                        ))}
                                      </datalist>
                                    </div>
                                  );
                                })()}
                            </div>
                          )}

                        <div className="pt-2 border-t border-border">
                          <VisibilityEditor
                            key={selectedField.id}
                            id={selectedField.id}
                            node={selectedField}
                            inherited={definition.sections.find(
                              (section) => section.id === selectedField.section,
                            )}
                            sources={conditionSources.filter(
                              (field) =>
                                field.id !== selectedId &&
                                !['notice', 'heading', 'repeater'].includes(field.type),
                            )}
                            onChange={updateField}
                          />
                        </div>
                      </div>
                    )}

                    {inspectorTab === 'governance' && (
                      <div className="space-y-3 text-xs">
                        <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 cursor-pointer hover:bg-muted/30">
                          <input
                            type="checkbox"
                            className="rounded border-input text-primary mt-0.5"
                            checked={selectedField.meta?.reportable ?? false}
                            onChange={(event) =>
                              updateField({
                                meta: { ...selectedField.meta, reportable: event.target.checked },
                              })
                            }
                          />
                          <div>
                            <p className="font-medium text-foreground">Expose in Reports</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Allows this field to appear as a dedicated column in fleet exports and
                              BI charts.
                            </p>
                          </div>
                        </label>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-6 text-center space-y-4 my-auto">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <SlidersHorizontal className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">No Field Selected</h3>
                    <p className="text-xs text-muted-foreground mt-1 max-w-[200px] mx-auto">
                      Click any field in the canvas to inspect its settings, or add a field from the
                      library.
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/20 p-3 text-left text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Form:</span>
                      <span className="font-medium">{definition.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Version:</span>
                      <span className="font-medium">
                        v{definition.version ?? 'draft'} ({definition.status})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Sections:</span>
                      <span className="font-medium">{definition.sections.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total Fields:</span>
                      <span className="font-medium">{fields.length}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Form Design Tab */}
      {activeTab === 'design' && (
        <div {...tabPanelProps('form-builder', 'design')}>
        <FormDesignPanel
          definition={definition}
          onLayoutChange={(layout) => setDefinition((current) => ({ ...current, layout }))}
          onSectionStepChange={(sectionId, step) => updateSection(sectionId, { step })}
          onResetSteps={() =>
            setDefinition((current) => ({
              ...current,
              sections: current.sections.map((section) => ({ ...section, step: undefined })),
            }))
          }
          onRepeaterDisplayChange={(fieldId, repeaterDisplay) =>
            setDefinition((current) => ({
              ...current,
              sections: current.sections.map((section) => ({
                ...section,
                fields: section.fields.map((field) =>
                  field.id === fieldId ? { ...field, repeaterDisplay } : field,
                ),
              })),
            }))
          }
        />
        </div>
      )}

      {/* Workflow & Lifecycle Tab */}
      {activeTab === 'workflow' && (
        <div {...tabPanelProps('form-builder', 'workflow')}>
        <WorkflowStageMatrix
          workflow={workflow}
          fields={fields}
          updateWorkflow={updateWorkflow}
          updateStage={updateStage}
          updateTransition={updateTransition}
          onNotify={notifyUndoable}
        />
        </div>
      )}

      {/* Stage Field Access Tab */}
      {activeTab === 'permissions' && (
        <div {...tabPanelProps('form-builder', 'permissions')}>
        <StageFieldAccessMatrix
          workflow={workflow}
          fields={permissionFields}
          permissionRole={permissionRole}
          setPermissionRole={setPermissionRole}
          permissionStageId={permissionStageId}
          setPermissionStageId={setPermissionStageId}
          isBulkStageMode={isBulkStageMode}
          setIsBulkStageMode={setIsBulkStageMode}
          bulkSelectedStageIds={bulkSelectedStageIds}
          setBulkSelectedStageIds={setBulkSelectedStageIds}
          updateWorkflow={updateWorkflow}
          definition={definition}
          selectedVersionId={selectedVersionId}
          currentUser={currentUser}
        />
        </div>
      )}
    </div>
  );
}
