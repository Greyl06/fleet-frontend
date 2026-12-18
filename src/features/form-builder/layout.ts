import type { FormEvaluation } from './rules';
import type { FormDefinition, FormField, FormLayout, FormLayoutMode, FormSection } from './types';

export const FORM_LAYOUT_MODES: FormLayoutMode[] = ['single_page', 'wizard', 'tabs', 'accordion'];
export const MAX_STEP_NAME_LENGTH = 60;

export interface LayoutPreset {
  id: FormLayoutMode;
  label: string;
  tagline: string;
  description: string;
  layout: FormLayout;
}

/** Template catalogue shown in the Form Builder "Form Design" tab. */
export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: 'wizard',
    label: 'Guided Wizard',
    tagline: 'Recommended for requests',
    description:
      'One step at a time with a progress stepper, Back / Next buttons, per-step validation and a final review before submitting.',
    layout: { mode: 'wizard', showReviewStep: true, showProgress: true },
  },
  {
    id: 'tabs',
    label: 'Tabbed Form',
    tagline: 'Jump between parts freely',
    description:
      'Each step becomes a tab. Users can move around in any order; tabs with missing answers are flagged.',
    layout: { mode: 'tabs' },
  },
  {
    id: 'accordion',
    label: 'Accordion Checklist',
    tagline: 'Compact, one panel open',
    description:
      'Collapsible panels with a completion check on each header. Good for short forms on mobile.',
    layout: { mode: 'accordion' },
  },
  {
    id: 'single_page',
    label: 'Classic Single Page',
    tagline: 'Everything on one page',
    description: 'All sections stacked as cards on one scrolling page (the original layout).',
    layout: { mode: 'single_page' },
  },
];

export function resolveLayout(definition: Pick<FormDefinition, 'layout'>): Required<FormLayout> {
  const mode =
    definition.layout && FORM_LAYOUT_MODES.includes(definition.layout.mode)
      ? definition.layout.mode
      : 'single_page';
  return {
    mode,
    showReviewStep: definition.layout?.showReviewStep ?? true,
    showProgress: definition.layout?.showProgress ?? true,
  };
}

export function sectionStepName(section: Pick<FormSection, 'step' | 'title'>): string {
  return section.step?.trim() || section.title.trim() || 'Untitled';
}

export function resolveRepeaterDisplay(field: Pick<FormField, 'repeaterDisplay'>) {
  return field.repeaterDisplay ?? 'table';
}

export interface FormStep {
  id: string;
  title: string;
  sections: FormSection[];
}

/** Whether a section has anything to show to the current user. */
export function isSectionRenderable(section: FormSection, evaluation: FormEvaluation): boolean {
  return (
    section.fields.length > 0 &&
    evaluation.sections[section.id]?.visible !== false &&
    section.fields.some((field) => evaluation.fields[field.key]?.visible)
  );
}

/**
 * Groups visible sections into steps by their step name, in the order each
 * group first appears. Steps with no visible sections are dropped.
 */
export function buildFormSteps(sections: FormSection[], evaluation: FormEvaluation): FormStep[] {
  const steps: FormStep[] = [];
  const byName = new Map<string, FormStep>();
  sections.forEach((section) => {
    if (!isSectionRenderable(section, evaluation)) return;
    const title = sectionStepName(section);
    const key = title.toLowerCase();
    let step = byName.get(key);
    if (!step) {
      step = { id: `step-${steps.length}-${key.replace(/[^a-z0-9]+/g, '-')}`, title, sections: [] };
      byName.set(key, step);
      steps.push(step);
    }
    step.sections.push(section);
  });
  return steps;
}

/** Returns the step names used in a definition, in first-appearance order (for datalists). */
export function listStepNames(sections: FormSection[]): string[] {
  const seen = new Map<string, string>();
  sections.forEach((section) => {
    const name = sectionStepName(section);
    if (!seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  });
  return [...seen.values()];
}

export function errorRootKey(path: string): string {
  return path.split(/[.[]/)[0];
}

/** Maps evaluation errors onto steps (by the root field key of each error path). */
export function errorsByStep(
  steps: FormStep[],
  errors: FormEvaluation['errors'],
): Array<Array<{ path: string; message: string }>> {
  const stepIndexByKey = new Map<string, number>();
  steps.forEach((step, index) =>
    step.sections.forEach((section) =>
      section.fields.forEach((field) => stepIndexByKey.set(field.key, index)),
    ),
  );
  const result = steps.map(() => [] as Array<{ path: string; message: string }>);
  errors.forEach((error) => {
    const index = stepIndexByKey.get(errorRootKey(error.path));
    if (index !== undefined) result[index].push(error);
  });
  return result;
}

export function validateLayoutConfig(definition: FormDefinition): string[] {
  const errors: string[] = [];
  if (definition.layout !== undefined) {
    if (
      typeof definition.layout !== 'object' ||
      definition.layout === null ||
      !FORM_LAYOUT_MODES.includes(definition.layout.mode)
    )
      errors.push('Form layout has an invalid template.');
  }
  definition.sections.forEach((section) => {
    if (
      section.step !== undefined &&
      (typeof section.step !== 'string' || section.step.length > MAX_STEP_NAME_LENGTH)
    )
      errors.push(
        `Section "${section.title}" step name must be at most ${MAX_STEP_NAME_LENGTH} characters.`,
      );
    section.fields.forEach((field) => {
      if (
        field.repeaterDisplay !== undefined &&
        !['table', 'cards'].includes(field.repeaterDisplay)
      )
        errors.push(`Field "${field.label}" has an invalid line-item display.`);
    });
  });
  return errors;
}
