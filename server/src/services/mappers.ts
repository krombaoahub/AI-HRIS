/* Record to response mapping. Every response is built field by field, so stored secrets cannot leak. */
import {
  STALE_AFTER_HOURS,
  type Announcement,
  type AttendanceEntry,
  type Audience,
  type BasicEmployee,
  type CurrentUser,
  type Employee,
  type FullEmployee,
  type Holiday,
  type LeaveRequest,
  type WorkLocation,
} from '@app/shared';
import type {
  AnnouncementRecord,
  AttendanceRecord,
  Database,
  EmployeeRecord,
  HolidayRecord,
  LeaveRequestRecord,
  WorkLocationRecord,
} from '../repositories/dataStore';
import { canDecideLeave, canManageAnnouncement, canSeeFull, isCancellableBy } from './access';

export function employeeName(db: Readonly<Database>, id: string): string {
  return db.employees.find((item) => item.id === id)?.name ?? 'Unknown';
}

export function departmentName(db: Readonly<Database>, id: string | null): string | null {
  if (id === null) return null;
  return db.departments.find((item) => item.id === id)?.name ?? null;
}

export function toBasicEmployee(db: Readonly<Database>, employee: EmployeeRecord): BasicEmployee {
  return {
    access: 'basic',
    id: employee.id,
    name: employee.name,
    email: employee.email,
    position: employee.position,
    departmentId: employee.departmentId,
    departmentName: departmentName(db, employee.departmentId),
    managerId: employee.managerId,
    managerName: employee.managerId === null ? null : employeeName(db, employee.managerId),
    avatarVersion: employee.avatarVersion,
  };
}

export function toFullEmployee(db: Readonly<Database>, employee: EmployeeRecord): FullEmployee {
  return {
    ...toBasicEmployee(db, employee),
    access: 'full',
    username: employee.username,
    role: employee.role,
    status: employee.status,
    hireDate: employee.hireDate,
    phone: employee.phone,
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };
}

export function toCurrentUser(
  db: Readonly<Database>,
  employee: EmployeeRecord,
  companyTimeZone: string,
  today: string,
): CurrentUser {
  return {
    user: toFullEmployee(db, employee),
    mustChangePassword: employee.mustChangePassword,
    companyTimeZone,
    today,
  };
}

export function toEmployee(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
  employee: EmployeeRecord,
): Employee {
  return canSeeFull(viewer, employee)
    ? toFullEmployee(db, employee)
    : toBasicEmployee(db, employee);
}

/** Only for requests the viewer may see in full. */
export function toLeaveRequest(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
  request: LeaveRequestRecord,
  today: string,
): LeaveRequest {
  const owner = db.employees.find((item) => item.id === request.employeeId);
  return {
    id: request.id,
    employeeId: request.employeeId,
    employeeName: owner?.name ?? 'Unknown',
    departmentName: departmentName(db, owner?.departmentId ?? null),
    type: request.type,
    startDate: request.startDate,
    endDate: request.endDate,
    dayPart: request.dayPart,
    days: request.days,
    reason: request.reason,
    status: request.status,
    decidedByName: request.decidedById === null ? null : employeeName(db, request.decidedById),
    decidedAt: request.decidedAt,
    decisionNote: request.decisionNote,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    canDecide: owner !== undefined && canDecideLeave(viewer, request, owner),
    canCancel: isCancellableBy(viewer, request, today),
  };
}

export function isStale(entry: AttendanceRecord, now: Date): boolean {
  return (
    entry.timeOut === null &&
    now.getTime() - Date.parse(entry.timeIn) > STALE_AFTER_HOURS * 3_600_000
  );
}

export function toAttendanceEntry(
  db: Readonly<Database>,
  entry: AttendanceRecord,
  now: Date,
): AttendanceEntry {
  const { correction, timeIn, timeOut } = entry;
  return {
    id: entry.id,
    employeeId: entry.employeeId,
    employeeName: employeeName(db, entry.employeeId),
    workDate: entry.workDate,
    timeIn,
    timeOut,
    workedMinutes:
      timeOut === null ? null : Math.floor((Date.parse(timeOut) - Date.parse(timeIn)) / 60_000),
    isStale: isStale(entry, now),
    correction:
      correction === null
        ? null
        : {
            byName: employeeName(db, correction.byId),
            at: correction.at,
            reason: correction.reason,
          },
  };
}

export function toHoliday(holiday: HolidayRecord): Holiday {
  return { id: holiday.id, date: holiday.date, name: holiday.name };
}

export function toWorkLocation(location: WorkLocationRecord): WorkLocation {
  return {
    id: location.id,
    name: location.name,
    latitude: location.latitude,
    longitude: location.longitude,
    radiusMeters: location.radiusMeters,
  };
}

function copyAudience(audience: Audience): Audience {
  switch (audience.type) {
    case 'everyone':
      return { type: 'everyone' };
    case 'departments':
      return { type: 'departments', departmentIds: [...audience.departmentIds] };
    case 'roles':
      return { type: 'roles', roles: [...audience.roles] };
  }
}

export function toAnnouncement(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
  announcement: AnnouncementRecord,
): Announcement {
  return {
    id: announcement.id,
    title: announcement.title,
    body: announcement.body,
    audience: copyAudience(announcement.audience),
    startDate: announcement.startDate,
    endDate: announcement.endDate,
    authorId: announcement.authorId,
    authorName: employeeName(db, announcement.authorId),
    createdAt: announcement.createdAt,
    updatedAt: announcement.updatedAt,
    canManage: canManageAnnouncement(viewer, announcement),
  };
}
