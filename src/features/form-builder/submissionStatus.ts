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

/** Badge classes for a status or stage name. "Returned" stands apart: the requester must act. */
export function getStatusBadgeStyle(status: string): string {
  const s = (status || '').toLowerCase();
  if (s.includes('returned')) {
    return 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30';
  }
  if (s.includes('approved') || s.includes('completed') || s.includes('fulfilled')) {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25';
  }
  if (
    s.includes('dispatched') ||
    s.includes('in_transit') ||
    s.includes('in_progress') ||
    s.includes('active')
  ) {
    return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/25';
  }
  if (
    s.includes('review') ||
    s.includes('pending') ||
    s.includes('submitted') ||
    s.includes('endorsement')
  ) {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25';
  }
  if (s.includes('reject') || s.includes('cancelled') || s.includes('declined')) {
    return 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25';
  }
  if (s.includes('draft')) {
    return 'bg-slate-500/10 text-slate-700 dark:text-slate-400 border-slate-500/25';
  }
  return 'bg-muted text-muted-foreground border-border';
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
