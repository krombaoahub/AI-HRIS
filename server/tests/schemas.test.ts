import {
  addDays,
  assignableRoles,
  calendarScopesFor,
  canManageRole,
  countLeaveDays,
  dateInTimeZone,
  distanceMeters,
  GeoPositionSchema,
  isInsideWorkLocation,
  IsoDateSchema,
  leaveConflicts,
  managerRule,
  PositionsSchema,
  recordScopesFor,
  TimeClockSchema,
  timeInTimeZone,
  TimeZoneSchema,
  UsernameSchema,
  WorkLocationInputSchema,
  zonedDateTimeToIso,
  type ManagerCandidate,
} from '@app/shared';
import { describe, expect, it } from 'vitest';

describe('dates', () => {
  it('knows leap days', () => {
    expect(IsoDateSchema.safeParse('2028-02-29').success).toBe(true);
    expect(IsoDateSchema.safeParse('2027-02-29').success).toBe(false);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('switches day at the zone midnight', () => {
    expect(dateInTimeZone(new Date('2026-12-28T15:59:59.999Z'), 'Asia/Manila')).toBe('2026-12-28');
    expect(dateInTimeZone(new Date('2026-12-28T16:00:00.000Z'), 'Asia/Manila')).toBe('2026-12-29');
    expect(timeInTimeZone(new Date('2026-12-28T16:00:00.000Z'), 'Asia/Manila')).toBe('00:00');
  });

  it('converts wall time across a daylight saving change', () => {
    expect(zonedDateTimeToIso('2027-03-13', '12:00', 'America/New_York')).toBe(
      '2027-03-13T17:00:00.000Z',
    );
    expect(zonedDateTimeToIso('2027-03-14', '12:00', 'America/New_York')).toBe(
      '2027-03-14T16:00:00.000Z',
    );
  });
});

describe('time zones', () => {
  it.each([
    ['UTC', 'UTC'],
    ['Etc/GMT-8', 'Etc/GMT-8'],
    [' asia/manila ', 'Asia/Manila'],
    // An alias is kept: runtimes disagree on the main name.
    ['Asia/Calcutta', 'Asia/Calcutta'],
    ['Asia/Kolkata', 'Asia/Kolkata'],
  ])('accepts %s', (value, stored) => {
    expect(TimeZoneSchema.parse(value)).toBe(stored);
  });

  it.each(['', '   ', 'a'.repeat(65), '+08:00', '-0700', 'Mars/Base'])('refuses "%s"', (value) => {
    expect(TimeZoneSchema.safeParse(value).success).toBe(false);
  });
});

describe('usernames', () => {
  it.each(['ab', 'abc', 'a'.repeat(30), '1.a_b-c'])('accepts %s', (value) => {
    expect(UsernameSchema.safeParse(value).success).toBe(true);
  });

  it.each(['a', 'a'.repeat(31), 'a@b.co', 'a b', '.abc', '_abc', '-abc', '', 'n\u00e9e'])(
    'rejects "%s"',
    (value) => {
      expect(UsernameSchema.safeParse(value).success).toBe(false);
    },
  );

  it('trims and lower-cases', () => {
    expect(UsernameSchema.parse('  Elena.G ')).toBe('elena.g');
  });
});

describe('leave helpers', () => {
  const day = (dayPart: 'full' | 'am' | 'pm') => ({
    startDate: '2027-01-04',
    endDate: '2027-01-04',
    dayPart,
  });

  it('counts half days and detects conflicts', () => {
    expect(countLeaveDays(day('am'), new Set())).toBe(0.5);
    expect(countLeaveDays(day('full'), new Set(['2027-01-04']))).toBe(0);
    expect(leaveConflicts(day('am'), day('pm'))).toBe(false);
    expect(leaveConflicts(day('am'), day('am'))).toBe(true);
    expect(leaveConflicts(day('full'), day('pm'))).toBe(true);
  });
});

describe('role matrix', () => {
  it('limits managing and scopes by role', () => {
    expect(assignableRoles('hr')).toEqual(['hr', 'manager', 'employee']);
    expect(assignableRoles('admin')).toEqual(['admin', 'hr', 'manager', 'employee']);
    expect(assignableRoles('manager')).toEqual([]);
    expect(canManageRole('hr', 'admin')).toBe(false);
    expect(recordScopesFor('employee')).toEqual(['mine']);
    expect(calendarScopesFor('employee')).toEqual(['mine', 'team']);
    expect(recordScopesFor('manager')).toEqual(['mine', 'team']);
    expect(calendarScopesFor('hr')).toEqual(['mine', 'team', 'company']);
  });
});

describe('positions', () => {
  it('are trimmed, unique ignoring case and at most 50', () => {
    expect(PositionsSchema.parse([' Clerk ', 'Counsel'])).toEqual(['Clerk', 'Counsel']);
    expect(PositionsSchema.parse([])).toEqual([]);
    const repeated = PositionsSchema.safeParse(['Clerk', 'clerk ']);
    expect(repeated.success ? [] : repeated.error.issues[0].path).toEqual([1]);
    expect(PositionsSchema.safeParse(['  ']).success).toBe(false);
    expect(PositionsSchema.safeParse(['a'.repeat(101)]).success).toBe(false);
    // NAME_MAX_LENGTH is 80: the longest accepted position and the first refused one.
    expect(PositionsSchema.safeParse(['a'.repeat(80)]).success).toBe(true);
    expect(PositionsSchema.safeParse(['a'.repeat(81)]).success).toBe(false);
    const many = Array.from({ length: 51 }, (_, index) => `Job ${index}`);
    expect(PositionsSchema.safeParse(many.slice(1)).success).toBe(true);
    expect(PositionsSchema.safeParse(many).success).toBe(false);
  });
});

describe('managerRule', () => {
  const candidate = (id: string, values: Partial<ManagerCandidate> = {}): ManagerCandidate => ({
    id,
    role: 'manager',
    status: 'active',
    departmentId: 'd',
    ...values,
  });
  const people = [
    candidate('a'),
    candidate('gone', { status: 'inactive' }),
    candidate('hr', { role: 'hr' }),
    candidate('admin', { role: 'admin' }),
    candidate('away', { departmentId: 'e' }),
  ];
  const employee = { id: null, role: 'employee' as const, departmentId: 'd' };

  it('is fixed with one active manager and a choice with several', () => {
    expect(managerRule(employee, people)).toEqual({ kind: 'fixed', managerId: 'a' });
    expect(managerRule(employee, [...people, candidate('b')])).toEqual({
      kind: 'choice',
      managerIds: ['a', 'b'],
    });
  });

  it('is free without a manager, a department or the role employee', () => {
    const free = { kind: 'free' };
    expect(managerRule({ ...employee, departmentId: 'f' }, people)).toEqual(free);
    expect(managerRule({ ...employee, departmentId: null }, people)).toEqual(free);
    expect(managerRule({ ...employee, id: 'a' }, people)).toEqual(free);
    for (const role of ['manager', 'hr', 'admin'] as const) {
      expect(managerRule({ ...employee, role }, people)).toEqual(free);
    }
  });
});

describe('work location schemas', () => {
  const valid = { name: 'Head office', latitude: 14.5547, longitude: 121.0244, radiusMeters: 150 };
  const messages = (values: object): string[] => {
    const result = WorkLocationInputSchema.safeParse({ ...valid, ...values });
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('accept the limits and refuse what is past them', () => {
    for (const values of [
      { latitude: -90 },
      { latitude: 90 },
      { longitude: -180 },
      { longitude: 180 },
      { radiusMeters: 50 },
      { radiusMeters: 5000 },
    ]) {
      expect(messages(values)).toEqual([]);
    }
    const latitude = ['Latitude must be between -90 and 90'];
    const longitude = ['Longitude must be between -180 and 180'];
    const radius = ['Radius must be between 50 and 5000 meters'];
    expect(messages({ latitude: -90.001 })).toEqual(latitude);
    expect(messages({ latitude: 90.001 })).toEqual(latitude);
    expect(messages({ longitude: -180.001 })).toEqual(longitude);
    expect(messages({ longitude: 180.001 })).toEqual(longitude);
    expect(messages({ radiusMeters: 49 })).toEqual(radius);
    expect(messages({ radiusMeters: 5001 })).toEqual(radius);
    expect(messages({ radiusMeters: 100.5 })).toEqual(['Radius must be a whole number of meters']);
    expect(messages({ latitude: undefined })).toEqual(['Latitude is required']);
    expect(messages({ longitude: '121' })).toEqual(['Longitude must be a number']);
    expect(messages({ name: '  ' })).toHaveLength(1);
  });

  it('require a whole position when one is sent', () => {
    const position = { latitude: 0, longitude: 0, accuracyMeters: 0 };
    expect(TimeClockSchema.parse({})).toEqual({});
    expect(TimeClockSchema.parse({ position })).toEqual({ position });
    expect(TimeClockSchema.safeParse({ position, extra: 1 }).success).toBe(false);
    for (const bad of [
      { ...position, extra: 1 },
      { latitude: 0, longitude: 0 },
      { ...position, accuracyMeters: -1 },
      { ...position, accuracyMeters: Infinity },
    ]) {
      expect(GeoPositionSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('distances', () => {
  const origin = { latitude: 0, longitude: 0 };

  it('are great-circle distances', () => {
    expect(distanceMeters(origin, origin)).toBe(0);
    expect(distanceMeters(origin, { latitude: 1, longitude: 0 })).toBeCloseTo(111195, -1);
    expect(
      distanceMeters({ latitude: 0, longitude: 179.5 }, { latitude: 0, longitude: -179.5 }),
    ).toBeCloseTo(111195, -1);
    expect(distanceMeters(origin, { latitude: 0, longitude: 180 })).toBeCloseTo(20015087, -1);
    expect(
      distanceMeters({ latitude: 45, longitude: 30 }, { latitude: -45, longitude: -150 }),
    ).toBeCloseTo(20015087, -1);
  });

  it('decide whether a position is inside an area', () => {
    const area = { ...origin, radiusMeters: 100 };
    const other = { latitude: 10, longitude: 10, radiusMeters: 100 };
    // 0.0009 degrees of latitude is about 100.08 m, 0.00089 about 98.96 m.
    expect(isInsideWorkLocation({ latitude: 0.00089, longitude: 0 }, [area])).toBe(true);
    expect(isInsideWorkLocation({ latitude: 0.0009, longitude: 0 }, [area])).toBe(false);
    expect(isInsideWorkLocation({ latitude: 10, longitude: 10 }, [area, other])).toBe(true);
    expect(isInsideWorkLocation(origin, [])).toBe(false);
  });
});
