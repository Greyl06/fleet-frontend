import { describe, expect, it } from 'vitest';
import {
  calculateBudgetItemTotal,
  calculatePinTotalBudget,
  formatCurrency,
  suggestNextBudgetId,
} from '@/features/maintenance/pinUtils';

describe('PIN utility helpers', () => {
  it('calculates item total cost and pin total budget accurately', () => {
    expect(calculateBudgetItemTotal(12, 2, 6266.27)).toBe(150390.48);
    expect(calculateBudgetItemTotal(3, 2, 12500)).toBe(75000);
    expect(calculateBudgetItemTotal(2, 2, -2500)).toBe(-10000);

    expect(
      calculatePinTotalBudget([
        { totalCost: 150390.48 },
        { totalCost: 75000 },
        { totalCost: -10000 },
      ]),
    ).toBe(215390.48);
  });

  it('suggests sequential BUDGET and VAR IDs based on budget type', () => {
    expect(suggestNextBudgetId([], 'Initial Budget')).toBe('BUDGET01');
    expect(suggestNextBudgetId(['BUDGET01', 'BUDGET28'], 'Initial Budget')).toBe('BUDGET29');
    expect(suggestNextBudgetId(['BUDGET01', 'VAR01', 'VAR04'], 'Cost Reallocation')).toBe('VAR05');
    expect(suggestNextBudgetId([], 'Budget Addition')).toBe('VAR01');
  });

  it('formats currency with 2 decimals and thousand separators', () => {
    expect(formatCurrency(619306.52)).toBe('619,306.52');
    expect(formatCurrency(-10000)).toBe('-10,000.00');
    expect(formatCurrency(0)).toBe('0.00');
  });
});
