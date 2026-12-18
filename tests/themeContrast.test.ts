import { describe, expect, it } from 'vitest';
import { contrastRatio, findContrastIssues, formatRatio } from '../src/features/theme/contrast';
import { DEFAULT_DARK_VARS, DEFAULT_LIGHT_VARS } from '../src/features/theme/ThemeContext';
import type { ContrastColors } from '../src/features/theme/contrast';

describe('theme contrast', () => {
  it('computes WCAG ratios', () => {
    expect(contrastRatio({ h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 100 })).toBeCloseTo(21, 5);
    expect(contrastRatio({ h: 0, s: 0, l: 50 }, { h: 0, s: 0, l: 50 })).toBeCloseTo(1, 5);
    // #767676 on white is the classic 4.54:1 boundary colour.
    expect(contrastRatio({ h: 0, s: 0, l: 46.3 }, { h: 0, s: 0, l: 100 })).toBeGreaterThan(4.5);
    expect(formatRatio(4.49)).toBe('4.4:1');
  });

  it('passes for the shipped light and dark themes', () => {
    expect(findContrastIssues(DEFAULT_DARK_VARS as unknown as ContrastColors)).toEqual([]);
    expect(findContrastIssues(DEFAULT_LIGHT_VARS as unknown as ContrastColors)).toEqual([]);
  });

  it('flags a pale primary button, worst pair first', () => {
    const issues = findContrastIssues({
      ...(DEFAULT_LIGHT_VARS as unknown as ContrastColors),
      primary: { h: 45, s: 90, l: 60 },
      primaryForeground: { h: 0, s: 0, l: 100 },
      mutedForeground: { h: 215, s: 20, l: 62 },
    });
    expect(issues.map((i) => i.label)[0]).toBe('Primary text on primary accent');
    expect(issues.every((i) => i.ratio < 4.5)).toBe(true);
    expect(issues.length).toBeGreaterThan(1);
  });
});
