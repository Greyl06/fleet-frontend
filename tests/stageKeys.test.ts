import { describe, expect, it } from 'vitest';
import {
  isPlaceholderStageKey,
  renameStageReferences,
  slugifyStageKey,
  uniqueStageKey,
} from '../src/features/form-builder/stageKeys';
import type { FormWorkflow } from '../src/features/form-builder/types';

const workflow: FormWorkflow = {
  initialStage: 'stage_1',
  stages: [
    { id: 'stage_1', label: 'New Stage', statusCategory: 'in_review' },
    { id: 'approved', label: 'Approved', statusCategory: 'approved' },
  ],
  transitions: [{ from: 'stage_1', to: 'approved', roles: ['approver'] }],
  cutoff: {
    time: '16:00',
    timezone: 'Asia/Manila',
    latePolicy: 'flag_and_exception_approval',
    exceptionStage: 'stage_1',
  },
};

describe('stage keys', () => {
  it('slugifies labels and stays unique', () => {
    expect(slugifyStageKey('  Finance Review! ')).toBe('finance_review');
    expect(uniqueStageKey('Approved', ['approved', 'approved_2'])).toBe('approved_3');
    expect(uniqueStageKey('!!!', [])).toBe('stage');
    expect(isPlaceholderStageKey('stage_1712345678')).toBe(true);
    expect(isPlaceholderStageKey('submitted')).toBe(false);
  });

  it('re-points initial stage, transitions and cutoff exception stage on rename', () => {
    const patch = renameStageReferences(workflow, 'stage_1', 'finance_review');
    expect(patch.stages[0].id).toBe('finance_review');
    expect(patch.initialStage).toBe('finance_review');
    expect(patch.transitions[0]).toMatchObject({ from: 'finance_review', to: 'approved' });
    expect(patch.cutoff.exceptionStage).toBe('finance_review');
  });
});
