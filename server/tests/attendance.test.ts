import {
  AttendanceEntrySchema,
  AttendanceTodaySchema,
  type AttendanceEntry,
  type AttendanceToday,
} from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, data, IDS, UNKNOWN_ID, type Who, type World } from './helpers/world';

const punch = (world: World, action: 'time-in' | 'time-out', who: Who = 'employee') =>
  world.call(who, 'post', `/attendance/${action}`);

const at = (world: World, iso: string): void => {
  world.clock.now = new Date(iso);
};

const todayOf = async (world: World): Promise<AttendanceToday> =>
  AttendanceTodaySchema.parse(
    (await world.call('employee', 'get', '/attendance/today')).body.data,
  );

describe('time in and time out', () => {
  it('uses the server clock and several entries a day', async () => {
    const world = await createWorld();
    expect((await todayOf(world)).state).toBe('not_started');
    const withTime = await world.call('employee', 'post', '/attendance/time-in', {
      timeIn: '2026-01-01T00:00:00.000Z',
    });
    expect(withTime.body.code).toBe('VALIDATION_ERROR');
    const first = await punch(world, 'time-in');
    expect(first.body.data).toMatchObject({ state: 'working', date: '2026-12-29' });
    expect((await punch(world, 'time-in')).body.code).toBe('ALREADY_TIMED_IN');
    at(world, '2026-12-29T03:30:30.000Z');
    const out = await punch(world, 'time-out');
    expect(out.body.data).toMatchObject({ state: 'finished', workedMinutes: 90 });
    expect((await punch(world, 'time-out')).body.code).toBe('NOT_TIMED_IN');
    at(world, '2026-12-29T04:00:00.000Z');
    await punch(world, 'time-in');
    at(world, '2026-12-29T05:00:00.000Z');
    await punch(world, 'time-out');
    const today = await todayOf(world);
    expect(today.entries).toHaveLength(2);
    expect(today.workedMinutes).toBe(150);
  });

  it('creates one entry for parallel time-ins', async () => {
    const world = await createWorld();
    const replies = await Promise.all(Array.from({ length: 5 }, () => punch(world, 'time-in')));
    expect(replies.filter((reply) => reply.status === 200)).toHaveLength(1);
    expect(world.store.read().attendance).toHaveLength(1);
  });

  it('takes the work date from the company time zone', async () => {
    const world = await createWorld();
    // 00:30 on the 30th in Manila, still the 29th in UTC.
    at(world, '2026-12-29T16:30:00.000Z');
    await punch(world, 'time-in');
    expect(world.store.read().attendance[0].workDate).toBe('2026-12-30');
  });

  it('keeps a shift past midnight as one entry on the day it began', async () => {
    const world = await createWorld();
    at(world, '2026-12-29T14:00:00.000Z');
    await punch(world, 'time-in');
    at(world, '2026-12-29T20:00:00.000Z');
    const open = await todayOf(world);
    expect(open).toMatchObject({ date: '2026-12-30', state: 'working', entries: [] });
    expect(open.openEntry?.workDate).toBe('2026-12-29');
    await punch(world, 'time-out');
    expect((await todayOf(world)).state).toBe('not_started');
    const entry = world.store.read().attendance[0];
    expect([entry.workDate, entry.timeOut]).toEqual(['2026-12-29', '2026-12-29T20:00:00.000Z']);
  });

  it('leaves a stale entry for HR', async () => {
    const world = await createWorld();
    await punch(world, 'time-in');
    at(world, '2026-12-29T18:00:00.001Z');
    const reply = await punch(world, 'time-out');
    expect(reply.body.code).toBe('ATTENDANCE_ENTRY_STALE');
    expect(await todayOf(world)).toMatchObject({ staleCount: 1, openEntry: null });
    expect((await punch(world, 'time-in')).status).toBe(200);
    expect((await punch(world, 'time-out')).status).toBe(200);
    expect(world.store.read().attendance.filter((item) => item.timeOut === null)).toHaveLength(1);
  });

  it('is not stale at exactly sixteen hours', async () => {
    const world = await createWorld();
    await punch(world, 'time-in');
    at(world, '2026-12-29T18:00:00.000Z');
    expect((await punch(world, 'time-out')).status).toBe(200);
  });
});

describe('records and corrections', () => {
  const entry = (employeeId: string, timeIn: string, timeOut: string) => ({
    employeeId,
    timeIn,
    timeOut,
    reason: 'Forgot',
  });

  it('adds and corrects entries of others', async () => {
    const world = await createWorld();
    const created = await world.call(
      'hr',
      'post',
      '/attendance',
      entry(IDS.employee, '2026-12-27T23:00:00.000Z', '2026-12-28T08:00:00.000Z'),
    );
    expect(created.status).toBe(201);
    const record = AttendanceEntrySchema.parse(created.body.data);
    expect(record).toMatchObject({
      workDate: '2026-12-28',
      workedMinutes: 540,
      correction: { byName: 'Hana Reyes', reason: 'Forgot' },
    });
    const patched = await world.call('admin', 'patch', `/attendance/${record.id}`, {
      timeIn: '2026-12-26T23:30:00.000Z',
      timeOut: '2026-12-27T09:00:00.000Z',
      reason: 'Wrong day',
    });
    expect(patched.body.data).toMatchObject({
      workDate: '2026-12-27',
      correction: { byName: 'Ada Santos' },
    });
  });

  it('refuses bad times, overlaps and self-correction', async () => {
    const world = await createWorld();
    await world.addAttendance('employee', '2026-12-28T01:00:00.000Z', '2026-12-28T09:00:00.000Z');
    const add = (employeeId: string, timeIn: string, timeOut: string) =>
      world.call('hr', 'post', '/attendance', entry(employeeId, timeIn, timeOut));
    const invalid = [
      ['2026-12-28T10:00:00.000Z', '2026-12-28T10:00:00.000Z'],
      ['2026-12-27T00:00:00.000Z', '2026-12-28T00:00:00.001Z'],
      ['2026-12-29T01:00:00.000Z', '2026-12-29T03:00:00.000Z'],
      ['1900-01-01T01:00:00.000Z', '1900-01-01T02:00:00.000Z'],
    ];
    for (const [timeIn, timeOut] of invalid) {
      expect((await add(IDS.employee, timeIn, timeOut)).body.code).toBe('ATTENDANCE_TIME_INVALID');
    }
    const overlap = await add(IDS.employee, '2026-12-28T08:59:00.000Z', '2026-12-28T10:00:00.000Z');
    expect(overlap.body.code).toBe('ATTENDANCE_OVERLAP');
    const touching = await add(IDS.employee, '2026-12-28T09:00:00.000Z', '2026-12-28T10:00:00.000Z');
    expect(touching.status).toBe(201);
    const own = await add(IDS.hr, '2026-12-28T01:00:00.000Z', '2026-12-28T02:00:00.000Z');
    expect(own.body.code).toBe('SELF_ACTION_FORBIDDEN');
    const unknown = await add(UNKNOWN_ID, '2026-12-28T01:00:00.000Z', '2026-12-28T02:00:00.000Z');
    expect(unknown.body.code).toBe('EMPLOYEE_NOT_FOUND');
    const ownEntry = await world.addAttendance('hr', '2026-12-28T01:00:00.000Z', null);
    const patch = (id: string) =>
      world.call('hr', 'patch', `/attendance/${id}`, {
        timeOut: '2026-12-28T02:00:00.000Z',
        reason: 'x',
      });
    expect((await patch(ownEntry)).body.code).toBe('SELF_ACTION_FORBIDDEN');
    expect((await patch(UNKNOWN_ID)).body.code).toBe('ATTENDANCE_ENTRY_NOT_FOUND');
  });

  it('treats an open entry as lasting until now', async () => {
    const world = await createWorld();
    await punch(world, 'time-in');
    at(world, '2026-12-29T06:00:00.000Z');
    const reply = await world.call(
      'hr',
      'post',
      '/attendance',
      entry(IDS.employee, '2026-12-29T03:00:00.000Z', '2026-12-29T04:00:00.000Z'),
    );
    expect(reply.body.code).toBe('ATTENDANCE_OVERLAP');
  });

  it('keeps an open entry open when only time in changes', async () => {
    const world = await createWorld();
    const id = await world.addAttendance('employee', '2026-12-29T01:00:00.000Z', null);
    const reply = await world.call('hr', 'patch', `/attendance/${id}`, {
      timeIn: '2026-12-29T00:30:00.000Z',
      reason: 'x',
    });
    expect(reply.body.data).toMatchObject({ timeOut: null, workedMinutes: null });
  });

  it('lists by scope and work date, newest first', async () => {
    const world = await createWorld();
    for (const who of ['employee', 'sam', 'manager'] as Who[]) {
      for (const day of ['27', '28']) {
        await world.addAttendance(who, `2026-12-${day}T01:00:00.000Z`, `2026-12-${day}T09:00:00.000Z`);
      }
    }
    const list = async (who: Who, query: string): Promise<string[]> =>
      data<AttendanceEntry[]>(await world.call(who, 'get', `/attendance?${query}`)).map(
        (item) => `${item.workDate.slice(8)} ${item.employeeName}`,
      );
    const range = 'from=2026-12-28&to=2026-12-31';
    expect(await list('employee', range)).toEqual(['28 Elena Garcia']);
    expect(await list('manager', `${range}&scope=team`)).toEqual(['28 Elena Garcia']);
    expect(await list('hr', `${range}&scope=company`)).toHaveLength(3);
    expect(await list('hr', `${range}&scope=company&employeeId=${IDS.sam}`)).toEqual([
      '28 Sam Ortiz',
    ]);
    expect(await list('employee', `${range}&employeeId=${IDS.sam}`)).toEqual([]);
  });
});
