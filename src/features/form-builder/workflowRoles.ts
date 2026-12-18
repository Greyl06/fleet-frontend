/** Canonical workflow role groups (mirror of the backend's WORKFLOW_ROLE_GROUPS). */
export const WORKFLOW_ROLES = [
  'department_requester',
  'approver',
  'executive_approver',
  'finance',
  'fleet_team',
  'procurement',
  'admin',
];

export const WORKFLOW_ROLE_LABELS: Record<string, string> = {
  department_requester: 'Department Requester',
  approver: 'BU / Dept Head (Approver)',
  executive_approver: 'Chief Executive (CE)',
  finance: 'CFO / Finance',
  fleet_team: 'Fleet & Logistics',
  procurement: 'Procurement (3PL)',
  admin: 'System Administrator',
};
