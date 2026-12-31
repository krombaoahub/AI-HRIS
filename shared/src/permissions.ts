import { z } from 'zod';

export const RoleSchema = z.enum(['admin', 'hr', 'manager', 'employee']);
export type Role = z.infer<typeof RoleSchema>;

export const PermissionSchema = z.enum([
  'employees.manage',
  'employees.manageAdmins',
  'departments.manage',
  'holidays.manage',
  'locations.manage',
  'team.view',
  'company.view',
  'leave.decideTeam',
  'leave.decideAll',
  'leave.adjustBalances',
  'attendance.correct',
  'announcements.manageDepartment',
  'announcements.manageAll',
  'audit.view',
  'settings.manage',
]);
export type Permission = z.infer<typeof PermissionSchema>;

const MANAGER_PERMISSIONS: readonly Permission[] = [
  'team.view',
  'leave.decideTeam',
  'announcements.manageDepartment',
];

const HR_PERMISSIONS: readonly Permission[] = [
  ...MANAGER_PERMISSIONS,
  'employees.manage',
  'departments.manage',
  'holidays.manage',
  'locations.manage',
  'company.view',
  'leave.decideAll',
  'leave.adjustBalances',
  'attendance.correct',
  'announcements.manageAll',
];

/** The single permission matrix. Anything not listed here is open to every signed-in user. */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  employee: [],
  manager: MANAGER_PERMISSIONS,
  hr: HR_PERMISSIONS,
  admin: [...HR_PERMISSIONS, 'employees.manageAdmins', 'audit.view', 'settings.manage'],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Whether an actor may edit, deactivate, reactivate or reset an employee who has `targetRole`. */
export function canManageRole(actorRole: Role, targetRole: Role): boolean {
  return can(actorRole, targetRole === 'admin' ? 'employees.manageAdmins' : 'employees.manage');
}

/** Roles the actor may give to someone else, in display order. */
export function assignableRoles(actorRole: Role): Role[] {
  return RoleSchema.options.filter((role) => canManageRole(actorRole, role));
}

/** Roles that may be somebody's direct manager. */
export function canHaveReports(role: Role): boolean {
  return can(role, 'team.view');
}

export const ScopeSchema = z.enum(['mine', 'team', 'company']);
export type Scope = z.infer<typeof ScopeSchema>;

/** Leave and attendance lists. `team` is the viewer's direct reports. */
export function recordScopesFor(role: Role): Scope[] {
  if (can(role, 'company.view')) return ['mine', 'team', 'company'];
  return can(role, 'team.view') ? ['mine', 'team'] : ['mine'];
}

/** Calendar. `team` is own department plus direct reports, so every role has it (redacted). */
export function calendarScopesFor(role: Role): Scope[] {
  return can(role, 'company.view') ? ['mine', 'team', 'company'] : ['mine', 'team'];
}

export function defaultCalendarScope(role: Role): Scope {
  return can(role, 'company.view') ? 'company' : 'team';
}
