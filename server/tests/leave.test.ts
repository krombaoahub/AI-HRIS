import {
  LeaveBalanceSummarySchema,
  LeaveRequestSchema,
  type LeaveBalance,
  type LeaveBalanceSummary,
  type LeaveRequest,
} from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, data, IDS, type Who, type World } from './helpers/world';

const file = (world: World, who: Who, startDate: string, values: object = {}) =>
  world.call(who, 'post', '/leave-requests', {
    type: 'vacation',
    startDate,
    endDate: startDate,
    dayPart: 'full',
    reason: 'Time off',
    ...values,
  });

const decide = (world: World, who: Who, id: string, decision = 'approve', note = '') =>
  world.call(who, 'post', `/leave-requests/${id}/decision`, { decision, note });

const vacation = async (world: World, who: Who, year = 2027): Promise<LeaveBalance> => {
  const reply = await world.call(who, 'get', `/leave-balances?year=${year}`);
  return LeaveBalanceSummarySchema.parse(reply.body.data).balances[0];
};

const idOf = (reply: { body: { data?: unknown } }): string => (reply.body.data as LeaveRequest).id;

describe('filing', () => {
  it('counts working days without weekends and holidays, and half days', async () => {
    const world = await createWorld();
    await world.call('hr', 'post', '/holidays', { date: '2027-01-01', name: 'New Year' });
    const week = await file(world, 'employee', '2026-12-31', { endDate: '2026-12-31' });
    expect(LeaveRequestSchema.parse(week.body.data)).toMatchObject({ days: 1, canCancel: true });
    const span = await file(world, 'employee', '2027-01-01', { endDate: '2027-01-05' });
    expect(span.body.data).toMatchObject({ days: 2, canDecide: false });
    const half = await file(world, 'employee', '2027-01-06', { dayPart: 'am' });
    expect(half.body.data).toMatchObject({ days: 0.5 });
    const other = await file(world, 'employee', '2027-01-06', { dayPart: 'pm' });
    expect(other.status).toBe(201);
  });

  it('reports each filing error', async () => {
    const world = await createWorld();
    await file(world, 'employee', '2027-01-04', { endDate: '2027-01-06' });
    const cases: [string, object, string][] = [
      ['2026-11-28', {}, 'LEAVE_DATE_NOT_ALLOWED'],
      ['2028-01-03', {}, 'LEAVE_DATE_NOT_ALLOWED'],
      ['2027-01-02', { endDate: '2027-01-03' }, 'NO_WORKING_DAYS'],
      ['2027-01-06', {}, 'LEAVE_OVERLAP'],
      ['2027-02-01', { endDate: '2027-02-26' }, 'INSUFFICIENT_BALANCE'],
    ];
    for (const [date, values, code] of cases) {
      const reply = await file(world, 'employee', date, values);
      expect([reply.status, reply.body.code]).toEqual([409, code]);
    }
    expect((await file(world, 'employee', '2026-11-30')).status).toBe(201);
    const unpaid = await file(world, 'employee', '2027-03-01', {
      endDate: '2027-04-30',
      type: 'unpaid',
    });
    expect(unpaid.status).toBe(201);
    const twoYears = await file(world, 'employee', '2026-12-30', { endDate: '2027-01-04' });
    expect(twoYears.body.code).toBe('VALIDATION_ERROR');
    const forOther = await file(world, 'employee', '2027-06-01', { employeeId: IDS.ben });
    expect(forOther.body.code).toBe('VALIDATION_ERROR');
  });

  it('cannot overdraw with ten parallel requests', async () => {
    const world = await createWorld();
    const mondays = ['01-04', '01-11', '01-18', '01-25', '02-01', '02-08', '02-15', '02-22'];
    const replies = await Promise.all(
      [...mondays, '03-01', '03-08'].map((day) =>
        file(world, 'employee', `2027-${day}`, {
          type: 'emergency',
          endDate: `2027-${day.slice(0, 3)}${String(Number(day.slice(3)) + 1).padStart(2, '0')}`,
        }),
      ),
    );
    expect(replies.filter((reply) => reply.status === 201)).toHaveLength(2);
    expect(replies.filter((reply) => reply.body.code === 'INSUFFICIENT_BALANCE')).toHaveLength(8);
  });
});

describe('deciding and cancelling', () => {
  it('reserves days, uses them on approval and returns them on cancel', async () => {
    const world = await createWorld();
    const id = idOf(await file(world, 'employee', '2027-01-04', { endDate: '2027-01-06' }));
    expect(await vacation(world, 'employee')).toMatchObject({ pending: 3, available: 12 });
    const approved = await decide(world, 'manager', id);
    expect(approved.body.data).toMatchObject({
      status: 'approved',
      decidedByName: 'Marco Cruz',
      canDecide: false,
      canCancel: false,
    });
    expect(await vacation(world, 'employee')).toMatchObject({ used: 3, pending: 0, available: 12 });
    const cancel = await world.call('employee', 'post', `/leave-requests/${id}/cancel`);
    expect(cancel.body.data).toMatchObject({ status: 'cancelled', decidedByName: 'Marco Cruz' });
    expect(await vacation(world, 'employee')).toMatchObject({ used: 0, available: 15 });
    const again = await world.call('employee', 'post', `/leave-requests/${id}/cancel`);
    expect(again.body.code).toBe('LEAVE_NOT_CANCELLABLE');
  });

  it('never lets anyone decide their own request', async () => {
    const world = await createWorld();
    for (const who of ['manager', 'hr', 'admin'] as Who[]) {
      const created = await file(world, who, '2027-01-04');
      expect(created.body.data).toMatchObject({ canDecide: false });
      const reply = await decide(world, who, idOf(created));
      expect([reply.status, reply.body.code]).toEqual([403, 'SELF_ACTION_FORBIDDEN']);
    }
  });

  it('allows one decision only, also in parallel', async () => {
    const world = await createWorld();
    const id = await world.addLeave('employee', '2027-01-04');
    const replies = await Promise.all([
      decide(world, 'manager', id),
      decide(world, 'hr', id, 'reject', 'No'),
    ]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
    expect((await decide(world, 'admin', id)).body.code).toBe('LEAVE_ALREADY_DECIDED');
    expect((await decide(world, 'admin', id, 'reject')).body.code).toBe('VALIDATION_ERROR');
  });

  it('recounts on approval with the current holidays', async () => {
    const world = await createWorld();
    const single = idOf(await file(world, 'employee', '2027-01-04'));
    await world.call('hr', 'post', '/holidays', { date: '2027-01-04', name: 'Extra' });
    expect((await decide(world, 'manager', single)).body.code).toBe('NO_WORKING_DAYS');
    expect(world.store.read().leaveRequests[0].status).toBe('pending');

    const holiday = await world.call('hr', 'post', '/holidays', { date: '2027-01-12', name: 'H' });
    const week = idOf(await file(world, 'ben', '2027-01-11', { endDate: '2027-01-15' }));
    await world.call('hr', 'post', '/leave-balances/adjustments', {
      employeeId: IDS.ben,
      year: 2027,
      type: 'vacation',
      days: -11,
      reason: 'Correction',
    });
    await world.call('hr', 'delete', `/holidays/${(holiday.body.data as { id: string }).id}`);
    expect((await decide(world, 'manager', week)).body.code).toBe('INSUFFICIENT_BALANCE');
    await world.call('hr', 'post', '/leave-balances/adjustments', {
      employeeId: IDS.ben,
      year: 2027,
      type: 'vacation',
      days: 1,
      reason: 'More',
    });
    expect((await decide(world, 'manager', week)).body.data).toMatchObject({ days: 5 });
  });

  it('limits who may cancel what', async () => {
    const world = await createWorld();
    const report = await world.addLeave('employee', '2027-01-04');
    const past = await world.addLeave('employee', '2026-12-28', { status: 'approved' });
    const cancel = (who: Who, id: string) =>
      world.call(who, 'post', `/leave-requests/${id}/cancel`);
    expect((await cancel('manager', report)).body.code).toBe('FORBIDDEN');
    expect((await cancel('employee', past)).body.code).toBe('LEAVE_NOT_CANCELLABLE');
    expect((await cancel('hr', past)).status).toBe(200);
    expect((await cancel('hr', report)).status).toBe(200);
  });
});

describe('lists and balances', () => {
  it('filters within the scope, newest start first, with flags per viewer', async () => {
    const world = await createWorld();
    await world.addLeave('employee', '2027-01-04');
    await world.addLeave('ben', '2027-02-01', { status: 'approved' });
    await world.addLeave('sam', '2027-03-01');
    await world.addLeave('manager', '2026-12-01');
    const list = async (who: Who, query: string): Promise<LeaveRequest[]> =>
      data<LeaveRequest[]>(await world.call(who, 'get', `/leave-requests${query}`));
    const team = await list('manager', '?scope=team');
    expect(team.map((item) => [item.employeeName, item.canDecide, item.canCancel])).toEqual([
      ['Ben Tan', false, false],
      ['Elena Garcia', true, false],
    ]);
    expect(await list('manager', '')).toHaveLength(1);
    expect(await list('hr', '?scope=company')).toHaveLength(4);
    expect(await list('hr', '?scope=company&year=2027&status=pending')).toHaveLength(2);
  });

  it('adjusts balances of others only, never below zero', async () => {
    const world = await createWorld();
    const adjust = (who: Who, employeeId: string, days: number) =>
      world.call(who, 'post', '/leave-balances/adjustments', {
        employeeId,
        year: 2027,
        type: 'vacation',
        days,
        reason: 'Because',
      });
    expect((await adjust('hr', IDS.hr, 1)).body.code).toBe('SELF_ACTION_FORBIDDEN');
    expect((await adjust('hr', IDS.ben, -16)).body.code).toBe('INSUFFICIENT_BALANCE');
    expect((await adjust('hr', IDS.ben, 0.3)).body.code).toBe('VALIDATION_ERROR');
    const reply = await adjust('hr', IDS.ben, 2.5);
    expect(reply.status).toBe(201);
    expect((reply.body.data as LeaveBalanceSummary).balances[0]).toMatchObject({
      adjusted: 2.5,
      available: 17.5,
    });
    expect((await vacation(world, 'ben', 2026)).available).toBe(15);
  });
});
