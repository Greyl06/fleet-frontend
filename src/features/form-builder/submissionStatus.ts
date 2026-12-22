import { TONE_SOFT, type Tone } from '@/lib/tones';

/**
 * One presentation for submission statuses, shared by the register, the
 * detail view and the print view so the same status always looks the same.
 */

export function displayStatus(value: string | undefined): string {
  if (!value) return '—';
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export type StatusTone = Tone | 'returned';

/**
 * Tone for a status category (when the workflow supplies one) or, failing that, a status/stage
 * name. "Returned" gets its own tone: the requester must act, so it must not read as Pending.
 */
export function getStatusTone(status: string, statusCategory?: string): StatusTone {
  const category = (statusCategory || '').toLowerCase();
  const s = category || (status || '').toLowerCase();
  if (s.includes('returned')) return 'returned';
  if (s.includes('approved') || s.includes('completed') || s.includes('fulfilled')) {
    return 'success';
  }
  if (
    s.includes('dispatched') ||
    s.includes('in_transit') ||
    s.includes('in_progress') ||
    s.includes('active')
  ) {
    return 'info';
  }
  if (
    s.includes('review') ||
    s.includes('pending') ||
    s.includes('submitted') ||
    s.includes('endorsement')
  ) {
    return 'warning';
  }
  if (s.includes('reject') || s.includes('cancelled') || s.includes('declined')) return 'danger';
  return 'neutral';
}

/** Badge classes for a status or stage name. Colours come from design tokens (AA in both themes). */
export function getStatusBadgeStyle(status: string, statusCategory?: string): string {
  const tone = getStatusTone(status, statusCategory);
  if (tone === 'returned') {
    // Categorical hue kept distinct from the warning tone used by Pending.
    return 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30';
  }
  return TONE_SOFT[tone];
}

export function displayResponsibility(submission: {
  currentAssignee?: { name: string; role: string } | null;
  currentResponsibleRoles?: string[];
}): string {
  if (submission.currentAssignee)
    return `${submission.currentAssignee.name} (${displayStatus(submission.currentAssignee.role)})`;
  if (submission.currentResponsibleRoles?.length)
    return `${submission.currentResponsibleRoles.map(displayStatus).join(', ')} queue`;
  return 'Unassigned';
}
