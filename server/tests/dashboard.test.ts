import { DashboardSchema, type Dashboard } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, type Who, type World } from './helpers/world';

async function dashboard(world: World, who: Who): Promise<Dashboard> {
  const reply = await world.call(who, 'get', '/dashboard');
  expect(reply.status).toBe(200);
  return DashboardSchema.parse(reply.body.data);
}

async function seeded(): Promise<World> {
  const world = await createWorld();
  await world.addLeave('employee', '2027-01-04');
  await world.addLeave('sam', '2027-01-04');
  await world.addLeave('sam', '2026-12-29', { status: 'approved', dayPart: 'am' });
  await world.addLeave('priya', '2026-12-29', { status: 'approved' });
  await world.addAttendance('ben', '2026-12-29T01:00:00.000Z', null);
  await world.addAttendance('colin', '2026-12-27T01:00:00.000Z', null);
  for (const date of ['2026-01-01', '2026-12-29', '2027-01-01', '2027-05-01', '2027-12-25']) {
    await world.call('hr', 'post', '/holidays', { date, name: date });
  }
  for (let index = 0; index < 6; index += 1) await world.addAnnouncement('hr', `n${index}`);
  await world.addAnnouncement('hr', 'ended', {
    startDate: '2026-12-01',
    endDate: '2026-12-28',
    createdAt: '2026-12-29T03:00:00.000Z',
  });
  return world;
}

describe('dashboard', () => {
  it('counts the viewer own things and lists what is coming', async () => {
    const world = await seeded();
    const result = await dashboard(world, 'employee');
    expect(result).toMatchObject({
      today: '2026-12-29',
      myPendingRequests: 1,
      pendingApprovals: null,
      headcount: null,
    });
    expect(result.upcomingHolidays.map((item) => item.date)).toEqual([
      '2026-12-29',
      '2027-01-01',
      '2027-05-01',
    ]);
    expect(result.announcements).toHaveLength(5);
    expect(result.announcements.map((item) => item.title)).not.toContain('ended');
    // Today is a holiday, so nobody counts as out.
    expect(result.outToday).toEqual([]);
  });

  it('shows approvals, out today and headcount per role', async () => {
    const world = await seeded();
    await world.store.mutate((draft) => {
      draft.holidays = [];
    });
    const employee = await dashboard(world, 'employee');
    expect(employee.outToday).toEqual([]);
    const manager = await dashboard(world, 'manager');
    expect(manager.pendingApprovals).toBe(1);
    expect(manager.outToday.map((item) => item.employeeName)).toEqual(['Priya Shah']);
    expect(manager.headcount).toBeNull();
    for (const who of ['hr', 'admin'] as Who[]) {
      const result = await dashboard(world, who);
      expect(result.pendingApprovals).toBe(2);
      expect(result.outToday.map((item) => [item.employeeName, item.dayPart])).toEqual([
        ['Priya Shah', 'full'],
        ['Sam Ortiz', 'am'],
      ]);
      expect(result.headcount).toEqual({ active: 9, onLeaveToday: 2, timedInNow: 1 });
    }
  });

  it('counts nobody as on leave at the weekend', async () => {
    const world = await seeded();
    world.clock.now = new Date('2027-01-02T02:00:00.000Z');
    await world.addLeave('ben', '2027-01-01', { endDate: '2027-01-04', status: 'approved' });
    const result = await dashboard(world, 'hr');
    expect(result.outToday).toEqual([]);
    expect(result.headcount?.onLeaveToday).toBe(0);
    expect(result.leaveBalances.year).toBe(2027);
  });
});
