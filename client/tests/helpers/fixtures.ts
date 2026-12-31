import {
  AnnouncementSchema,
  AttendanceEntrySchema,
  AttendanceTodaySchema,
  CurrentUserSchema,
  DashboardSchema,
  DepartmentSchema,
  FullEmployeeSchema,
  LeaveBalanceSummarySchema,
  LeaveRequestSchema,
  type Announcement,
  type AttendanceEntry,
  type AttendanceToday,
  type CurrentUser,
  type Dashboard,
  type FullEmployee,
  type LeaveRequest,
  type Role,
} from '@app/shared';

// Every fixture is parsed with its shared schema, so that mocks cannot drift from the contract.

export const uuid = (n: number) => `550e8400-e29b-41d4-a716-${String(n).padStart(12, '0')}`;

export const TODAY = '2026-12-29';
export const ZONE = 'Asia/Manila';
const STAMP = '2026-12-28T12:00:00.000Z';

export const ENGINEERING = DepartmentSchema.parse({
  id: uuid(10),
  name: 'Engineering',
  positions: ['Engineering Manager', 'QA Engineer', 'Software Engineer', 'Staff'],
  employeeCount: 3,
});

export const SALES = DepartmentSchema.parse({
  id: uuid(11),
  name: 'Sales',
  positions: ['Account Executive', 'Staff'],
  employeeCount: 1,
});

export const FINANCE = DepartmentSchema.parse({
  id: uuid(12),
  name: 'Finance',
  positions: [],
  employeeCount: 0,
});

const NAMES: Record<Role, [number, string]> = {
  admin: [1, 'Ada Santos'],
  hr: [2, 'Hana Reyes'],
  manager: [3, 'Marco Cruz'],
  employee: [4, 'Elena Garcia'],
};

export function employee(role: Role, changes: Partial<FullEmployee> = {}): FullEmployee {
  const [n, name] = NAMES[role];
  return FullEmployeeSchema.parse({
    access: 'full',
    id: uuid(n),
    name,
    email: `${role}@example.com`,
    username: role,
    position: 'Staff',
    departmentId: ENGINEERING.id,
    departmentName: ENGINEERING.name,
    managerId: null,
    managerName: null,
    avatarVersion: null,
    role,
    status: 'active',
    hireDate: '2024-03-04',
    phone: '+63 900 000 0004',
    createdAt: STAMP,
    updatedAt: STAMP,
    ...changes,
  });
}

export function currentUser(role: Role, changes: Partial<CurrentUser> = {}): CurrentUser {
  return CurrentUserSchema.parse({
    user: employee(role),
    mustChangePassword: false,
    companyTimeZone: ZONE,
    today: TODAY,
    ...changes,
  });
}

export function entry(changes: Partial<AttendanceEntry> = {}): AttendanceEntry {
  return AttendanceEntrySchema.parse({
    id: uuid(300),
    employeeId: uuid(4),
    employeeName: 'Elena Garcia',
    workDate: TODAY,
    // 09:00 in Manila.
    timeIn: '2026-12-29T01:00:00.000Z',
    timeOut: null,
    workedMinutes: null,
    isStale: false,
    correction: null,
    ...changes,
  });
}

export function attendanceToday(changes: Partial<AttendanceToday> = {}): AttendanceToday {
  return AttendanceTodaySchema.parse({
    date: TODAY,
    serverTime: '2026-12-29T02:00:00.000Z',
    state: 'not_started',
    openEntry: null,
    entries: [],
    workedMinutes: 0,
    staleCount: 0,
    locationRequired: false,
    ...changes,
  });
}

export const balances = LeaveBalanceSummarySchema.parse({
  employeeId: uuid(4),
  employeeName: 'Elena Garcia',
  year: 2026,
  balances: [
    { type: 'vacation', entitled: 15, adjusted: 0, used: 3, pending: 1, available: 11 },
    { type: 'sick', entitled: 10, adjusted: 0, used: 0, pending: 0, available: 10 },
    { type: 'emergency', entitled: 5, adjusted: 0, used: 0, pending: 0, available: 5 },
  ],
});

export function leaveRequest(changes: Partial<LeaveRequest> = {}): LeaveRequest {
  return LeaveRequestSchema.parse({
    id: uuid(100),
    employeeId: uuid(5),
    employeeName: 'Ben Tan',
    departmentName: 'Engineering',
    type: 'vacation',
    startDate: '2027-01-04',
    endDate: '2027-01-06',
    dayPart: 'full',
    days: 3,
    reason: 'Family trip',
    status: 'pending',
    decidedByName: null,
    decidedAt: null,
    decisionNote: '',
    createdAt: STAMP,
    updatedAt: STAMP,
    canDecide: false,
    canCancel: false,
    ...changes,
  });
}

export function announcement(changes: Partial<Announcement> = {}): Announcement {
  return AnnouncementSchema.parse({
    id: uuid(500),
    title: 'Year-end party',
    body: 'Join us at 4 PM.',
    audience: { type: 'everyone' },
    startDate: null,
    endDate: null,
    authorId: uuid(2),
    authorName: 'Hana Reyes',
    createdAt: STAMP,
    updatedAt: STAMP,
    canManage: false,
    ...changes,
  });
}

export function dashboard(changes: Partial<Dashboard> = {}): Dashboard {
  return DashboardSchema.parse({
    today: TODAY,
    attendance: attendanceToday(),
    leaveBalances: balances,
    myPendingRequests: 0,
    pendingApprovals: null,
    outToday: [],
    upcomingHolidays: [],
    announcements: [],
    headcount: null,
    ...changes,
  });
}
