import React, { useMemo } from 'react';
import { useOptionalLov } from '@/features/lov';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  BUDGET_TYPE_PRESETS,
  FORMS_PRESETS,
  GL_CATEGORY_PRESETS,
  UOM_PRESETS,
  type PinBudgetItemFormData,
} from './pinTypes';
import { calculateBudgetItemTotal, formatCurrency, suggestNextBudgetId } from './pinUtils';

export type BudgetItemFieldErrors = Partial<
  Record<'budgetType' | 'budgetId' | 'description' | 'quantity' | 'noOfDays' | 'form', string>
>;

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
      {message}
    </p>
  );
}

export function inputErrorClass(error?: string): string {
  return error ? 'border-red-500 focus-visible:ring-red-500' : '';
}

export type ExistingPinBudgetItemSummary = Pick<
  PinBudgetItemFormData,
  'budgetId' | 'budgetType' | 'description' | 'forms'
>;

export function normalizePinItemKeyPart(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildPinBudgetItemDedupKey(item: {
  description: string;
  budgetType: string;
  forms?: string;
}): string {
  return [
    normalizePinItemKeyPart(item.description),
    normalizePinItemKeyPart(item.budgetType),
    normalizePinItemKeyPart(item.forms ?? ''),
  ].join('|');
}

export function validateBudgetItemFields(
  item: PinBudgetItemFormData,
  existingItems: ExistingPinBudgetItemSummary[],
): BudgetItemFieldErrors {
  const errors: BudgetItemFieldErrors = {};
  const budgetType = item.budgetType.trim();
  const budgetId = item.budgetId.trim();
  const description = item.description.trim();

  if (!budgetType) {
    errors.budgetType = 'Budget Type is required.';
  }
  if (!budgetId) {
    errors.budgetId = 'Budget ID is required.';
  } else if (
    existingItems.some((row) => row.budgetId.trim().toLowerCase() === budgetId.toLowerCase())
  ) {
    errors.budgetId = `Budget ID "${budgetId}" is already added to this PIN.`;
  }
  if (!description) {
    errors.description = 'Items / Description is required.';
  } else if (budgetType) {
    const incomingKey = buildPinBudgetItemDedupKey(item);
    const conflict = existingItems.find((row) => buildPinBudgetItemDedupKey(row) === incomingKey);
    if (conflict) {
      const formsSuffix = item.forms.trim() ? ` (${item.forms.trim()})` : '';
      errors.description = `"${description}" is already added under ${budgetType}${formsSuffix} as ${conflict.budgetId}. Edit ${conflict.budgetId} to update quantity/days, or choose a variation Budget Type.`;
    }
  }
  if (!Number.isFinite(item.quantity) || item.quantity < 0) {
    errors.quantity = 'Quantity must be 0 or greater.';
  }
  if (!Number.isFinite(item.noOfDays) || item.noOfDays < 0) {
    errors.noOfDays = 'No. of Days must be 0 or greater.';
  }
  return errors;
}

const FALLBACK_GL_CODES = [
  '501010',
  '502010',
  '503010',
  '504010',
  '505010',
  '506010',
  '507010',
  '508010',
  '509010',
  '510010',
];

export interface BudgetItemFormFieldsProps {
  idPrefix: string;
  value: PinBudgetItemFormData;
  onChange: (updater: (prev: PinBudgetItemFormData) => PinBudgetItemFormData) => void;
  errors: BudgetItemFieldErrors;
  onClearError: (field: keyof BudgetItemFieldErrors) => void;
  existingItems: ExistingPinBudgetItemSummary[];
  budgetIdTouched: boolean;
  onBudgetIdTouched: () => void;
  allowAutoSuggestBudgetId?: boolean;
  autoFocusDescription?: boolean;
  projectedPinTotal?: number;
  showCatalogPicker?: boolean;
  selectedCatalogCode?: string;
  onSelectCatalogCode?: (code: string) => void;
  saveToCatalog?: boolean;
  onSaveToCatalogChange?: (checked: boolean) => void;
}

/**
 * Compact 4-row budget line item editor driven by Reference Data (LOV) lists
 * with LINE_ITEMS catalog pick-or-create and two-way GL Category <-> GL Number sync.
 */
export function BudgetItemFormFields({
  idPrefix,
  value,
  onChange,
  errors,
  onClearError,
  existingItems,
  budgetIdTouched,
  onBudgetIdTouched,
  allowAutoSuggestBudgetId = true,
  autoFocusDescription = false,
  projectedPinTotal,
  showCatalogPicker = false,
  selectedCatalogCode = '',
  onSelectCatalogCode,
  saveToCatalog = true,
  onSaveToCatalogChange,
}: BudgetItemFormFieldsProps) {
  const lov = useOptionalLov();

  const existingBudgetIds = useMemo(
    () => existingItems.map((row) => row.budgetId),
    [existingItems],
  );

  const lineItemCatalog = useMemo(() => (lov ? lov.getActiveItems('LINE_ITEMS') : []), [lov]);

  const budgetTypeOptions = useMemo(() => {
    const items = lov ? lov.getActiveItems('BUDGET_TYPES') : [];
    if (items.length > 0) {
      return items.map((item) => ({ code: item.code, label: item.label }));
    }
    return BUDGET_TYPE_PRESETS.map((label) => ({ code: label, label }));
  }, [lov]);

  const formsOptions = useMemo(() => {
    const items = lov ? lov.getActiveItems('BUDGET_FORMS') : [];
    if (items.length > 0) {
      return items.map((item) => ({ code: item.code, label: item.label }));
    }
    return FORMS_PRESETS.map((code) => ({ code, label: code }));
  }, [lov]);

  const uomOptions = useMemo(() => {
    const items = lov ? lov.getActiveItems('UOM') : [];
    if (items.length > 0) {
      return items.map((item) => ({ code: item.code, label: item.label }));
    }
    return UOM_PRESETS.map((code) => ({ code, label: code }));
  }, [lov]);

  const glAccountOptions = useMemo(() => {
    const items = lov ? lov.getActiveItems('GL_ACCOUNTS') : [];
    if (items.length > 0) {
      return items.map((item) => ({ code: item.code, label: item.label }));
    }
    return GL_CATEGORY_PRESETS.map((label, idx) => ({
      code: FALLBACK_GL_CODES[idx] ?? String(501010 + idx * 1000),
      label,
    }));
  }, [lov]);

  const lineTotal = calculateBudgetItemTotal(value.quantity, value.noOfDays, value.unitCost);

  const handleBudgetTypeChange = (nextType: string) => {
    onClearError('budgetType');
    onClearError('description');
    onClearError('form');
    onChange((prev) => ({
      ...prev,
      budgetType: nextType,
      ...(allowAutoSuggestBudgetId && !budgetIdTouched
        ? {
            budgetId: suggestNextBudgetId(existingBudgetIds, nextType),
          }
        : {}),
    }));
  };

  const handleGlCategoryChange = (nextCategory: string) => {
    onClearError('form');
    if (!nextCategory) {
      onChange((prev) => ({ ...prev, glCategory: '', glNumber: '' }));
      return;
    }
    const matched = glAccountOptions.find((opt) => opt.label === nextCategory);
    onChange((prev) => ({
      ...prev,
      glCategory: nextCategory,
      glNumber: matched ? matched.code : prev.glNumber,
    }));
  };

  const handleGlNumberChange = (nextNumber: string) => {
    onClearError('form');
    if (!nextNumber) {
      onChange((prev) => ({ ...prev, glNumber: '', glCategory: '' }));
      return;
    }
    const matched = glAccountOptions.find((opt) => opt.code === nextNumber);
    onChange((prev) => ({
      ...prev,
      glNumber: nextNumber,
      glCategory: matched ? matched.label : prev.glCategory,
    }));
  };

  const handleSelectCatalog = (code: string) => {
    onSelectCatalogCode?.(code);
    if (!code) return;
    const selected = lineItemCatalog.find((item) => item.code === code);
    if (!selected) return;

    onClearError('description');
    onClearError('budgetType');
    onClearError('form');

    const attrs = selected.attrs ?? {};
    const nextBudgetType = String(attrs.budget_type || value.budgetType || 'Initial Budget');
    const rawUnitCost = attrs.unit_cost;
    const nextUnitCost =
      typeof rawUnitCost === 'number'
        ? rawUnitCost
        : Number.isFinite(Number(rawUnitCost))
          ? Number(rawUnitCost)
          : 0;

    onChange((prev) => ({
      ...prev,
      description: selected.label,
      budgetType: nextBudgetType,
      ...(allowAutoSuggestBudgetId && !budgetIdTouched
        ? { budgetId: suggestNextBudgetId(existingBudgetIds, nextBudgetType) }
        : {}),
      uom: String(attrs.uom ?? prev.uom),
      unitCost: nextUnitCost,
      glNumber: String(attrs.gl_number ?? ''),
      glCategory: String(attrs.gl_category ?? ''),
      forms: String(attrs.forms ?? ''),
      remarks: String(attrs.remarks ?? ''),
    }));
  };

  const hasSavedBudgetType =
    !value.budgetType || budgetTypeOptions.some((opt) => opt.label === value.budgetType);
  const hasSavedForms = !value.forms || formsOptions.some((opt) => opt.code === value.forms);
  const hasSavedUom = !value.uom || uomOptions.some((opt) => opt.code === value.uom);
  const hasSavedGlCategory =
    !value.glCategory || glAccountOptions.some((opt) => opt.label === value.glCategory);
  const hasSavedGlNumber =
    !value.glNumber || glAccountOptions.some((opt) => opt.code === value.glNumber);

  return (
    <div className="space-y-3">
      {showCatalogPicker && (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-catalog`} className="text-xs font-semibold">
            Line Item Catalog
          </Label>
          <Select
            id={`${idPrefix}-catalog`}
            value={selectedCatalogCode}
            onChange={(e) => handleSelectCatalog(e.target.value)}
            className="h-9 text-sm"
          >
            <option value="">— Create new line item —</option>
            {lineItemCatalog.map((item) => {
              const forms = String(item.attrs?.forms ?? '').trim();
              const uom = String(item.attrs?.uom ?? '').trim();
              const cost = Number(item.attrs?.unit_cost ?? 0);
              const details = [
                forms,
                cost > 0 ? `₱${formatCurrency(cost)}${uom ? ` / ${uom}` : ''}` : uom,
              ]
                .filter(Boolean)
                .join(' · ');
              const normCatalogLabel = normalizePinItemKeyPart(item.label);
              const matches = existingItems.filter(
                (row) => normalizePinItemKeyPart(row.description) === normCatalogLabel,
              );
              const addedBadge =
                matches.length > 0
                  ? ` · ✓ Added (${matches.map((m) => m.budgetId).join(', ')})`
                  : '';
              return (
                <option key={item.id} value={item.code}>
                  {details
                    ? `${item.label} (${details})${addedBadge}`
                    : `${item.label}${addedBadge}`}
                </option>
              );
            })}
          </Select>
        </div>
      )}

      {/* Row 1: Description */}
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-description`} className="text-xs font-semibold">
          Items / Description <span className="text-red-500">*</span>
        </Label>
        <Input
          id={`${idPrefix}-description`}
          autoFocus={autoFocusDescription}
          value={value.description}
          aria-invalid={Boolean(errors.description)}
          onChange={(e) => {
            onClearError('description');
            onClearError('form');
            onChange((prev) => ({ ...prev, description: e.target.value }));
          }}
          placeholder="e.g. Vehicle - Commuter Van"
          className={cn('h-9 text-sm', inputErrorClass(errors.description))}
          required
        />
        <FieldError message={errors.description} />
      </div>

      {/* Row 2: Budget Type (LOV), Budget ID (Text), FORMS (LOV) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-budget-type`} className="text-xs font-semibold">
            Budget Type <span className="text-red-500">*</span>
          </Label>
          <Select
            id={`${idPrefix}-budget-type`}
            value={value.budgetType}
            aria-invalid={Boolean(errors.budgetType)}
            onChange={(e) => handleBudgetTypeChange(e.target.value)}
            className={cn('h-9 text-sm', inputErrorClass(errors.budgetType))}
          >
            <option value="">Select type</option>
            {!hasSavedBudgetType && <option value={value.budgetType}>{value.budgetType}</option>}
            {budgetTypeOptions.map((opt) => (
              <option key={opt.code} value={opt.label}>
                {opt.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.budgetType} />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-budget-id`} className="text-xs font-semibold">
            Budget ID <span className="text-red-500">*</span>
          </Label>
          <Input
            id={`${idPrefix}-budget-id`}
            value={value.budgetId}
            aria-invalid={Boolean(errors.budgetId)}
            onChange={(e) => {
              onBudgetIdTouched();
              onClearError('budgetId');
              onClearError('form');
              onChange((prev) => ({ ...prev, budgetId: e.target.value }));
            }}
            placeholder="BUDGET01"
            className={cn('h-9 text-sm font-mono', inputErrorClass(errors.budgetId))}
            required
          />
          <FieldError message={errors.budgetId} />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-forms`} className="text-xs font-semibold">
            FORMS
          </Label>
          <Select
            id={`${idPrefix}-forms`}
            value={value.forms}
            onChange={(e) => {
              onClearError('description');
              onClearError('form');
              onChange((prev) => ({ ...prev, forms: e.target.value }));
            }}
            className="h-9 text-sm font-mono"
          >
            <option value="">None</option>
            {!hasSavedForms && <option value={value.forms}>{value.forms}</option>}
            {formsOptions.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Row 3: Quantity, UOM (LOV), No. of Days, Unit Cost + Live Total */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-quantity`} className="text-xs font-semibold">
              Quantity <span className="text-red-500">*</span>
            </Label>
            <Input
              id={`${idPrefix}-quantity`}
              type="number"
              step="any"
              min={0}
              value={value.quantity}
              aria-invalid={Boolean(errors.quantity)}
              onChange={(e) => {
                onClearError('quantity');
                onClearError('form');
                onChange((prev) => ({ ...prev, quantity: Number(e.target.value || 0) }));
              }}
              className={cn('h-9 text-sm font-mono', inputErrorClass(errors.quantity))}
              required
            />
            <FieldError message={errors.quantity} />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-uom`} className="text-xs font-semibold">
              UOM
            </Label>
            <Select
              id={`${idPrefix}-uom`}
              value={value.uom}
              onChange={(e) => onChange((prev) => ({ ...prev, uom: e.target.value }))}
              className="h-9 text-sm"
            >
              <option value="">Select UOM</option>
              {!hasSavedUom && <option value={value.uom}>{value.uom}</option>}
              {uomOptions.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-days`} className="text-xs font-semibold">
              No. of Days <span className="text-red-500">*</span>
            </Label>
            <Input
              id={`${idPrefix}-days`}
              type="number"
              step="any"
              min={0}
              value={value.noOfDays}
              aria-invalid={Boolean(errors.noOfDays)}
              onChange={(e) => {
                onClearError('noOfDays');
                onClearError('form');
                onChange((prev) => ({ ...prev, noOfDays: Number(e.target.value || 0) }));
              }}
              className={cn('h-9 text-sm font-mono', inputErrorClass(errors.noOfDays))}
              required
            />
            <FieldError message={errors.noOfDays} />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-unit-cost`} className="text-xs font-semibold">
              Unit Cost <span className="text-red-500">*</span>
            </Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                ₱
              </span>
              <Input
                id={`${idPrefix}-unit-cost`}
                type="number"
                step="any"
                value={value.unitCost}
                onChange={(e) => {
                  onClearError('form');
                  onChange((prev) => ({ ...prev, unitCost: Number(e.target.value || 0) }));
                }}
                className="h-9 pl-6 text-sm font-mono"
                required
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs">
          <span>
            Line Total:{' '}
            <strong className="font-mono font-bold text-primary">
              ₱{formatCurrency(lineTotal)}
            </strong>
          </span>
          {projectedPinTotal !== undefined && (
            <span className="text-muted-foreground">
              PIN Total:{' '}
              <strong className="font-mono font-bold text-foreground">
                ₱{formatCurrency(projectedPinTotal)}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Row 4: GL Category (LOV), GL Number (LOV auto-synced), Remarks */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-gl-category`} className="text-xs font-semibold">
            GL Category
          </Label>
          <Select
            id={`${idPrefix}-gl-category`}
            value={value.glCategory}
            onChange={(e) => handleGlCategoryChange(e.target.value)}
            className="h-9 text-sm"
          >
            <option value="">Select category</option>
            {!hasSavedGlCategory && <option value={value.glCategory}>{value.glCategory}</option>}
            {glAccountOptions.map((opt) => (
              <option key={opt.code} value={opt.label}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-gl-number`} className="text-xs font-semibold">
            GL Number
          </Label>
          <Select
            id={`${idPrefix}-gl-number`}
            value={value.glNumber}
            onChange={(e) => handleGlNumberChange(e.target.value)}
            className="h-9 text-sm font-mono"
          >
            <option value="">Select GL no.</option>
            {!hasSavedGlNumber && <option value={value.glNumber}>{value.glNumber}</option>}
            {glAccountOptions.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.code} — {opt.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-remarks`} className="text-xs font-semibold">
            Remarks
          </Label>
          <Input
            id={`${idPrefix}-remarks`}
            value={value.remarks}
            onChange={(e) => onChange((prev) => ({ ...prev, remarks: e.target.value }))}
            placeholder="Optional remarks"
            className="h-9 text-sm"
          />
        </div>
      </div>

      {onSaveToCatalogChange && !selectedCatalogCode && lov && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none pt-0.5">
          <input
            id={`${idPrefix}-save-to-catalog`}
            type="checkbox"
            checked={saveToCatalog}
            onChange={(e) => onSaveToCatalogChange(e.target.checked)}
            className="rounded border-input text-primary"
          />
          <span>Save to Line Items catalog for reuse</span>
        </label>
      )}
    </div>
  );
}
