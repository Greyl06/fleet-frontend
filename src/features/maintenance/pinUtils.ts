import type { PinBudgetItemFormData } from './pinTypes';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
}

export function calculateBudgetItemTotal(
  quantity: number,
  noOfDays: number,
  unitCost: number,
): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(noOfDays) || !Number.isFinite(unitCost)) {
    return 0;
  }
  return roundCurrency(quantity * noOfDays * unitCost);
}

export function calculatePinTotalBudget(items: Array<{ totalCost: number }>): number {
  const totalCents = items.reduce(
    (sum, item) => sum + Math.round(roundCurrency(item.totalCost) * 100),
    0,
  );
  const total = totalCents / 100;
  return Object.is(total, -0) || total === 0 ? 0 : total;
}

export function calculateDraftItemsTotal(
  items: Array<Pick<PinBudgetItemFormData, 'quantity' | 'noOfDays' | 'unitCost'>>,
): number {
  return calculatePinTotalBudget(
    items.map((item) => ({
      totalCost: calculateBudgetItemTotal(item.quantity, item.noOfDays, item.unitCost),
    })),
  );
}

export function suggestNextBudgetId(existingIds: string[], budgetType: string): string {
  const isInitial = !budgetType.trim() || budgetType.trim().toLowerCase() === 'initial budget';
  const prefix = isInitial ? 'BUDGET' : 'VAR';
  const pattern = isInitial ? /^BUDGET(\d+)$/i : /^VAR(\d+)$/i;

  let max = 0;
  for (const id of existingIds) {
    const match = id.trim().match(pattern);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > max) {
        max = parsed;
      }
    }
  }
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(roundCurrency(value));
}

export function emptyBudgetItemForm(
  existingIds: string[],
  budgetType = 'Initial Budget',
): PinBudgetItemFormData {
  return {
    budgetId: suggestNextBudgetId(existingIds, budgetType),
    budgetType,
    description: '',
    quantity: 1,
    uom: 'unit',
    noOfDays: 1,
    unitCost: 0,
    remarks: '',
    glNumber: '',
    glCategory: '',
    forms: '',
  };
}
