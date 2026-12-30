/* Viewer rules: who sees what and who may act (docs/ARCHITECTURE.md section 3). */
import {
  can,
  canUseAudience,
  isAddressedTo,
  type Permission,
  type Role,
  type Scope,
} from '@app/shared';
import type {
  AnnouncementRecord,
  Database,
  EmployeeRecord,
  LeaveRequestRecord,
} from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import type { AuthContext } from './context';

/**
 * The caller as stored right now. Inside `mutate` this re-checks that the
 * session still exists, the account is active and the right is still held.
 */
export function requireViewer(
  db: Readonly<Database>,
  auth: AuthContext,
  permission?: Permission,
): EmployeeRecord {
  const session = db.sessions.find((item) => item.tokenHash === auth.tokenHash);
  const viewer = db.employees.find((item) => item.id === auth.employeeId);
  if (!session || session.employeeId !== auth.employeeId || viewer?.status !== 'active') {
    throw new AppError('UNAUTHENTICATED');
  }
  if (permission && !can(viewer.role, permission)) throw new AppError('FORBIDDEN');
  return viewer;
}

interface Viewer {
  id: string;
  role: Role;
  departmentId: string | null;
  managerId: string | null;
}

export function isDirectReport(viewer: Viewer, employee: EmployeeRecord): boolean {
  return employee.managerId === viewer.id;
}

export function canSeeFull(viewer: Viewer, employee: EmployeeRecord): boolean {
  return (
    employee.id === viewer.id ||
    can(viewer.role, 'company.view') ||
    (can(viewer.role, 'team.view') && isDirectReport(viewer, employee))
  );
}

/** Whether the person exists for the viewer at all. The first rule that applies decides. */
export function canSeeEmployee(viewer: Viewer, employee: EmployeeRecord): boolean {
  if (employee.id === viewer.id) return true;
  if (employee.status !== 'active') return can(viewer.role, 'employees.manage');
  if (can(viewer.role, 'team.view')) return true;
  return (
    (viewer.departmentId !== null && employee.departmentId === viewer.departmentId) ||
    employee.id === viewer.managerId ||
    can(employee.role, 'company.view')
  );
}

/** A person the viewer cannot see is reported the same as an unknown id. */
export function findVisibleEmployee(
  db: Readonly<Database>,
  viewer: Viewer,
  id: string,
): EmployeeRecord {
  const employee = db.employees.find((item) => item.id === id);
  if (!employee || !canSeeEmployee(viewer, employee)) throw new AppError('EMPLOYEE_NOT_FOUND');
  return employee;
}

/** May decide for this person, assuming the request is pending. */
export function mayDecideFor(viewer: Viewer, owner: EmployeeRecord): boolean {
  if (owner.id === viewer.id) return false;
  return (
    can(viewer.role, 'leave.decideAll') ||
    (can(viewer.role, 'leave.decideTeam') && isDirectReport(viewer, owner))
  );
}

export function canDecideLeave(
  viewer: Viewer,
  request: LeaveRequestRecord,
  owner: EmployeeRecord,
): boolean {
  return canSeeFull(viewer, owner) && mayDecideFor(viewer, owner) && request.status === 'pending';
}

/** Whether the request is in a state the viewer may cancel it from. */
export function isCancellableBy(
  viewer: Viewer,
  request: LeaveRequestRecord,
  today: string,
): boolean {
  if (request.employeeId === viewer.id) {
    return (
      request.status === 'pending' || (request.status === 'approved' && request.startDate > today)
    );
  }
  return (
    can(viewer.role, 'leave.decideAll') &&
    (request.status === 'pending' || request.status === 'approved')
  );
}

/** Records (leave, attendance) belonging to these people make up a list scope. */
export function isInRecordScope(viewer: Viewer, owner: EmployeeRecord, scope: Scope): boolean {
  if (scope === 'company') return true;
  return scope === 'mine' ? owner.id === viewer.id : isDirectReport(viewer, owner);
}

/** People whose leave a calendar scope considers. */
export function isInCalendarScope(viewer: Viewer, person: EmployeeRecord, scope: Scope): boolean {
  if (scope === 'company') return true;
  if (person.id === viewer.id) return true;
  if (scope === 'mine') return false;
  return (
    isDirectReport(viewer, person) ||
    (viewer.departmentId !== null && person.departmentId === viewer.departmentId)
  );
}

export function canSeeAnnouncement(viewer: Viewer, announcement: AnnouncementRecord): boolean {
  return (
    can(viewer.role, 'announcements.manageAll') ||
    announcement.authorId === viewer.id ||
    isAddressedTo(announcement.audience, viewer)
  );
}

export function canManageAnnouncement(viewer: Viewer, announcement: AnnouncementRecord): boolean {
  if (can(viewer.role, 'announcements.manageAll')) return true;
  return (
    can(viewer.role, 'announcements.manageDepartment') &&
    announcement.authorId === viewer.id &&
    canUseAudience(viewer, announcement.audience)
  );
}
