import { AuditPageSchema, type AuditAction } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, IDS, type Who } from './helpers/world';

describe('audit log', () => {
  it('records changes without reasons or notes', async () => {
    const world = await createWorld();
    const leave = await world.addLeave('employee', '2027-01-04', { reason: 'SECRET-REASON' });
    await world.call('manager', 'post', `/leave-requests/${leave}/decision`, {
      decision: 'reject',
      note: 'SECRET-NOTE',
    });
    await world.call('hr', 'post', '/leave-balances/adjustments', {
      employeeId: IDS.ben,
      year: 2027,
      type: 'sick',
      days: 1,
      reason: 'SECRET-ADJUST',
    });
    await world.call('hr', 'post', '/attendance', {
      employeeId: IDS.ben,
      timeIn: '2026-12-28T01:00:00.000Z',
      timeOut: '2026-12-28T02:00:00.000Z',
      reason: 'SECRET-CORRECTION',
    });
    const reply = await world.call('admin', 'get', '/audit-log');
    const page = AuditPageSchema.parse(reply.body);
    expect(page.total).toBe(3);
    const actions: AuditAction[] = page.data.map((item) => item.action);
    expect(actions.sort()).toEqual(
      ['attendance.created', 'leave.balance_adjusted', 'leave.rejected'].sort(),
    );
    expect(reply.text).not.toContain('SECRET');
    const adjusted = page.data.find((item) => item.action === 'leave.balance_adjusted');
    expect(adjusted?.targetId).toBe(IDS.ben);
  });

  it('pages newest first and filters by action', async () => {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      for (let index = 0; index < 60; index += 1) {
        draft.auditLog.push({
          id: `550e8400-e29b-41d4-a716-${String(index).padStart(12, '0')}`,
          at: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
          actorId: IDS.admin,
          actorName: 'Ada Santos',
          action: index % 2 ? 'auth.login' : 'holiday.created',
          targetId: IDS.admin,
          summary: `entry ${index}`,
        });
      }
    });
    const page = async (query: string) =>
      AuditPageSchema.parse((await world.call('admin', 'get', `/audit-log${query}`)).body);
    const first = await page('');
    expect([first.total, first.data.length, first.data[0].summary]).toEqual([60, 50, 'entry 59']);
    expect((await page('?page=2')).data).toHaveLength(10);
    expect((await page('?page=3')).data).toEqual([]);
    expect((await page('?action=auth.login')).total).toBe(30);
    expect((await world.call('admin', 'get', '/audit-log?page=0')).status).toBe(400);
  });

  it('is closed to everyone but admin', async () => {
    const world = await createWorld();
    for (const who of ['employee', 'manager', 'hr'] as Who[]) {
      expect((await world.call(who, 'get', '/audit-log')).status).toBe(403);
    }
  });
});
