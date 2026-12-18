import type { PinBudgetItem, PinBudgetItemFormData } from './pinTypes';
import { csvCell, parseCsvRecords } from '@/lib/csv';

export interface PinBudgetCsvError {
  row: number;
  message: string;
}

export interface PinBudgetCsvResult {
  rows: PinBudgetItemFormData[];
  errors: PinBudgetCsvError[];
}

export function serializePinBudgetCsv(
  items: Array<
    Pick<
      PinBudgetItem,
      | 'budgetId'
      | 'budgetType'
      | 'description'
      | 'quantity'
      | 'uom'
      | 'noOfDays'
      | 'unitCost'
      | 'totalCost'
      | 'remarks'
      | 'glNumber'
      | 'glCategory'
      | 'forms'
    >
  >,
): string {
  const headers = [
    'budget_id',
    'budget_type',
    'description',
    'quantity',
    'uom',
    'no_of_days',
    'unit_cost',
    'total_cost',
    'remarks',
    'gl_number',
    'gl_category',
    'forms',
  ];
  const rows = items.map((item) => [
    item.budgetId,
    item.budgetType,
    item.description,
    item.quantity,
    item.uom,
    item.noOfDays,
    item.unitCost,
    item.totalCost,
    item.remarks,
    item.glNumber,
    item.glCategory,
    item.forms,
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

type CanonicalColumn =
  | 'budgetId'
  | 'budgetType'
  | 'description'
  | 'quantity'
  | 'uom'
  | 'noOfDays'
  | 'unitCost'
  | 'totalCost'
  | 'remarks'
  | 'glNumber'
  | 'glCategory'
  | 'forms';

const HEADER_ALIASES: Record<string, CanonicalColumn> = {
  budget_id: 'budgetId',
  'budget id': 'budgetId',
  budget_type: 'budgetType',
  'budget type': 'budgetType',
  description: 'description',
  'items/description': 'description',
  'items / description': 'description',
  item: 'description',
  quantity: 'quantity',
  qty: 'quantity',
  uom: 'uom',
  no_of_days: 'noOfDays',
  'no. of days': 'noOfDays',
  'no of days': 'noOfDays',
  days: 'noOfDays',
  unit_cost: 'unitCost',
  'unit cost': 'unitCost',
  total_cost: 'totalCost',
  'total cost': 'totalCost',
  remarks: 'remarks',
  gl_number: 'glNumber',
  'gl number': 'glNumber',
  gl_category: 'glCategory',
  'gl category': 'glCategory',
  forms: 'forms',
  form: 'forms',
};

const REQUIRED_COLUMNS: CanonicalColumn[] = [
  'budgetId',
  'budgetType',
  'description',
  'quantity',
  'noOfDays',
  'unitCost',
];

function parseFormattedNumber(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-') return 0;
  let negative = false;
  let cleaned = trimmed;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1);
  }
  cleaned = cleaned.replace(/[₱$,\s]/g, '');
  if (cleaned === '' || cleaned === '-') return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric value "${raw}".`);
  }
  return negative ? -Math.abs(parsed) : parsed;
}

export function parsePinBudgetCsv(csv: string): PinBudgetCsvResult {
  let records: string[][];
  try {
    records = parseCsvRecords(csv);
  } catch (error) {
    return {
      rows: [],
      errors: [{ row: 1, message: error instanceof Error ? error.message : 'Invalid CSV.' }],
    };
  }

  const [header, ...data] = records;
  if (!header) return { rows: [], errors: [{ row: 1, message: 'CSV is empty.' }] };

  const errors: PinBudgetCsvError[] = [];
  const columnMap = new Map<CanonicalColumn, number>();

  header.forEach((rawColumn, index) => {
    const normalized = rawColumn.trim().toLowerCase().replace(/\s+/g, ' ');
    const mapped = HEADER_ALIASES[normalized];
    if (!mapped) {
      errors.push({ row: 1, message: `Unknown CSV column "${rawColumn.trim()}".` });
      return;
    }
    if (columnMap.has(mapped)) {
      errors.push({ row: 1, message: `Duplicate CSV column "${rawColumn.trim()}".` });
      return;
    }
    columnMap.set(mapped, index);
  });

  for (const requiredCol of REQUIRED_COLUMNS) {
    if (!columnMap.has(requiredCol)) {
      errors.push({ row: 1, message: `CSV is missing required column "${requiredCol}".` });
    }
  }

  if (errors.length > 0) return { rows: [], errors };
  if (data.length === 0) {
    return { rows: [], errors: [{ row: 1, message: 'CSV contains no data rows.' }] };
  }

  const rows: PinBudgetItemFormData[] = [];
  const seenBudgetIds = new Set<string>();
  const seenLineItemKeys = new Map<string, string>();

  const normalizeKeyPart = (value: string): string =>
    value.trim().replace(/\s+/g, ' ').toLowerCase();

  const cell = (cells: string[], col: CanonicalColumn): string => {
    const idx = columnMap.get(col);
    return idx === undefined ? '' : (cells[idx] ?? '').trim();
  };

  data.forEach((cells, index) => {
    const rowNumber = index + 2;
    if (cells.length !== header.length) {
      errors.push({ row: rowNumber, message: 'Column count does not match the header.' });
      return;
    }

    const budgetId = cell(cells, 'budgetId');
    const budgetType = cell(cells, 'budgetType');
    const description = cell(cells, 'description');
    const forms = cell(cells, 'forms');
    if (!budgetId || !budgetType || !description) {
      errors.push({
        row: rowNumber,
        message: 'Budget ID, Budget Type, and Items/Description are required.',
      });
      return;
    }

    const dedupKey = budgetId.toLowerCase();
    if (seenBudgetIds.has(dedupKey)) {
      errors.push({ row: rowNumber, message: `Duplicate Budget ID "${budgetId}" in CSV.` });
      return;
    }
    seenBudgetIds.add(dedupKey);

    const lineItemKey = [
      normalizeKeyPart(description),
      normalizeKeyPart(budgetType),
      normalizeKeyPart(forms),
    ].join('|');
    const conflictBudgetId = seenLineItemKeys.get(lineItemKey);
    if (conflictBudgetId !== undefined) {
      const formsSuffix = forms ? ` (${forms})` : '';
      errors.push({
        row: rowNumber,
        message: `"${description}" is already added under ${budgetType}${formsSuffix} as ${conflictBudgetId}.`,
      });
      return;
    }
    seenLineItemKeys.set(lineItemKey, budgetId);

    try {
      const quantity = parseFormattedNumber(cell(cells, 'quantity'));
      const noOfDays = parseFormattedNumber(cell(cells, 'noOfDays'));
      const unitCost = parseFormattedNumber(cell(cells, 'unitCost'));

      if (quantity < 0) {
        errors.push({ row: rowNumber, message: 'Quantity must be 0 or greater.' });
        return;
      }
      if (noOfDays < 0) {
        errors.push({ row: rowNumber, message: 'No. of Days must be 0 or greater.' });
        return;
      }

      rows.push({
        budgetId,
        budgetType,
        description,
        quantity,
        uom: cell(cells, 'uom'),
        noOfDays,
        unitCost,
        remarks: cell(cells, 'remarks'),
        glNumber: cell(cells, 'glNumber'),
        glCategory: cell(cells, 'glCategory'),
        forms,
      });
    } catch (error) {
      errors.push({
        row: rowNumber,
        message: error instanceof Error ? error.message : 'Invalid numeric field.',
      });
    }
  });

  return { rows: errors.length === 0 ? rows : [], errors };
}
