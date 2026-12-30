/* Demo content. Every date is relative to the day of seeding. */
import {
  addDays,
  countLeaveDays,
  dayOfWeek,
  isWorkingDay,
  zonedDateTimeToIso,
  type Audience,
  type DayPart,
  type LeaveStatus,
  type LeaveType,
  type Role,
} from '@app/shared';
import { randomUUID } from 'crypto';
import {
  emptyDatabase,
  type Database,
  type EmployeeRecord,
  type LeaveRequestRecord,
} from '../repositories/dataStore';

interface Person {
  username: string;
  email: string;
  name: string;
  role: Role;
  department: string;
  manager: string | null;
  position: string;
}

const PEOPLE: Person[] = [
  ['admin', 'Ada Santos', 'admin', 'People Operations', null, 'HRIS Administrator'],
  ['hr', 'Hana Reyes', 'hr', 'People Operations', 'admin', 'HR Specialist'],
  ['manager', 'Marco Cruz', 'manager', 'Engineering', 'admin', 'Engineering Manager'],
  ['employee', 'Elena Garcia', 'employee', 'Engineering', 'manager', 'Software Engineer'],
  ['ben', 'Ben Tan', 'employee', 'Engineering', 'manager', 'QA Engineer'],
  ['priya', 'Priya Shah', 'employee', 'Sales', 'sofia', 'Solutions Engineer'],
  ['sofia', 'Sofia Lim', 'manager', 'Sales', 'admin', 'Sales Manager'],
  ['sam', 'Sam Ortiz', 'employee', 'Sales', 'sofia', 'Account Executive'],
  ['former', 'Felix Former', 'employee', 'Sales', 'sofia', 'Account Executive'],
].map(([key, name, role, department, manager, position]) => ({
  username: key as string,
  email: `${key}@example.com`,
  name: name as string,
  role: role as Role,
  department: department as string,
  manager: manager === null ? null : `${manager}@example.com`,
  position: position as string,
}));

/** Sorted; some are held by nobody, so that there is something to choose. */
const DEPARTMENTS: [string, string[]][] = [
  [
    'Engineering',
    [
      'DevOps Engineer',
      'Engineering Manager',
      'Product Designer',
      'QA Engineer',
      'Software Engineer',
    ],
  ],
  ['People Operations', ['HR Specialist', 'HRIS Administrator', 'Recruiter']],
  ['Sales', ['Account Executive', 'Sales Manager', 'Sales Representative', 'Solutions Engineer']],
];

export const SEED_ACCOUNTS = PEOPLE.map(({ username, email }) => ({ username, email }));

export function buildSeedDatabase(
  now: Date,
  today: string,
  companyTimeZone: string,
  passwordHash: string,
): Database {
  const db = emptyDatabase();
  const at = now.toISOString();
  const year = Number(today.slice(0, 4));

  db.holidays = [year, year + 1].flatMap((holidayYear) =>
    [
      ['01-01', "New Year's Day"],
      ['05-01', 'Labor Day'],
      ['12-25', 'Christmas Day'],
    ].map(([day, name]) => ({ id: randomUUID(), date: `${holidayYear}-${day}`, name })),
  );
  const holidays = new Set(db.holidays.map((item) => item.date));

  db.departments = DEPARTMENTS.map(([name, positions]) => ({
    id: randomUUID(),
    name,
    positions: [...positions],
  }));
  const departmentId = (name: string): string =>
    db.departments.find((item) => item.name === name)?.id ?? '';

  const ids = new Map(PEOPLE.map((person) => [person.email, randomUUID()]));
  const idOf = (key: string): string => ids.get(`${key}@example.com`) ?? '';
  db.employees = PEOPLE.map(
    (person, index): EmployeeRecord => ({
      id: ids.get(person.email) ?? '',
      name: person.name,
      email: person.email,
      username: person.username,
      passwordHash,
      mustChangePassword: false,
      role: person.role,
      status: person.email.startsWith('former@') ? 'inactive' : 'active',
      position: person.position,
      departmentId: departmentId(person.department),
      managerId: person.manager === null ? null : ids.get(person.manager) ?? null,
      hireDate: `${year - 2}-03-04`,
      phone: `+63 900 000 000${index + 1}`,
      avatarVersion: null,
      createdAt: at,
      updatedAt: at,
    }),
  );

  /** The `count` working days from `start`, moving forwards or backwards. */
  const workingDays = (start: string, count: number, step: 1 | -1): string[] => {
    const days: string[] = [];
    for (let date = start; days.length < count; date = addDays(date, step)) {
      if (isWorkingDay(date, holidays)) days.push(date);
    }
    return days;
  };

  /** `length` working days starting on or after `from`, kept within one year. */
  const block = (from: string, length: number): [string, string] => {
    let days = workingDays(from, length, 1);
    while (days[0].slice(0, 4) !== days[length - 1].slice(0, 4)) {
      days = workingDays(addDays(days[0], 1), length, 1);
    }
    return [days[0], days[length - 1]];
  };

  const addLeave = (
    who: string,
    type: LeaveType,
    [startDate, endDate]: [string, string],
    status: LeaveStatus,
    reason: string,
    dayPart: DayPart = 'full',
    decidedBy = 'manager',
    decisionNote = '',
  ): void => {
    const decided = status === 'approved' || status === 'rejected';
    const request: LeaveRequestRecord = {
      id: randomUUID(),
      employeeId: idOf(who),
      type,
      startDate,
      endDate,
      dayPart,
      days: countLeaveDays({ startDate, endDate, dayPart }, holidays),
      reason,
      status,
      decidedById: decided ? idOf(decidedBy) : null,
      decidedAt: decided ? at : null,
      decisionNote,
      createdAt: at,
      updatedAt: at,
    };
    db.leaveRequests.push(request);
  };

  // Today or the next working day, plus one more when that stays in the same year.
  const [first, second] = workingDays(today, 2, 1);
  const benLeave: [string, string] = [
    first,
    first.slice(0, 4) === second.slice(0, 4) ? second : first,
  ];
  const nextMonday = addDays(today, ((8 - dayOfWeek(today)) % 7) || 7);

  addLeave('ben', 'vacation', benLeave, 'approved', 'Family visit');
  addLeave('employee', 'vacation', block(addDays(today, 14), 3), 'pending', 'Family trip');
  addLeave('priya', 'sick', block(addDays(today, 7), 1), 'pending', 'Medical check-up');
  addLeave('sam', 'vacation', block(nextMonday, 2), 'approved', 'Long weekend', 'full', 'sofia');
  addLeave(
    'employee',
    'vacation',
    block(addDays(today, 35), 2),
    'rejected',
    'Short break',
    'full',
    'manager',
    'Release week',
  );
  addLeave('employee', 'emergency', block(addDays(today, 28), 1), 'approved', 'Errand', 'am');

  const announce = (
    author: string,
    title: string,
    body: string,
    audience: Audience,
    dates: [string, string] | null,
  ): void => {
    db.announcements.push({
      id: randomUUID(),
      title,
      body,
      audience,
      startDate: dates?.[0] ?? null,
      endDate: dates?.[1] ?? null,
      authorId: idOf(author),
      createdAt: at,
      updatedAt: at,
    });
  };
  const party = block(addDays(today, 1), 1);
  announce('hr', 'Company gathering', 'Join us in the main hall at 4 PM.', { type: 'everyone' }, party);
  announce(
    'manager',
    'Engineering planning',
    'Quarterly planning for the Engineering team.',
    { type: 'departments', departmentIds: [departmentId('Engineering')] },
    block(addDays(today, 3), 1),
  );
  announce(
    'hr',
    'Performance reviews',
    'Managers and HR: review forms are due this month.',
    { type: 'roles', roles: ['manager', 'hr'] },
    block(addDays(today, 10), 2),
  );
  announce('hr', 'Updated handbook', 'The employee handbook has been updated.', { type: 'everyone' }, null);

  const past = workingDays(addDays(today, -1), 6, -1);
  const addAttendance = (who: string, date: string, closed: boolean): void => {
    db.attendance.push({
      id: randomUUID(),
      employeeId: idOf(who),
      workDate: date,
      timeIn: zonedDateTimeToIso(date, '09:00', companyTimeZone),
      timeOut: closed ? zonedDateTimeToIso(date, '18:00', companyTimeZone) : null,
      correction: null,
    });
  };
  for (const who of ['manager', 'employee', 'ben', 'sam']) {
    past.slice(0, 5).forEach((date) => addAttendance(who, date, true));
  }
  // Forgot to time out.
  addAttendance('sam', past[5], false);

  return db;
}
