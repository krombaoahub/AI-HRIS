import type {
  AttendanceState,
  AuditAction,
  DayPart,
  EmployeeStatus,
  LeaveStatus,
  LeaveType,
  Role,
  Scope,
} from '@app/shared';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  hr: 'HR',
  manager: 'Manager',
  employee: 'Employee',
};
export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  vacation: 'Vacation',
  sick: 'Sick',
  emergency: 'Emergency',
  unpaid: 'Unpaid',
};
export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};
export const DAY_PART_LABELS: Record<DayPart, string> = {
  full: 'Full day',
  am: 'Morning',
  pm: 'Afternoon',
};
export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};
export const ATTENDANCE_STATE_LABELS: Record<AttendanceState, string> = {
  not_started: 'Not timed in',
  working: 'Working',
  finished: 'Finished for today',
};
export const CALENDAR_SCOPE_LABELS: Record<Scope, string> = {
  mine: 'My calendar',
  team: 'My team',
  company: 'Whole company',
};
export const RECORD_SCOPE_LABELS: Record<Scope, string> = {
  mine: 'My records',
  team: 'My team',
  company: 'Everyone',
};
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'auth.login': 'Signed in',
  'auth.password_changed': 'Password changed',
  'employee.created': 'Employee created',
  'employee.updated': 'Employee updated',
  'employee.role_changed': 'Role changed',
  'employee.deactivated': 'Employee deactivated',
  'employee.reactivated': 'Employee reactivated',
  'employee.password_reset': 'Password reset',
  'department.created': 'Department created',
  'department.updated': 'Department updated',
  'department.deleted': 'Department deleted',
  'leave.approved': 'Leave approved',
  'leave.rejected': 'Leave rejected',
  'leave.cancelled': 'Leave cancelled',
  'leave.balance_adjusted': 'Leave balance adjusted',
  'attendance.created': 'Attendance added',
  'attendance.corrected': 'Attendance corrected',
  'holiday.created': 'Holiday created',
  'holiday.updated': 'Holiday updated',
  'holiday.deleted': 'Holiday deleted',
  'announcement.created': 'Announcement created',
  'announcement.updated': 'Announcement updated',
  'announcement.deleted': 'Announcement deleted',
  'settings.updated': 'Settings updated',
  'workLocation.created': 'Work location created',
  'workLocation.updated': 'Work location updated',
  'workLocation.deleted': 'Work location deleted',
};
