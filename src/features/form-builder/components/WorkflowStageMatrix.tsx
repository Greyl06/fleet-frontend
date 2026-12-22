import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Info,
  Mail,
  MessageSquareText,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useOptionalLov } from '@/features/lov';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MultiSelect, type MultiSelectOption } from '@/components/ui/multi-select';
import { Select } from '@/components/ui/select';
import { WorkflowDiagramPreview } from '../WorkflowDiagramPreview';
import {
  isPlaceholderStageKey,
  renameStageReferences,
  slugifyStageKey,
  uniqueStageKey,
} from '../stageKeys';
import { roleDisplayLabel, useWorkflowRoleOptions } from '../useWorkflowRoleOptions';
import { WORKFLOW_ROLES, WORKFLOW_ROLE_LABELS } from '../workflowRoles';
import type { FormField, FormWorkflow, SystemStatusCategory, WorkflowNotifyTarget } from '../types';
import { scrollBehavior } from '@/lib/motion';

export { WORKFLOW_ROLES, WORKFLOW_ROLE_LABELS };

const NOTIFY_TARGET_OPTIONS: Array<{ value: WorkflowNotifyTarget; label: string }> = [
  { value: 'requestor', label: 'Requestor' },
  { value: 'department_head', label: 'BU / Dept Head' },
  { value: 'target_stage_roles', label: 'Next Stage Role Queue' },
  { value: 'assigned_user', label: 'Designated Stage User' },
];

export const STATUS_CATEGORIES: SystemStatusCategory[] = [
  'draft',
  'in_review',
  'returned',
  'approved',
  'in_progress',
  'completed',
  'rejected',
  'cancelled',
];

const COLOR_PILL_STYLES: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  green: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  red: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  zinc: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  orange: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  purple: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  teal: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
  indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
};

const STATUS_STYLES: Record<string, string> = {
  draft: COLOR_PILL_STYLES.slate,
  in_review: COLOR_PILL_STYLES.blue,
  returned: COLOR_PILL_STYLES.amber,
  approved: COLOR_PILL_STYLES.emerald,
  in_progress: COLOR_PILL_STYLES.violet,
  completed: COLOR_PILL_STYLES.green,
  rejected: COLOR_PILL_STYLES.red,
  cancelled: COLOR_PILL_STYLES.zinc,
};

const ROUTING_HELP: Record<string, string> = {
  any_in_role: 'Anyone holding a role allowed on this stage’s next steps can act.',
  department_head: 'Only the BU / Dept Head of the requester’s department can act.',
  specific_user: 'Only the person you pick below can act.',
};

const statusLabel = (status: string) =>
  status.replaceAll('_', ' ').replace(/^\w/, (char) => char.toUpperCase());

const StatusPill: React.FC<{ status: string; label?: string; color?: string }> = ({
  status,
  label,
  color,
}) => (
  <span
    className={cn(
      'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
      (color && COLOR_PILL_STYLES[color]) ?? STATUS_STYLES[status] ?? COLOR_PILL_STYLES.slate,
    )}
  >
    {label ?? statusLabel(status)}
  </span>
);

const KEY_HELP =
  'Internal ID saved on every submission. Reports, audit history and links use it. It is generated from the stage name, so you normally never need to change it.';

export interface WorkflowStageMatrixProps {
  workflow: FormWorkflow;
  fields: FormField[];
  updateWorkflow: (next: Partial<FormWorkflow>) => void;
  updateStage: (index: number, next: Partial<FormWorkflow['stages'][number]>) => void;
  updateTransition: (index: number, next: Partial<FormWorkflow['transitions'][number]>) => void;
  /** Confirms a completed removal (e.g. a success toast); optional so the matrix renders standalone. */
  onNotify?: (message: string) => void;
}

export const WorkflowStageMatrix: React.FC<WorkflowStageMatrixProps> = React.memo(
  ({ workflow, fields, updateWorkflow, updateStage, updateTransition, onNotify }) => {
    const lov = useOptionalLov();
    // Removing a stage also drops its transitions, so both removals ask first.
    const [pendingRemoval, setPendingRemoval] = useState<
      { kind: 'stage'; index: number } | { kind: 'transition'; index: number } | null
    >(null);
    const statusListCode = workflow.statusListCode?.trim() || 'WORKFLOW_STATUSES';

    const availableStatusLists = useMemo(() => {
      if (!lov) {
        return [{ code: 'WORKFLOW_STATUSES', name: 'Workflow Statuses' }];
      }
      return lov.lists
        .filter((list) => list.status === 'active')
        .map((list) => ({ code: list.code, name: list.name }));
    }, [lov]);

    const statusOptions = useMemo(() => {
      if (!lov) {
        return STATUS_CATEGORIES.map((code) => ({
          code,
          label: statusLabel(code),
          color: undefined as string | undefined,
        }));
      }
      const items = lov.getActiveItems(statusListCode);
      return items.map((item) => ({
        code: item.code,
        label: item.label,
        color: typeof item.attrs?.color === 'string' ? item.attrs.color : undefined,
      }));
    }, [lov, statusListCode]);

    const statusOptionMap = useMemo(
      () => new Map(statusOptions.map((opt) => [opt.code, opt])),
      [statusOptions],
    );

    const [usersList, setUsersList] = useState<
      Array<{ id: string; name: string; email: string; role: string }>
    >([]);
    const { options: baseRoleOptions } = useWorkflowRoleOptions();
    /** Stage keys created in this session that should keep following their label. */
    const autoKeyIds = useRef(new Set<string>());
    const [keyEditor, setKeyEditor] = useState<{
      index: number;
      value: string;
      error?: string;
    } | null>(null);
    const [isAddStageOpen, setIsAddStageOpen] = useState(false);
    const [stageDraft, setStageDraft] = useState<{
      label: string;
      customKey: string;
      isCustomizingKey: boolean;
      statusCategory: SystemStatusCategory;
      approverScope: 'any_in_role' | 'department_head' | 'specific_user';
      assignedUserId: string;
      makeInitial: boolean;
      errors: { label?: string; key?: string; assignedUserId?: string };
    }>({
      label: '',
      customKey: '',
      isCustomizingKey: false,
      statusCategory: 'in_review',
      approverScope: 'any_in_role',
      assignedUserId: '',
      makeInitial: false,
      errors: {},
    });
    const [isAddTransitionOpen, setIsAddTransitionOpen] = useState(false);
    const [transitionDraft, setTransitionDraft] = useState<{
      from: string;
      to: string;
      roles: string[];
      requiredFields: string[];
      notifyByEmail: boolean;
      notifyTargets: WorkflowNotifyTarget[];
      emailSubjectTemplate: string;
      reasonRequired: boolean;
      errors: { stages?: string; roles?: string; notifyTargets?: string; reasonRequired?: string };
    }>({
      from: '',
      to: '',
      roles: [],
      requiredFields: [],
      notifyByEmail: false,
      notifyTargets: ['requestor', 'target_stage_roles'],
      emailSubjectTemplate: '',
      reasonRequired: false,
      errors: {},
    });

    useEffect(() => {
      let cancelled = false;
      apiFetch('/api/users')
        .then(async (response) => {
          if (!response.ok) return [];
          return response.json();
        })
        .then((rows) => {
          if (!cancelled && Array.isArray(rows)) {
            setUsersList(
              rows.filter((u: { status?: string }) => !u.status || u.status === 'active'),
            );
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, []);

    /** Keeps roles already saved on transitions visible even if they no longer exist. */
    const roleOptions = useMemo<MultiSelectOption[]>(() => {
      const known = new Set(baseRoleOptions.map((option) => option.value));
      const legacy = Array.from(
        new Set(workflow.transitions.flatMap((transition) => transition.roles)),
      )
        .filter((role) => !known.has(role))
        .map((role) => ({
          value: role,
          label: roleDisplayLabel(role),
          group: 'Not found in system',
          description: 'Saved on this workflow but not a current system role',
        }));
      return [...baseRoleOptions, ...legacy];
    }, [baseRoleOptions, workflow.transitions]);

    const fieldOptions = useMemo<MultiSelectOption[]>(
      () =>
        fields
          .filter((field) => field.type !== 'notice' && field.type !== 'heading')
          .map((field) => ({ value: field.key, label: field.label || field.key })),
      [fields],
    );

    const stageLabel = (id: string) =>
      workflow.stages.find((stage) => stage.id === id)?.label || id;

    const renameStageLabel = (index: number, label: string) => {
      const stage = workflow.stages[index];
      const isAuto = autoKeyIds.current.has(stage.id) || isPlaceholderStageKey(stage.id);
      if (!isAuto) {
        updateStage(index, { label });
        return;
      }
      const nextId = uniqueStageKey(
        label,
        workflow.stages.filter((_, i) => i !== index).map((item) => item.id),
      );
      autoKeyIds.current.delete(stage.id);
      autoKeyIds.current.add(nextId);
      const patch = renameStageReferences(workflow, stage.id, nextId);
      updateWorkflow({
        ...patch,
        stages: patch.stages.map((item, i) => (i === index ? { ...item, label } : item)),
      });
    };

    const saveKeyEditor = () => {
      if (!keyEditor) return;
      const stage = workflow.stages[keyEditor.index];
      const nextId = slugifyStageKey(keyEditor.value);
      if (!nextId) {
        setKeyEditor({ ...keyEditor, error: 'Use letters, numbers or underscores.' });
        return;
      }
      if (nextId !== stage.id && workflow.stages.some((item) => item.id === nextId)) {
        setKeyEditor({ ...keyEditor, error: `Another stage already uses “${nextId}”.` });
        return;
      }
      if (nextId !== stage.id) {
        autoKeyIds.current.delete(stage.id);
        updateWorkflow(renameStageReferences(workflow, stage.id, nextId));
      }
      setKeyEditor(null);
    };

    const openAddStageModal = () => {
      const defaultStatus = statusOptions.some((opt) => opt.code === 'in_review')
        ? 'in_review'
        : (statusOptions[0]?.code ?? 'in_review');
      setStageDraft({
        label: '',
        customKey: '',
        isCustomizingKey: false,
        statusCategory: defaultStatus,
        approverScope: 'any_in_role',
        assignedUserId: '',
        makeInitial: false,
        errors: {},
      });
      setIsAddStageOpen(true);
    };

    const derivedStageKey = useMemo(
      () =>
        uniqueStageKey(
          stageDraft.label.trim() || 'new_stage',
          workflow.stages.map((stage) => stage.id),
        ),
      [stageDraft.label, workflow.stages],
    );

    const handleCreateStage = (event: React.FormEvent) => {
      event.preventDefault();
      const trimmedLabel = stageDraft.label.trim();
      const nextErrors: { label?: string; key?: string; assignedUserId?: string } = {};

      if (!trimmedLabel) {
        nextErrors.label = 'Stage name is required.';
      }

      let finalKey = uniqueStageKey(
        trimmedLabel || 'new_stage',
        workflow.stages.map((stage) => stage.id),
      );
      if (stageDraft.isCustomizingKey) {
        const slug = slugifyStageKey(stageDraft.customKey);
        if (!slug) {
          nextErrors.key = 'Use letters, numbers, or underscores.';
        } else if (workflow.stages.some((item) => item.id === slug)) {
          nextErrors.key = `Another stage already uses “${slug}”.`;
        } else {
          finalKey = slug;
        }
      }

      if (stageDraft.approverScope === 'specific_user' && !stageDraft.assignedUserId) {
        nextErrors.assignedUserId = 'Select the person who handles this stage.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setStageDraft((prev) => ({ ...prev, errors: nextErrors }));
        return;
      }

      const nextStage: FormWorkflow['stages'][number] = {
        id: finalKey,
        label: trimmedLabel,
        statusCategory: stageDraft.statusCategory,
        ...(stageDraft.approverScope !== 'any_in_role'
          ? { approverScope: stageDraft.approverScope }
          : {}),
        ...(stageDraft.approverScope === 'specific_user'
          ? { assignedUserId: stageDraft.assignedUserId }
          : {}),
      };

      updateWorkflow({
        stages: [...workflow.stages, nextStage],
        ...(stageDraft.makeInitial ? { initialStage: finalKey } : {}),
      });
      setIsAddStageOpen(false);
    };

    const openAddTransitionModal = () => {
      const defaultFrom = workflow.stages[0]?.id ?? '';
      const defaultTo = workflow.stages[1]?.id ?? defaultFrom;
      const targetStage = workflow.stages.find((stage) => stage.id === defaultTo);
      const needsReason = ['returned', 'rejected', 'cancelled'].includes(
        targetStage?.statusCategory ?? '',
      );
      setTransitionDraft({
        from: defaultFrom,
        to: defaultTo,
        roles: [],
        requiredFields: [],
        notifyByEmail: false,
        notifyTargets: ['requestor', 'target_stage_roles'],
        emailSubjectTemplate: '',
        reasonRequired: needsReason,
        errors: {},
      });
      setIsAddTransitionOpen(true);
    };

    const handleCreateTransition = (event: React.FormEvent) => {
      event.preventDefault();
      const targetStage = workflow.stages.find((stage) => stage.id === transitionDraft.to);
      const requiresReason = ['returned', 'rejected', 'cancelled'].includes(
        targetStage?.statusCategory ?? '',
      );
      const nextErrors: {
        stages?: string;
        roles?: string;
        notifyTargets?: string;
        reasonRequired?: string;
      } = {};

      if (
        !transitionDraft.from ||
        !transitionDraft.to ||
        transitionDraft.from === transitionDraft.to
      ) {
        nextErrors.stages = 'From and To must be different stages.';
      }
      if (transitionDraft.roles.length === 0) {
        nextErrors.roles = 'Pick at least one role. Otherwise nobody can perform this step.';
      }
      if (transitionDraft.notifyByEmail && transitionDraft.notifyTargets.length === 0) {
        nextErrors.notifyTargets = 'Select at least one notification recipient.';
      }
      if (requiresReason && !transitionDraft.reasonRequired) {
        nextErrors.reasonRequired =
          'Transitions to Returned, Rejected, or Cancelled stages must ask for a reason.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setTransitionDraft((prev) => ({ ...prev, errors: nextErrors }));
        return;
      }

      const trimmedSubject = transitionDraft.emailSubjectTemplate.trim();
      const nextTransition: FormWorkflow['transitions'][number] = {
        from: transitionDraft.from,
        to: transitionDraft.to,
        roles: transitionDraft.roles,
        ...(transitionDraft.requiredFields.length > 0
          ? { requiredFields: transitionDraft.requiredFields }
          : {}),
        ...(transitionDraft.notifyByEmail
          ? {
              notifyByEmail: true,
              notifyTargets: transitionDraft.notifyTargets,
              ...(trimmedSubject ? { emailSubjectTemplate: trimmedSubject } : {}),
            }
          : {}),
        ...(transitionDraft.reasonRequired ? { reasonRequired: true } : {}),
      };

      updateWorkflow({
        transitions: [...workflow.transitions, nextTransition],
      });
      setIsAddTransitionOpen(false);
    };

    const removeStage = (index: number) => {
      const stage = workflow.stages[index];
      const remaining = workflow.stages.filter((_, stageIndex) => stageIndex !== index);
      autoKeyIds.current.delete(stage.id);
      setKeyEditor(null);
      updateWorkflow({
        stages: remaining,
        initialStage: workflow.initialStage === stage.id ? remaining[0].id : workflow.initialStage,
        transitions: workflow.transitions.filter(
          (item) => item.from !== stage.id && item.to !== stage.id,
        ),
        cutoff:
          workflow.cutoff.exceptionStage === stage.id
            ? { ...workflow.cutoff, exceptionStage: remaining[0].id }
            : workflow.cutoff,
      });
    };

    const removeTransition = (index: number) =>
      updateWorkflow({
        transitions: workflow.transitions.filter(
          (_, transitionIndex) => transitionIndex !== index,
        ),
      });

    const pendingStage =
      pendingRemoval?.kind === 'stage' ? workflow.stages[pendingRemoval.index] : undefined;
    const pendingTransition =
      pendingRemoval?.kind === 'transition'
        ? workflow.transitions[pendingRemoval.index]
        : undefined;
    const pendingStageTransitionCount = pendingStage
      ? workflow.transitions.filter(
          (item) => item.from === pendingStage.id || item.to === pendingStage.id,
        ).length
      : 0;
    const confirmRemoval = () => {
      if (pendingRemoval?.kind === 'stage' && pendingStage) {
        removeStage(pendingRemoval.index);
        onNotify?.(`Stage "${pendingStage.label}" removed. Press Undo (Ctrl+Z) to restore it.`);
      } else if (pendingRemoval?.kind === 'transition' && pendingTransition) {
        removeTransition(pendingRemoval.index);
        onNotify?.(
          `Transition "${stageLabel(pendingTransition.from)} → ${stageLabel(pendingTransition.to)}" removed. Press Undo (Ctrl+Z) to restore it.`,
        );
      }
      setPendingRemoval(null);
    };

    return (
      <div className="space-y-6">
        <ConfirmDialog
          open={Boolean(pendingStage || pendingTransition)}
          onOpenChange={(open) => {
            if (!open) setPendingRemoval(null);
          }}
          onConfirm={confirmRemoval}
          title={
            pendingStage
              ? `Remove stage "${pendingStage.label}"?`
              : pendingTransition
                ? `Remove transition "${stageLabel(pendingTransition.from)} → ${stageLabel(pendingTransition.to)}"?`
                : 'Remove?'
          }
          description={
            pendingStage
              ? pendingStageTransitionCount > 0
                ? `Its ${pendingStageTransitionCount} transition${pendingStageTransitionCount === 1 ? '' : 's'} and stage field access settings are removed too.`
                : 'Its stage field access settings are removed too.'
              : 'People will no longer be able to move requests along this path.'
          }
          confirmText={pendingStage ? 'Remove Stage' : 'Remove Transition'}
        />
        {/* Workflow Approval Flow Diagram Preview */}
        <WorkflowDiagramPreview
          workflow={workflow}
          fields={fields}
          onSelectStage={(stageId) => {
            const el = document.getElementById(`stage-label-${stageId}`);
            el?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
            el?.focus();
          }}
        />

        <div className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-base">Stages</CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    The steps a request moves through, in order
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={openAddStageModal}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Stage
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="workflow-initial-stage"
                      className="mb-1 block text-xs font-semibold"
                    >
                      Starting stage
                    </label>
                    <Select
                      id="workflow-initial-stage"
                      value={workflow.initialStage}
                      onChange={(event) => updateWorkflow({ initialStage: event.target.value })}
                    >
                      {workflow.stages.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.label}
                        </option>
                      ))}
                    </Select>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Where a request lands right after it is submitted.
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="workflow-status-list"
                      className="mb-1 block text-xs font-semibold"
                    >
                      Status reference list
                    </label>
                    <Select
                      id="workflow-status-list"
                      value={statusListCode}
                      onChange={(event) => updateWorkflow({ statusListCode: event.target.value })}
                    >
                      {!availableStatusLists.some((l) => l.code === statusListCode) && (
                        <option value={statusListCode}>{statusListCode} (not found)</option>
                      )}
                      {availableStatusLists.map((list) => (
                        <option key={list.code} value={list.code}>
                          {list.name} ({list.code})
                        </option>
                      ))}
                    </Select>
                    {lov && statusOptions.length === 0 ? (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                        Selected reference list has no active items. Add active items in Reference
                        Data.
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Items from this Reference Data list populate stage statuses.
                      </p>
                    )}
                  </div>
                </div>
                <ol className="space-y-3">
                  {workflow.stages.map((stage, index) => {
                    const isEditingKey = keyEditor?.index === index;
                    const scope = stage.approverScope ?? 'any_in_role';
                    return (
                      // Index key keeps focus while typing a name that also renames the key.
                      <li
                        key={index}
                        id={`stage-card-${stage.id}`}
                        className="rounded-lg border border-border bg-card transition"
                      >
                        <div className="flex items-center gap-2.5 border-b border-border/60 px-3 py-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                            {stage.label || 'Untitled stage'}
                          </span>
                          {workflow.initialStage === stage.id && (
                            <span className="rounded-full border border-primary/40 px-2 py-0.5 text-[11px] font-medium text-primary">
                              Start
                            </span>
                          )}
                          <StatusPill
                            status={stage.statusCategory}
                            label={statusOptionMap.get(stage.statusCategory)?.label}
                            color={statusOptionMap.get(stage.statusCategory)?.color}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title={
                              workflow.stages.length <= 1
                                ? 'A workflow needs at least one stage'
                                : 'Remove stage'
                            }
                            aria-label={`Remove stage ${stage.label}`}
                            className="h-7 w-7 text-destructive hover:bg-destructive/10"
                            disabled={workflow.stages.length <= 1}
                            onClick={() => setPendingRemoval({ kind: 'stage', index })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="space-y-3 p-3">
                          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_170px]">
                            <div>
                              <label
                                htmlFor={`stage-label-${stage.id}`}
                                className="mb-1 block text-xs font-semibold"
                              >
                                Stage name
                              </label>
                              <Input
                                id={`stage-label-${stage.id}`}
                                value={stage.label}
                                placeholder="e.g. Finance Review"
                                onChange={(event) => renameStageLabel(index, event.target.value)}
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`stage-category-${stage.id}`}
                                className="mb-1 block text-xs font-semibold"
                              >
                                Status shown to users
                              </label>
                              <Select
                                id={`stage-category-${stage.id}`}
                                value={stage.statusCategory}
                                onChange={(event) =>
                                  updateStage(index, {
                                    statusCategory: event.target.value as SystemStatusCategory,
                                  })
                                }
                              >
                                {stage.statusCategory &&
                                  !statusOptionMap.has(stage.statusCategory) && (
                                    <option value={stage.statusCategory}>
                                      {statusLabel(stage.statusCategory)} (not in selected list)
                                    </option>
                                  )}
                                {statusOptions.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    {opt.label}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor={`stage-scope-${stage.id}`}
                              className="mb-1 flex items-center gap-1 text-xs font-semibold"
                            >
                              <UserCheck className="h-3.5 w-3.5 text-muted-foreground" />
                              Who handles this stage?
                            </label>
                            <div className="grid gap-2 sm:grid-cols-2">
                              <Select
                                id={`stage-scope-${stage.id}`}
                                value={scope}
                                onChange={(event) =>
                                  updateStage(index, {
                                    approverScope: event.target.value as
                                      'any_in_role' | 'department_head' | 'specific_user',
                                    ...(event.target.value !== 'specific_user'
                                      ? { assignedUserId: undefined }
                                      : {}),
                                  })
                                }
                                className="h-8 text-xs"
                              >
                                <option value="any_in_role">Any user with an allowed role</option>
                                <option value="department_head">
                                  Requester&apos;s BU / Dept Head
                                </option>
                                <option value="specific_user">A specific person</option>
                              </Select>
                              {scope === 'specific_user' && (
                                <Select
                                  id={`stage-assignee-${stage.id}`}
                                  aria-label="Designated stage user"
                                  value={stage.assignedUserId ?? ''}
                                  onChange={(event) =>
                                    updateStage(index, { assignedUserId: event.target.value })
                                  }
                                  className={cn(
                                    'h-8 text-xs',
                                    !stage.assignedUserId && 'border-destructive',
                                  )}
                                >
                                  <option value="">Select a person…</option>
                                  {usersList.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name} ({u.email})
                                    </option>
                                  ))}
                                </Select>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {ROUTING_HELP[scope]}
                            </p>
                          </div>

                          <div className="border-t border-border/40 pt-2">
                            {isEditingKey ? (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <Input
                                    autoFocus
                                    aria-label="Stage key"
                                    value={keyEditor.value}
                                    onChange={(event) =>
                                      setKeyEditor({ index, value: event.target.value })
                                    }
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter') {
                                        event.preventDefault();
                                        saveKeyEditor();
                                      } else if (event.key === 'Escape') setKeyEditor(null);
                                    }}
                                    className="h-7 font-mono text-xs"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-7"
                                    onClick={saveKeyEditor}
                                  >
                                    Save
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7"
                                    onClick={() => setKeyEditor(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                                {keyEditor.error ? (
                                  <p className="text-[11px] text-destructive">{keyEditor.error}</p>
                                ) : (
                                  <p className="flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                                    <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
                                    Changing this affects reports, audit wording and links for new
                                    submissions. Existing submissions keep their old key.
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span
                                  title={KEY_HELP}
                                  className="inline-flex cursor-help items-center gap-1"
                                >
                                  <Info className="h-3 w-3" aria-hidden />
                                  <span className="sr-only">{KEY_HELP}</span>
                                  System key
                                </span>
                                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground/80">
                                  {stage.id}
                                </code>
                                <button
                                  type="button"
                                  className="ml-auto font-medium text-primary/80 hover:text-primary hover:underline"
                                  onClick={() => setKeyEditor({ index, value: stage.id })}
                                >
                                  Edit key
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Daily Cut-off Policy</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Set same-day dispatch cutoff requirements
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="cutoff-time" className="mb-1 block text-xs font-semibold">
                      Cut-off time
                    </label>
                    <Input
                      id="cutoff-time"
                      type="time"
                      value={workflow.cutoff.time}
                      onChange={(event) =>
                        updateWorkflow({
                          cutoff: { ...workflow.cutoff, time: event.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="cutoff-timezone" className="mb-1 block text-xs font-semibold">
                      Timezone
                    </label>
                    <Input
                      id="cutoff-timezone"
                      value={workflow.cutoff.timezone}
                      onChange={(event) =>
                        updateWorkflow({
                          cutoff: { ...workflow.cutoff, timezone: event.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="cutoff-policy" className="mb-1 block text-xs font-semibold">
                      Late policy
                    </label>
                    <Select
                      id="cutoff-policy"
                      value={workflow.cutoff.latePolicy}
                      onChange={(event) =>
                        updateWorkflow({
                          cutoff: {
                            ...workflow.cutoff,
                            latePolicy: event.target.value as FormWorkflow['cutoff']['latePolicy'],
                          },
                        })
                      }
                    >
                      <option value="flag">Flag late</option>
                      <option value="flag_and_exception_approval">
                        Flag and require exception approval
                      </option>
                    </Select>
                  </div>
                </div>
                {workflow.cutoff.latePolicy === 'flag_and_exception_approval' && (
                  <div>
                    <label
                      htmlFor="cutoff-exception-stage"
                      className="mb-1 block text-xs font-semibold"
                    >
                      Exception review stage
                    </label>
                    <Select
                      id="cutoff-exception-stage"
                      value={workflow.cutoff.exceptionStage ?? ''}
                      onChange={(event) =>
                        updateWorkflow({
                          cutoff: { ...workflow.cutoff, exceptionStage: event.target.value },
                        })
                      }
                    >
                      {workflow.stages.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-base">Transitions</CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Who can move a request from one stage to the next
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={workflow.stages.length < 2}
                  onClick={openAddTransitionModal}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Transition
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {workflow.transitions.length === 0 && (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    No transitions yet. Add one to let requests move between stages.
                  </p>
                )}
                {workflow.transitions.map((transition, index) => {
                  const target = workflow.stages.find((stage) => stage.id === transition.to);
                  const noRoles = transition.roles.length === 0;
                  const loops = transition.from === transition.to;
                  return (
                    <div key={index} className="rounded-lg border border-border bg-card">
                      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
                        <span className="truncate text-sm font-semibold">
                          {stageLabel(transition.from)}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate text-sm font-semibold">
                          {stageLabel(transition.to)}
                        </span>
                        {target && (
                          <StatusPill
                            status={target.statusCategory}
                            label={statusOptionMap.get(target.statusCategory)?.label}
                            color={statusOptionMap.get(target.statusCategory)?.color}
                          />
                        )}
                        <span className="ml-auto flex items-center gap-1.5 text-muted-foreground">
                          {transition.notifyByEmail && (
                            <Mail className="h-3.5 w-3.5" aria-label="Sends email" />
                          )}
                          {transition.reasonRequired && (
                            <MessageSquareText
                              className="h-3.5 w-3.5"
                              aria-label="Reason required"
                            />
                          )}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title="Remove transition"
                          aria-label={`Remove transition ${stageLabel(transition.from)} to ${stageLabel(transition.to)}`}
                          className="h-7 w-7 text-destructive hover:bg-destructive/10"
                          onClick={() => setPendingRemoval({ kind: 'transition', index })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="space-y-3 p-3">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
                          <div>
                            <label
                              htmlFor={`transition-from-${index}`}
                              className="mb-1 block text-xs font-semibold"
                            >
                              From
                            </label>
                            <Select
                              id={`transition-from-${index}`}
                              value={transition.from}
                              onChange={(event) =>
                                updateTransition(index, { from: event.target.value })
                              }
                            >
                              {workflow.stages.map((stage) => (
                                <option key={stage.id} value={stage.id}>
                                  {stage.label}
                                </option>
                              ))}
                            </Select>
                          </div>
                          <ArrowRight
                            className="mb-2.5 h-4 w-4 text-muted-foreground"
                            aria-hidden
                          />
                          <div>
                            <label
                              htmlFor={`transition-to-${index}`}
                              className="mb-1 block text-xs font-semibold"
                            >
                              To
                            </label>
                            <Select
                              id={`transition-to-${index}`}
                              value={transition.to}
                              onChange={(event) =>
                                updateTransition(index, { to: event.target.value })
                              }
                            >
                              {workflow.stages.map((stage) => (
                                <option key={stage.id} value={stage.id}>
                                  {stage.label}
                                </option>
                              ))}
                            </Select>
                          </div>
                        </div>
                        {loops && (
                          <p className="text-[11px] text-destructive">
                            From and To must be different stages.
                          </p>
                        )}

                        <div>
                          <label
                            htmlFor={`transition-roles-${index}`}
                            className="mb-1 block text-xs font-semibold"
                          >
                            Who can do this?
                          </label>
                          <MultiSelect
                            id={`transition-roles-${index}`}
                            value={transition.roles}
                            onChange={(roles) => updateTransition(index, { roles })}
                            options={roleOptions}
                            placeholder="Select roles…"
                            searchPlaceholder="Search roles…"
                            invalid={noRoles}
                            aria-describedby={`transition-roles-help-${index}`}
                          />
                          <p
                            id={`transition-roles-help-${index}`}
                            className={cn(
                              'mt-1 text-[11px]',
                              noRoles ? 'text-destructive' : 'text-muted-foreground',
                            )}
                          >
                            {noRoles
                              ? 'Pick at least one role. Otherwise nobody can perform this step.'
                              : 'Pick a role group to include every role in it, or a specific role for just that role.'}
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor={`transition-required-${index}`}
                            className="mb-1 block text-xs font-semibold"
                          >
                            Fields that must be filled first
                          </label>
                          <MultiSelect
                            id={`transition-required-${index}`}
                            value={transition.requiredFields ?? []}
                            onChange={(requiredFields) =>
                              updateTransition(index, { requiredFields })
                            }
                            options={fieldOptions}
                            placeholder="None, can proceed anytime"
                            searchPlaceholder="Search fields…"
                            emptyText="No fields match"
                          />
                        </div>

                        <div className="space-y-2 rounded-md bg-muted/40 p-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Options
                          </p>
                          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              className="rounded border-input text-primary"
                              checked={transition.notifyByEmail ?? false}
                              onChange={(event) =>
                                updateTransition(index, {
                                  notifyByEmail: event.target.checked,
                                  ...(event.target.checked && !transition.notifyTargets?.length
                                    ? { notifyTargets: ['requestor', 'target_stage_roles'] }
                                    : {}),
                                })
                              }
                            />
                            <Mail className="h-3.5 w-3.5 text-primary" />
                            Send email notification
                          </label>
                          {transition.notifyByEmail && (
                            <div className="pl-5 space-y-2">
                              <div className="flex flex-wrap gap-x-3 gap-y-1">
                                {NOTIFY_TARGET_OPTIONS.map((opt) => {
                                  const selectedTargets = transition.notifyTargets ?? [];
                                  return (
                                    <label
                                      key={opt.value}
                                      className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
                                    >
                                      <input
                                        type="checkbox"
                                        className="rounded border-input text-primary"
                                        checked={selectedTargets.includes(opt.value)}
                                        onChange={(event) =>
                                          updateTransition(index, {
                                            notifyTargets: event.target.checked
                                              ? [...selectedTargets, opt.value]
                                              : selectedTargets.filter(
                                                  (item) => item !== opt.value,
                                                ),
                                          })
                                        }
                                      />
                                      {opt.label}
                                    </label>
                                  );
                                })}
                              </div>
                              <Input
                                aria-label="Email subject template"
                                value={transition.emailSubjectTemplate ?? ''}
                                onChange={(event) =>
                                  updateTransition(index, {
                                    emailSubjectTemplate: event.target.value,
                                  })
                                }
                                placeholder="[Fleet Hub] {{formName}} {{submissionNumber}} — {{toStage}}"
                                className="h-7 text-[11px]"
                              />
                            </div>
                          )}
                          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              className="rounded border-input text-primary"
                              checked={transition.reasonRequired ?? false}
                              onChange={(event) =>
                                updateTransition(index, { reasonRequired: event.target.checked })
                              }
                            />
                            <MessageSquareText className="h-3.5 w-3.5 text-primary" />
                            Ask for a reason / justification
                          </label>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Add Stage Modal */}
        <Dialog open={isAddStageOpen} onOpenChange={setIsAddStageOpen} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Workflow Stage</DialogTitle>
            <DialogDescription>Configure a new step that requests move through.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStage} noValidate className="space-y-4">
            <div>
              <label htmlFor="new-stage-label" className="mb-1 block text-xs font-semibold">
                Stage name
              </label>
              <Input
                id="new-stage-label"
                autoFocus
                value={stageDraft.label}
                placeholder="e.g. Finance Review"
                aria-invalid={Boolean(stageDraft.errors.label)}
                className={cn(
                  stageDraft.errors.label && 'border-red-500 focus-visible:ring-red-500',
                )}
                onChange={(event) => {
                  const nextLabel = event.target.value;
                  setStageDraft((prev) => ({
                    ...prev,
                    label: nextLabel,
                    errors: { ...prev.errors, label: undefined },
                  }));
                }}
              />
              {stageDraft.errors.label && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {stageDraft.errors.label}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="new-stage-status" className="mb-1 block text-xs font-semibold">
                Status shown to users
              </label>
              <div className="flex items-center gap-2.5">
                <Select
                  id="new-stage-status"
                  value={stageDraft.statusCategory}
                  onChange={(event) =>
                    setStageDraft((prev) => ({
                      ...prev,
                      statusCategory: event.target.value as SystemStatusCategory,
                    }))
                  }
                  className="flex-1"
                >
                  {stageDraft.statusCategory && !statusOptionMap.has(stageDraft.statusCategory) && (
                    <option value={stageDraft.statusCategory}>
                      {statusLabel(stageDraft.statusCategory)} (not in selected list)
                    </option>
                  )}
                  {statusOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
                <StatusPill
                  status={stageDraft.statusCategory}
                  label={statusOptionMap.get(stageDraft.statusCategory)?.label}
                  color={statusOptionMap.get(stageDraft.statusCategory)?.color}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="new-stage-scope"
                className="mb-1 flex items-center gap-1 text-xs font-semibold"
              >
                <UserCheck className="h-3.5 w-3.5 text-muted-foreground" />
                Who handles this stage?
              </label>
              <div className="space-y-2">
                <Select
                  id="new-stage-scope"
                  value={stageDraft.approverScope}
                  onChange={(event) => {
                    const nextScope = event.target.value as
                      'any_in_role' | 'department_head' | 'specific_user';
                    setStageDraft((prev) => ({
                      ...prev,
                      approverScope: nextScope,
                      assignedUserId: nextScope === 'specific_user' ? prev.assignedUserId : '',
                      errors: { ...prev.errors, assignedUserId: undefined },
                    }));
                  }}
                  className="h-9 text-xs"
                >
                  <option value="any_in_role">Any user with an allowed role</option>
                  <option value="department_head">Requester&apos;s BU / Dept Head</option>
                  <option value="specific_user">A specific person</option>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  {ROUTING_HELP[stageDraft.approverScope]}
                </p>
                {stageDraft.approverScope === 'specific_user' && (
                  <div>
                    <label
                      htmlFor="new-stage-assignee"
                      className="mb-1 block text-xs font-semibold"
                    >
                      Designated stage user
                    </label>
                    <Select
                      id="new-stage-assignee"
                      aria-label="Designated stage user"
                      aria-invalid={Boolean(stageDraft.errors.assignedUserId)}
                      value={stageDraft.assignedUserId}
                      onChange={(event) => {
                        const value = event.target.value;
                        setStageDraft((prev) => ({
                          ...prev,
                          assignedUserId: value,
                          errors: { ...prev.errors, assignedUserId: undefined },
                        }));
                      }}
                      className={cn(
                        'h-9 text-xs',
                        stageDraft.errors.assignedUserId &&
                          'border-red-500 focus-visible:ring-red-500',
                      )}
                    >
                      <option value="">Select a person…</option>
                      {usersList.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </Select>
                    {stageDraft.errors.assignedUserId && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                        {stageDraft.errors.assignedUserId}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
              {stageDraft.isCustomizingKey ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="new-stage-key" className="text-xs font-semibold">
                      System key
                    </label>
                    <button
                      type="button"
                      className="text-[11px] font-medium text-primary hover:underline"
                      onClick={() =>
                        setStageDraft((prev) => ({
                          ...prev,
                          isCustomizingKey: false,
                          customKey: '',
                          errors: { ...prev.errors, key: undefined },
                        }))
                      }
                    >
                      Auto-generate
                    </button>
                  </div>
                  <Input
                    id="new-stage-key"
                    aria-label="Custom stage key"
                    aria-invalid={Boolean(stageDraft.errors.key)}
                    value={stageDraft.customKey}
                    placeholder="e.g. finance_review"
                    className={cn(
                      'h-8 font-mono text-xs',
                      stageDraft.errors.key && 'border-red-500 focus-visible:ring-red-500',
                    )}
                    onChange={(event) => {
                      const nextKey = event.target.value;
                      setStageDraft((prev) => ({
                        ...prev,
                        customKey: nextKey,
                        errors: { ...prev.errors, key: undefined },
                      }));
                    }}
                  />
                  {stageDraft.errors.key && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {stageDraft.errors.key}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span title={KEY_HELP} className="inline-flex cursor-help items-center gap-1">
                    <Info className="h-3.5 w-3.5" aria-hidden />
                    System key
                  </span>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    {derivedStageKey}
                  </code>
                  <button
                    type="button"
                    className="ml-auto text-[11px] font-medium text-primary hover:underline"
                    onClick={() =>
                      setStageDraft((prev) => ({
                        ...prev,
                        isCustomizingKey: true,
                        customKey: derivedStageKey,
                        errors: { ...prev.errors, key: undefined },
                      }))
                    }
                  >
                    Customize key
                  </button>
                </div>
              )}
            </div>

            <label
              htmlFor="new-stage-initial"
              className="flex cursor-pointer items-center gap-2 text-xs font-medium"
            >
              <input
                id="new-stage-initial"
                type="checkbox"
                className="rounded border-input text-primary"
                checked={stageDraft.makeInitial}
                onChange={(event) =>
                  setStageDraft((prev) => ({ ...prev, makeInitial: event.target.checked }))
                }
              />
              Set as starting stage (where newly submitted requests land)
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsAddStageOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Add Stage</Button>
            </DialogFooter>
          </form>
        </Dialog>

        {/* Add Transition Modal */}
        <Dialog
          open={isAddTransitionOpen}
          onOpenChange={setIsAddTransitionOpen}
          className="max-w-xl"
        >
          <DialogHeader>
            <DialogTitle>Add Workflow Transition</DialogTitle>
            <DialogDescription>
              Define who can move a request from one stage to another and under what conditions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTransition} noValidate className="space-y-4">
            <div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
                <div>
                  <label htmlFor="new-transition-from" className="mb-1 block text-xs font-semibold">
                    From
                  </label>
                  <Select
                    id="new-transition-from"
                    aria-invalid={Boolean(transitionDraft.errors.stages)}
                    value={transitionDraft.from}
                    className={cn(
                      transitionDraft.errors.stages && 'border-red-500 focus-visible:ring-red-500',
                    )}
                    onChange={(event) => {
                      const nextFrom = event.target.value;
                      setTransitionDraft((prev) => ({
                        ...prev,
                        from: nextFrom,
                        errors: { ...prev.errors, stages: undefined },
                      }));
                    }}
                  >
                    {workflow.stages.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stage.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <ArrowRight className="mb-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="new-transition-to" className="block text-xs font-semibold">
                      To
                    </label>
                    {(() => {
                      const targetStage = workflow.stages.find((s) => s.id === transitionDraft.to);
                      return targetStage ? (
                        <StatusPill
                          status={targetStage.statusCategory}
                          label={statusOptionMap.get(targetStage.statusCategory)?.label}
                          color={statusOptionMap.get(targetStage.statusCategory)?.color}
                        />
                      ) : null;
                    })()}
                  </div>
                  <Select
                    id="new-transition-to"
                    aria-invalid={Boolean(transitionDraft.errors.stages)}
                    value={transitionDraft.to}
                    className={cn(
                      transitionDraft.errors.stages && 'border-red-500 focus-visible:ring-red-500',
                    )}
                    onChange={(event) => {
                      const nextTo = event.target.value;
                      const targetStage = workflow.stages.find((s) => s.id === nextTo);
                      const needsReason = ['returned', 'rejected', 'cancelled'].includes(
                        targetStage?.statusCategory ?? '',
                      );
                      setTransitionDraft((prev) => ({
                        ...prev,
                        to: nextTo,
                        reasonRequired: needsReason ? true : prev.reasonRequired,
                        errors: {
                          ...prev.errors,
                          stages: undefined,
                          reasonRequired: undefined,
                        },
                      }));
                    }}
                  >
                    {workflow.stages.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stage.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              {transitionDraft.errors.stages && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {transitionDraft.errors.stages}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="new-transition-roles" className="mb-1 block text-xs font-semibold">
                Who can do this?
              </label>
              <MultiSelect
                id="new-transition-roles"
                value={transitionDraft.roles}
                onChange={(roles) =>
                  setTransitionDraft((prev) => ({
                    ...prev,
                    roles,
                    errors: { ...prev.errors, roles: undefined },
                  }))
                }
                options={roleOptions}
                placeholder="Select roles…"
                searchPlaceholder="Search roles…"
                invalid={Boolean(transitionDraft.errors.roles)}
              />
              {transitionDraft.errors.roles ? (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {transitionDraft.errors.roles}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Pick a role group to include every role in it, or a specific role for just that
                  role.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="new-transition-required-fields"
                className="mb-1 block text-xs font-semibold"
              >
                Fields that must be filled first
              </label>
              <MultiSelect
                id="new-transition-required-fields"
                value={transitionDraft.requiredFields}
                onChange={(requiredFields) =>
                  setTransitionDraft((prev) => ({ ...prev, requiredFields }))
                }
                options={fieldOptions}
                placeholder="None, can proceed anytime"
                searchPlaceholder="Search fields…"
                emptyText="No fields match"
              />
            </div>

            <div className="space-y-2 rounded-md bg-muted/40 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Options
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  className="rounded border-input text-primary"
                  checked={transitionDraft.notifyByEmail}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setTransitionDraft((prev) => ({
                      ...prev,
                      notifyByEmail: checked,
                      notifyTargets:
                        checked && prev.notifyTargets.length === 0
                          ? ['requestor', 'target_stage_roles']
                          : prev.notifyTargets,
                      errors: { ...prev.errors, notifyTargets: undefined },
                    }));
                  }}
                />
                <Mail className="h-3.5 w-3.5 text-primary" />
                Send email notification
              </label>
              {transitionDraft.notifyByEmail && (
                <div className="space-y-2 pl-5">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {NOTIFY_TARGET_OPTIONS.map((opt) => {
                      const isChecked = transitionDraft.notifyTargets.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
                        >
                          <input
                            type="checkbox"
                            className="rounded border-input text-primary"
                            checked={isChecked}
                            onChange={(event) => {
                              const nextTargets = event.target.checked
                                ? [...transitionDraft.notifyTargets, opt.value]
                                : transitionDraft.notifyTargets.filter(
                                    (item) => item !== opt.value,
                                  );
                              setTransitionDraft((prev) => ({
                                ...prev,
                                notifyTargets: nextTargets,
                                errors: { ...prev.errors, notifyTargets: undefined },
                              }));
                            }}
                          />
                          {opt.label}
                        </label>
                      );
                    })}
                  </div>
                  {transitionDraft.errors.notifyTargets && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {transitionDraft.errors.notifyTargets}
                    </p>
                  )}
                  <Input
                    aria-label="New transition email subject template"
                    value={transitionDraft.emailSubjectTemplate}
                    onChange={(event) =>
                      setTransitionDraft((prev) => ({
                        ...prev,
                        emailSubjectTemplate: event.target.value,
                      }))
                    }
                    placeholder="[Fleet Hub] {{formName}} {{submissionNumber}} — {{toStage}}"
                    className="h-7 text-[11px]"
                  />
                </div>
              )}
              <div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    className="rounded border-input text-primary"
                    checked={transitionDraft.reasonRequired}
                    onChange={(event) =>
                      setTransitionDraft((prev) => ({
                        ...prev,
                        reasonRequired: event.target.checked,
                        errors: { ...prev.errors, reasonRequired: undefined },
                      }))
                    }
                  />
                  <MessageSquareText className="h-3.5 w-3.5 text-primary" />
                  Ask for a reason / justification
                </label>
                {transitionDraft.errors.reasonRequired && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {transitionDraft.errors.reasonRequired}
                  </p>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsAddTransitionOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Add Transition</Button>
            </DialogFooter>
          </form>
        </Dialog>
      </div>
    );
  },
);

WorkflowStageMatrix.displayName = 'WorkflowStageMatrix';
