import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatKm, formatPeso } from '../src/lib/format';
import { getStatusBadgeStyle } from '../src/features/form-builder/submissionStatus';

describe('shared formatting (F19)', () => {
  it('formats pesos the same way everywhere', () => {
    expect(formatPeso(18500)).toBe('₱18,500');
    expect(formatPeso(18500.5, { cents: true })).toBe('₱18,500.50');
    expect(formatPeso(undefined)).toBe('—');
  });

  it('formats distances and Manila dates', () => {
    expect(formatKm(12345)).toBe('12,345 km');
    // 20:30 UTC on the 17th is already the 18th in Manila.
    expect(formatDate('2026-12-17T20:30:00Z')).toBe('Dec 18, 2026');
    expect(formatDateTime('2026-12-18T08:05:00Z')).toContain('4:05');
    expect(formatDate('not a date')).toBe('—');
  });
});

describe('status presentation (F14)', () => {
  it('gives Returned its own colour, distinct from Pending', () => {
    expect(getStatusBadgeStyle('returned')).not.toBe(getStatusBadgeStyle('pending'));
    expect(getStatusBadgeStyle('returned')).toContain('violet');
  });
});
