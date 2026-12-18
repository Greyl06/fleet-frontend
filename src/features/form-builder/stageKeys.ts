import type { FormWorkflow } from './types';

/** "Finance Review" -> "finance_review". */
export function slugifyStageKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Placeholder key given by "Add Stage" before the stage has a real name. */
export function isPlaceholderStageKey(id: string): boolean {
  return /^stage_\d+$/.test(id);
}

/** Slug of `label`, suffixed (_2, _3, …) to stay unique among the other stages. */
export function uniqueStageKey(label: string, takenIds: Iterable<string>): string {
  const base = slugifyStageKey(label) || 'stage';
  const taken = new Set(takenIds);
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

/** Workflow patch that renames a stage key and re-points every reference to it. */
export function renameStageReferences(
  workflow: FormWorkflow,
  oldId: string,
  nextId: string,
): Pick<FormWorkflow, 'stages' | 'initialStage' | 'transitions' | 'cutoff'> {
  return {
    stages: workflow.stages.map((stage) => (stage.id === oldId ? { ...stage, id: nextId } : stage)),
    initialStage: workflow.initialStage === oldId ? nextId : workflow.initialStage,
    transitions: workflow.transitions.map((item) => ({
      ...item,
      from: item.from === oldId ? nextId : item.from,
      to: item.to === oldId ? nextId : item.to,
    })),
    cutoff:
      workflow.cutoff.exceptionStage === oldId
        ? { ...workflow.cutoff, exceptionStage: nextId }
        : workflow.cutoff,
  };
}
