/*
 * The company time zone. The default of the test world is Asia/Manila, and `now` is
 * 2026-12-29T02:00Z: the 29th there, still the 28th in America/Denver.
 */
import {
  addDays,
  ApiErrorSchema,
  AttendanceEntrySchema,
  AttendanceTodaySchema,
  AuditPageSchema,
  CurrentUserSchema,
  DashboardSchema,
  LeaveBalanceSummarySchema,
  LeaveRequestSchema,
  MAX_BACKDATE_DAYS,
  SettingsSchema,
  type AttendanceEntry,
  type CurrentUser,
  type LeaveRequest,
  type Settings,
} from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, data, IDS, type Reply, type Who, type World } from './helpers/world';

const MANILA = 'Asia/Manila';
const DENVER = 'America/Denver';

const put = (world: World, companyTimeZone: unknown, who: Who = 'admin') =>
  world.call(who, 'put', '/settings', { companyTimeZone });

async function choose(world: World, zone: string | null): Promise<Settings> {
  const reply = await put(world, zone);
  expect(reply.status).toBe(200);
  return SettingsSchema.parse(reply.body.data);
}

const settingsOf = async (world: World): Promise<Settings> => {
  const reply = await world.call('admin', 'get', '/settings');
  expect(reply.status).toBe(200);
  return SettingsSchema.parse(reply.body.data);
};

const zoneEntries = (world: World) =>
  world.store.read().auditLog.filter((item) => item.action === 'settings.updated');

function currentUser(reply: Reply): [string, string] {
  expect(reply.status).toBe(200);
  const { companyTimeZone, today }: CurrentUser = CurrentUserSchema.parse(reply.body.data);
  return [companyTimeZone, today];
}

describe('settings endpoints', () => {
  it('shows the server default without a choice', async () => {
    const world = await createWorld();
    expect(await settingsOf(world)).toEqual({
      companyTimeZone: null,
      defaultTimeZone: MANILA,
      effectiveTimeZone: MANILA,
    });
  });

  it('lets a choice win over the default, and null go back', async () => {
    const world = await createWorld();
    const chosen = { companyTimeZone: DENVER, defaultTimeZone: MANILA, effectiveTimeZone: DENVER };
    expect(await choose(world, DENVER)).toEqual(chosen);
    expect(await settingsOf(world)).toEqual(chosen);
    expect(world.store.read().settings).toEqual({ companyTimeZone: DENVER });
    const unset = { companyTimeZone: null, defaultTimeZone: MANILA, effectiveTimeZone: MANILA };
    expect(await choose(world, null)).toEqual(unset);
    expect(await settingsOf(world)).toEqual(unset);
  });

  it('stores the usual letter case and keeps an alias', async () => {
    const world = await createWorld();
    expect((await choose(world, '  america/denver ')).companyTimeZone).toBe(DENVER);
    expect((await choose(world, 'Asia/Calcutta')).companyTimeZone).toBe('Asia/Calcutta');
  });

  it('is for admin only', async () => {
    const world = await createWorld();
    for (const who of ['hr', 'manager', 'employee'] as Who[]) {
      for (const reply of [
        await world.call(who, 'get', '/settings'),
        await put(world, DENVER, who),
      ]) {
        expect([who, reply.status, reply.body.code]).toEqual([who, 403, 'FORBIDDEN']);
      }
    }
    expect(world.store.read().settings.companyTimeZone).toBeNull();
    expect(zoneEntries(world)).toEqual([]);
  });

  it.each<[string, unknown, string]>([
    ['a missing field', {}, 'companyTimeZone'],
    ['an extra key', { companyTimeZone: DENVER, extra: true }, 'body'],
    ['a blank name', { companyTimeZone: '  ' }, 'companyTimeZone'],
    ['an offset', { companyTimeZone: '+08:00' }, 'companyTimeZone'],
    ['an unknown name', { companyTimeZone: 'Mars/Base' }, 'companyTimeZone'],
    ['a long name', { companyTimeZone: 'a'.repeat(65) }, 'companyTimeZone'],
    ['a number', { companyTimeZone: 8 }, 'companyTimeZone'],
  ])('refuses %s and changes nothing', async (_name, body, field) => {
    const world = await createWorld();
    await choose(world, 'Europe/Paris');
    const reply = await world.call('admin', 'put', '/settings', body);
    expect(reply.status).toBe(400);
    const error = ApiErrorSchema.parse(reply.body);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details?.map((item) => item.field)).toContain(field);
    expect(world.store.read().settings.companyTimeZone).toBe('Europe/Paris');
    expect(zoneEntries(world)).toHaveLength(1);
  });

  it('writes each change to the audit log with the actor as target', async () => {
    const world = await createWorld();
    await choose(world, DENVER);
    world.clock.now = new Date('2026-12-29T03:00:00.000Z');
    await choose(world, null);
    const page = AuditPageSchema.parse((await world.call('admin', 'get', '/audit-log')).body);
    expect(
      page.data.map((item) => [item.action, item.actorId, item.targetId, item.summary]),
    ).toEqual([
      [
        'settings.updated',
        IDS.admin,
        IDS.admin,
        `Changed the company time zone to the server default (${MANILA})`,
      ],
      ['settings.updated', IDS.admin, IDS.admin, `Changed the company time zone to ${DENVER}`],
    ]);
  });

  it('writes nothing for the value already stored, but choosing the default is a change', async () => {
    const world = await createWorld();
    const before = world.store.read();
    await choose(world, null);
    expect(world.store.read()).toBe(before);
    expect((await choose(world, MANILA)).companyTimeZone).toBe(MANILA);
    expect(zoneEntries(world)).toHaveLength(1);
    const chosen = world.store.read();
    await choose(world, MANILA);
    await choose(world, 'asia/manila');
    expect(world.store.read()).toBe(chosen);
  });

  it('writes one audit entry for two equal changes at the same time', async () => {
    const world = await createWorld();
    const replies = await Promise.all([put(world, DENVER), put(world, DENVER)]);
    expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
    expect(zoneEntries(world)).toHaveLength(1);
  });
});

describe('the effect of a change in a running application', () => {
  const todayOf = async (world: World) =>
    AttendanceTodaySchema.parse(
      (await world.call('employee', 'get', '/attendance/today')).body.data,
    );
  const dashboardOf = async (world: World) =>
    DashboardSchema.parse((await world.call('employee', 'get', '/dashboard')).body.data);
  const picture = Buffer.from([0xff, 0xd8, 0xff, 0x01, 0xff, 0xd9]).toString('base64');

  it('reaches the current user from every endpoint that returns it', async () => {
    const world = await createWorld();
    const answers = async (phone: string): Promise<[string, string][]> => [
      currentUser(await world.call('employee', 'get', '/auth/me')),
      currentUser(await world.call('employee', 'patch', '/profile', { phone })),
      // The same value again takes another path.
      currentUser(await world.call('employee', 'patch', '/profile', { phone })),
      currentUser(await world.call('employee', 'put', '/profile/avatar', { image: picture })),
      currentUser(await world.call('employee', 'delete', '/profile/avatar')),
      currentUser(await world.call('employee', 'delete', '/profile/avatar')),
      currentUser(
        await world.call(null, 'post', '/auth/login', {
          identifier: 'employee',
          password: 'Sup3r-Secret-Pw!',
        }),
      ),
    ];
    expect(await answers('1')).toEqual(Array(7).fill([MANILA, '2026-12-29']));
    await choose(world, DENVER);
    expect(await answers('2')).toEqual(Array(7).fill([DENVER, '2026-12-28']));
    await choose(world, null);
    expect(await answers('3')).toEqual(Array(7).fill([MANILA, '2026-12-29']));
  });

  it('moves the date of the attendance and of the dashboard', async () => {
    const world = await createWorld();
    expect((await todayOf(world)).date).toBe('2026-12-29');
    expect((await dashboardOf(world)).today).toBe('2026-12-29');
    await choose(world, DENVER);
    expect((await todayOf(world)).date).toBe('2026-12-28');
    const dashboard = await dashboardOf(world);
    expect([dashboard.today, dashboard.attendance.date]).toEqual(['2026-12-28', '2026-12-28']);
  });

  it('gives a new time in, out and entry the work date of the new zone', async () => {
    const world = await createWorld();
    await choose(world, DENVER);
    const timeIn = await world.call('employee', 'post', '/attendance/time-in');
    const working = AttendanceTodaySchema.parse(timeIn.body.data);
    expect([working.date, working.openEntry?.workDate]).toEqual(['2026-12-28', '2026-12-28']);
    world.clock.now = new Date('2026-12-29T03:00:00.000Z');
    const timeOut = await world.call('employee', 'post', '/attendance/time-out');
    const finished = AttendanceTodaySchema.parse(timeOut.body.data);
    expect([finished.date, finished.entries.length]).toEqual(['2026-12-28', 1]);

    // 02:00Z on the 28th is the 28th in Manila and the 27th in Denver.
    const created = await world.call('hr', 'post', '/attendance', {
      employeeId: IDS.ben,
      timeIn: '2026-12-28T02:00:00.000Z',
      timeOut: '2026-12-28T03:00:00.000Z',
      reason: 'Forgot',
    });
    expect(created.status).toBe(201);
    expect(data<AttendanceEntry>(created).workDate).toBe('2026-12-27');

    const old = await world.addAttendance(
      'sam',
      '2026-12-22T02:00:00.000Z',
      '2026-12-22T03:00:00.000Z',
    );
    const corrected = await world.call('hr', 'patch', `/attendance/${old}`, {
      timeIn: '2026-12-21T02:00:00.000Z',
      timeOut: '2026-12-21T03:00:00.000Z',
      reason: 'Wrong day',
    });
    expect(AttendanceEntrySchema.parse(corrected.body.data).workDate).toBe('2026-12-20');
  });

  it('moves the first date allowed for filing leave', async () => {
    const world = await createWorld();
    const file = (startDate: string) =>
      world.call('employee', 'post', '/leave-requests', {
        type: 'unpaid',
        startDate,
        // Long enough to hold a working day whatever weekday the start is.
        endDate: addDays(startDate, 3),
        dayPart: 'full',
        reason: 'Late filing',
      });
    const earliestInDenver = addDays('2026-12-28', -MAX_BACKDATE_DAYS);
    expect((await file(earliestInDenver)).body.code).toBe('LEAVE_DATE_NOT_ALLOWED');
    await choose(world, DENVER);
    expect((await file(addDays(earliestInDenver, -1))).body.code).toBe('LEAVE_DATE_NOT_ALLOWED');
    expect((await file(earliestInDenver)).status).toBe(201);
  });

  it('allows cancelling approved leave that has not started in the new zone', async () => {
    const world = await createWorld();
    const id = await world.addLeave('employee', '2026-12-29', { status: 'approved' });
    const url = `/leave-requests/${id}`;
    const canCancel = async (): Promise<boolean[]> => {
      const one = await world.call('employee', 'get', url);
      const list = await world.call('employee', 'get', '/leave-requests');
      return [
        LeaveRequestSchema.parse(one.body.data).canCancel,
        ...data<LeaveRequest[]>(list).map((item) => item.canCancel),
      ];
    };
    // Already today in Manila.
    expect(await canCancel()).toEqual([false, false]);
    expect((await world.call('employee', 'post', `${url}/cancel`)).body.code).toBe(
      'LEAVE_NOT_CANCELLABLE',
    );
    await choose(world, DENVER);
    expect(await canCancel()).toEqual([true, true]);
    const cancelled = await world.call('employee', 'post', `${url}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(data<LeaveRequest>(cancelled).status).toBe('cancelled');
  });

  it('decides in the new zone', async () => {
    const world = await createWorld();
    // Own leave of hr is decided by admin; `canCancel` of the answer uses today.
    const id = await world.addLeave('hr', '2026-12-29');
    await choose(world, DENVER);
    const reply = await world.call('admin', 'post', `/leave-requests/${id}/decision`, {
      decision: 'approve',
      note: '',
    });
    expect(reply.status).toBe(200);
    const own = await world.call('hr', 'get', `/leave-requests/${id}`);
    expect(LeaveRequestSchema.parse(own.body.data).canCancel).toBe(true);
  });

  it('moves the default year of the balances around New Year', async () => {
    const world = await createWorld();
    // New Year's Day in Manila, still New Year's Eve in Denver.
    world.clock.now = new Date('2026-12-31T20:00:00.000Z');
    const year = async (): Promise<number> => {
      const reply = await world.call('employee', 'get', '/leave-balances');
      return LeaveBalanceSummarySchema.parse(reply.body.data).year;
    };
    expect(await year()).toBe(2027);
    await choose(world, DENVER);
    expect(await year()).toBe(2026);
    const dashboard = await dashboardOf(world);
    expect(dashboard.today).toBe('2026-12-31');
  });
});

describe('existing data', () => {
  const stored = (world: World) =>
    world.store.read().attendance.map(({ id, workDate, timeIn, timeOut }) => ({
      id,
      workDate,
      timeIn,
      timeOut,
    }));

  it('keeps every work date and time, and an open entry can be timed out', async () => {
    const world = await createWorld();
    await world.addAttendance('employee', '2026-12-28T01:00:00.000Z', '2026-12-28T09:00:00.000Z');
    await world.addAttendance('employee', '2026-12-29T01:00:00.000Z', null);
    const before = stored(world);
    await choose(world, DENVER);
    expect(stored(world)).toEqual(before);

    const today = AttendanceTodaySchema.parse(
      (await world.call('employee', 'get', '/attendance/today')).body.data,
    );
    // Still working, although the open entry is now dated tomorrow.
    expect([today.date, today.state, today.openEntry?.workDate]).toEqual([
      '2026-12-28',
      'working',
      '2026-12-29',
    ]);
    const reply = await world.call('employee', 'post', '/attendance/time-out');
    expect(reply.status).toBe(200);
    expect(stored(world)[1].workDate).toBe('2026-12-29');
  });

  it('recomputes the work date only when the time in is corrected', async () => {
    const world = await createWorld();
    const id = await world.addAttendance(
      'employee',
      '2026-12-28T01:00:00.000Z',
      '2026-12-28T09:00:00.000Z',
    );
    await choose(world, DENVER);
    const correct = async (values: object): Promise<string> => {
      const reply = await world.call('hr', 'patch', `/attendance/${id}`, {
        ...values,
        reason: 'Fix',
      });
      expect(reply.status).toBe(200);
      return AttendanceEntrySchema.parse(reply.body.data).workDate;
    };
    expect(await correct({ timeOut: '2026-12-28T08:00:00.000Z' })).toBe('2026-12-28');
    // The same time in, sent again, is dated in the new zone.
    expect(await correct({ timeIn: '2026-12-28T01:00:00.000Z' })).toBe('2026-12-27');
  });
});

describe('a stored zone the server does not know', () => {
  async function unknownZone(): Promise<World> {
    const world = await createWorld();
    await world.store.mutate((draft) => void (draft.settings.companyTimeZone = 'Mars/Base'));
    return world;
  }

  it('leaves requests working in the default zone', async () => {
    const world = await unknownZone();
    expect(currentUser(await world.call('employee', 'get', '/auth/me'))).toEqual([
      MANILA,
      '2026-12-29',
    ]);
    const timeIn = await world.call('employee', 'post', '/attendance/time-in');
    expect(AttendanceTodaySchema.parse(timeIn.body.data).date).toBe('2026-12-29');
    for (const url of ['/dashboard', '/leave-requests', '/leave-balances']) {
      expect((await world.call('employee', 'get', url)).status).toBe(200);
    }
    expect(world.store.read().settings.companyTimeZone).toBe('Mars/Base');
  });

  it('is shown to the admin, who can replace it', async () => {
    const world = await unknownZone();
    expect(await settingsOf(world)).toEqual({
      companyTimeZone: 'Mars/Base',
      defaultTimeZone: MANILA,
      effectiveTimeZone: MANILA,
    });
    expect((await choose(world, DENVER)).effectiveTimeZone).toBe(DENVER);
  });
});
