import { scrollBehavior } from '@/lib/motion';

/** Field wrappers in FormRenderer carry these attributes so errors can be located in the DOM. */
export const FIELD_PATH_ATTRIBUTE = 'data-field-path';
export const FIELD_INVALID_ATTRIBUTE = 'data-field-invalid';

const FOCUSABLE =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Repeater cells share a field key across rows, so their DOM ids come from the value path. */
export function fieldDomId(path: string, fieldKey: string): string {
  return path === fieldKey ? fieldKey : path.replace(/[^A-Za-z0-9_-]/g, '_');
}

function focusWithin(wrapper: HTMLElement): void {
  const target = wrapper.querySelector<HTMLElement>(FOCUSABLE) ?? wrapper;
  if (typeof wrapper.scrollIntoView === 'function') {
    wrapper.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  }
  target.focus({ preventScroll: true });
}

/** Moves focus to the first control of the field rendered for `path`. False when it is not on screen. */
export function focusFieldByPath(root: ParentNode | null, path: string): boolean {
  if (!root) return false;
  const escaped = path.replace(/["\\]/g, '\\$&');
  const wrapper = root.querySelector<HTMLElement>(`[${FIELD_PATH_ATTRIBUTE}="${escaped}"]`);
  if (!wrapper) return false;
  focusWithin(wrapper);
  return true;
}
