import type { FormValues } from './types';

/**
 * Unsent form answers kept in this browser tab only (sessionStorage), so a reload or a wrong
 * click does not lose a half-filled request. Callers include the user id in the key.
 */
const PREFIX = 'fleet:form-draft:';

export interface StoredFormDraft {
  savedAt: string;
  values: FormValues;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readFormDraft(key: string): StoredFormDraft | null {
  try {
    const raw = storage()?.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as StoredFormDraft).savedAt !== 'string' ||
      typeof (parsed as StoredFormDraft).values !== 'object' ||
      (parsed as StoredFormDraft).values === null ||
      Array.isArray((parsed as StoredFormDraft).values)
    ) {
      return null;
    }
    return parsed as StoredFormDraft;
  } catch {
    return null;
  }
}

/** Best effort: a full or blocked storage (large signatures, private mode) just skips the save. */
export function writeFormDraft(key: string, values: FormValues, now = new Date()): void {
  try {
    storage()?.setItem(
      PREFIX + key,
      JSON.stringify({ savedAt: now.toISOString(), values } satisfies StoredFormDraft),
    );
  } catch {
    // Ignore quota and access errors.
  }
}

export function clearFormDraft(key: string): void {
  try {
    storage()?.removeItem(PREFIX + key);
  } catch {
    // Ignore access errors.
  }
}
