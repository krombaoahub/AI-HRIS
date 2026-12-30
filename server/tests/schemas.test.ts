import {
  addDays,
  assignableRoles,
  calendarScopesFor,
  canManageRole,
  countLeaveDays,
  dateInTimeZone,
  IsoDateSchema,
  leaveConflicts,
  recordScopesFor,
  timeInTimeZone,
  UsernameSchema,
  zonedDateTimeToIso,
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
