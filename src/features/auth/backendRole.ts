export function toBackendRole(role: string | undefined): string {
  switch (role) {
    case 'system_admin':
      return 'admin';
    case 'fleet_manager':
    case 'logistics_manager':
      return 'fleet_team';
    case 'finance_manager':
      return 'finance';
    case 'procurement_officer':
      return 'procurement';
    case 'department_requester':
    case 'driver':
    case 'approver':
    case 'executive_approver':
    case 'auditor':
      return role;
    case 'ce':
    case 'chief_executive':
      return 'executive_approver';
    default:
      return 'department_requester';
  }
}
