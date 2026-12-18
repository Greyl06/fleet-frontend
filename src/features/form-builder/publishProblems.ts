import type { FormField, FormSection } from './types';

export type PublishProblemTarget =
  | { kind: 'field'; fieldId: string }
  | { kind: 'section'; sectionId: string }
  | { kind: 'workflow' };

export interface PublishProblem {
  message: string;
  /** Where the builder can take the author to fix it; absent when it cannot be located. */
  target?: PublishProblemTarget;
}

const FIELD_REFERENCE = /\bfield(?: key)? "([^"]+)"/i;
const SECTION_REFERENCE = /^Section "([^"]+)"/;
const WORKFLOW_PROBLEM = /^(Workflow|Stage)\b/;

/**
 * Attaches a location to each validation message so the publish panel can open the right
 * field, section or tab. Messages name fields by label or key; when a name matches more than
 * one field the problem is listed without a link rather than pointing at the wrong one.
 * Line-item (row) fields resolve to their repeater, which is what the canvas can select.
 */
export function describePublishProblems(
  messages: string[],
  sections: FormSection[],
): PublishProblem[] {
  const rootFieldIdsByName = new Map<string, Set<string>>();
  const remember = (name: string | undefined, rootId: string) => {
    if (!name) return;
    const ids = rootFieldIdsByName.get(name) ?? new Set<string>();
    ids.add(rootId);
    rootFieldIdsByName.set(name, ids);
  };
  const visit = (field: FormField, rootId: string) => {
    remember(field.label, rootId);
    remember(field.key, rootId);
    (field.rowFields ?? []).forEach((row) => visit(row, rootId));
  };
  sections.forEach((section) => section.fields.forEach((field) => visit(field, field.id)));

  return messages.map((message) => {
    if (WORKFLOW_PROBLEM.test(message)) return { message, target: { kind: 'workflow' } };
    const fieldName = FIELD_REFERENCE.exec(message)?.[1];
    if (fieldName) {
      const ids = rootFieldIdsByName.get(fieldName);
      return ids?.size === 1
        ? { message, target: { kind: 'field', fieldId: [...ids][0] } }
        : { message };
    }
    const sectionTitle = SECTION_REFERENCE.exec(message)?.[1];
    if (sectionTitle) {
      const matches = sections.filter((section) => section.title === sectionTitle);
      return matches.length === 1
        ? { message, target: { kind: 'section', sectionId: matches[0].id } }
        : { message };
    }
    return { message };
  });
}
