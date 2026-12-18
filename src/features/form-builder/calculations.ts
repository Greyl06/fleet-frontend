import type { FormDefinition, FormField, FormValues } from './types';

export type CalculationOperation = 'sum' | 'multiply' | 'subtract';

function toNumeric(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function roundTwoDecimals(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
}

export function computeCalculatedFieldValue(
  operation: CalculationOperation,
  sourceFields: string[],
  values: Record<string, unknown>,
): number {
  if (sourceFields.length === 0) return 0;
  const operands = sourceFields.map((key) => toNumeric(values[key]));
  if (operation === 'multiply') {
    return roundTwoDecimals(operands.reduce((acc, num) => acc * num, 1));
  }
  if (operation === 'subtract') {
    const [first, ...rest] = operands;
    return roundTwoDecimals(rest.reduce((acc, num) => acc - num, first));
  }
  return roundTwoDecimals(operands.reduce((acc, num) => acc + num, 0));
}

function applyFieldsCalculation(
  fields: FormField[],
  values: FormValues,
  rootValues: FormValues,
): FormValues {
  const next: FormValues = { ...values };
  for (const field of fields) {
    if (field.type === 'repeater' && Array.isArray(next[field.key]) && field.rowFields?.length) {
      next[field.key] = (next[field.key] as FormValues[]).map((row) =>
        applyFieldsCalculation(field.rowFields ?? [], row, { ...rootValues, ...next }),
      );
      continue;
    }
    if (
      field.type === 'number' &&
      field.calculation &&
      Array.isArray(field.calculation.sourceFields) &&
      field.calculation.sourceFields.length > 0
    ) {
      next[field.key] = computeCalculatedFieldValue(
        field.calculation.operation,
        field.calculation.sourceFields,
        { ...rootValues, ...next },
      );
    }
  }
  return next;
}

export function applyCalculatedFields(definition: FormDefinition, values: FormValues): FormValues {
  let next: FormValues = { ...values };
  for (const section of definition.sections) {
    next = applyFieldsCalculation(section.fields, next, next);
  }
  return next;
}
