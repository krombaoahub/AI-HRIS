import { CalendarSchema, type Calendar, type Scope } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, ENGINEERING, IDS, type Who, type World } from './helpers/world';

async function calendar(world: World, who: Who, query: string): Promise<Calendar> {
  const reply = await world.call(who, 'get', `/calendar?${query}`);
  expect(reply.status).toBe(200);
  return CalendarSchema.parse(reply.body.data);
}

const labels = (result: Calendar): string[] =>
  result.items.map((item) => {
    if (item.kind === 'holiday') return item.name;
    if (item.kind === 'announcement') return item.title;
    return item.employeeName;
  });

describe('calendar', () => {
  it('includes items overlapping the range, unclipped', async () => {
    const world = await createWorld();
    await world.addLeave('employee', '2027-01-04', { endDate: '2027-01-08' });
    await world.addLeave('employee', '2027-01-11');
    const result = await calendar(world, 'employee', 'from=2027-01-08&to=2027-01-10');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ startDate: '2027-01-04', endDate: '2027-01-08' });
  });

  it('orders by date, kind, name', async () => {
    const world = await createWorld();
    const day = { startDate: '2027-01-04', endDate: '2027-01-04' };
    await world.addLeave('sam', '2027-01-04', { status: 'approved' });
    await world.addLeave('employee', '2027-01-04');
    await world.addAnnouncement('hr', 'beta', day);
    await world.addAnnouncement('hr', 'Alpha', day);
    await world.addAnnouncement('hr', 'Undated');
    await world.call('hr', 'post', '/holidays', { date: '2027-01-04', name: 'Zed Day' });
    await world.call('hr', 'post', '/holidays', { date: '2027-01-02', name: 'Early' });
    const result = await calendar(world, 'hr', 'from=2027-01-01&to=2027-01-31');
    expect(labels(result)).toEqual([
      'Early',
      'Zed Day',
      'Alpha',
      'beta',
      'Elena Garcia',
      'Sam Ortiz',
    ]);
  });

  it.each([
    ['employee', 'team'],
    ['manager', 'team'],
    ['hr', 'company'],
    ['admin', 'company'],
  ] as [Who, Scope][])('defaults %s to %s', async (who, scope) => {
    const world = await createWorld();
    expect((await calendar(world, who, 'from=2027-01-01&to=2027-01-31')).scope).toBe(scope);
  });

  it('shows announcements by audience outside the company scope', async () => {
    const world = await createWorld();
    const day = { startDate: '2027-01-04', endDate: '2027-01-04' };
    await world.addAnnouncement('hr', 'Engineering', {
      ...day,
      audience: { type: 'departments', departmentIds: [ENGINEERING] },
    });
    await world.addAnnouncement('hr', 'Managers', {
      ...day,
      audience: { type: 'roles', roles: ['manager'] },
    });
    const range = 'from=2027-01-01&to=2027-01-31';
    expect(labels(await calendar(world, 'employee', range))).toEqual(['Engineering']);
    expect(labels(await calendar(world, 'manager', range))).toEqual(['Engineering', 'Managers']);
    expect(labels(await calendar(world, 'hr', `${range}&scope=company`))).toHaveLength(2);
    expect(labels(await calendar(world, 'hr', `${range}&scope=mine`))).toEqual(['Engineering', 'Managers']);
    expect(labels(await calendar(world, 'admin', `${range}&scope=team`))).toEqual([]);
  });

  it('validates the range', async () => {
    const world = await createWorld();
    for (const query of [
      '',
      'from=2027-01-02&to=2027-01-01',
      'from=2027-01-01&to=2027-04-03',
      'from=2027-02-30&to=2027-03-01',
      `from=2027-01-01&to=2027-01-02&employeeId=${IDS.ben}`,
    ]) {
      const reply = await world.call('employee', 'get', `/calendar?${query}`);
      expect([query, reply.status]).toEqual([query, 400]);
    }
    expect((await calendar(world, 'employee', 'from=2027-01-01&to=2027-04-02')).items).toEqual([]);
  });
});
