import {
  CalendarSchema,
  DashboardSchema,
  EmployeeSchema,
  type Calendar,
  type CalendarItem,
  type Employee,
} from '@app/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createWorld, data, IDS, SALES, type Who, type World } from './helpers/world';

const RANGE = 'from=2026-12-28&to=2027-01-31';

let world: World;
let benApproved: string;
let benPending: string;

beforeEach(async () => {
  world = await createWorld();
  benApproved = await world.addLeave('ben', '2026-12-29', {
    status: 'approved',
    type: 'sick',
    reason: 'SECRET-APPROVED',
  });
  benPending = await world.addLeave('ben', '2027-01-04', { reason: 'SECRET-PENDING' });
  await world.addLeave('ben', '2027-01-05', { status: 'rejected', reason: 'SECRET-REJECTED' });
  await world.addLeave('ben', '2027-01-06', { status: 'cancelled', reason: 'SECRET-CANCELLED' });
  // A report of the manager in another department.
  await world.addLeave('priya', '2027-01-07', { reason: 'SECRET-PRIYA' });
  // Same department as the manager, but not a report.
  await world.addLeave('colin', '2027-01-08', { status: 'approved', reason: 'SECRET-COLIN' });
  await world.addLeave('colin', '2027-01-11', { reason: 'SECRET-COLINPEND' });
  await world.addLeave('sam', '2027-01-12', { status: 'approved', reason: 'SECRET-SAM' });
});

async function calendar(who: Who, scope = ''): Promise<{ text: string; items: CalendarItem[] }> {
  const reply = await world.call(who, 'get', `/calendar?${RANGE}${scope && `&scope=${scope}`}`);
  expect(reply.status).toBe(200);
  const parsed: Calendar = CalendarSchema.parse(reply.body.data);
  return { text: reply.text, items: parsed.items };
}

const summary = (items: CalendarItem[]): string[] =>
  items.map((item) => ('employeeName' in item ? `${item.employeeName}:${item.kind}` : item.kind));

describe('calendar redaction', () => {
  it('shows an employee only approved leave of department colleagues, as absence', async () => {
    const { text, items } = await calendar('employee');
    expect(summary(items)).toEqual(['Ben Tan:absence', 'Colin Reed:absence']);
    expect(Object.keys(items[0]).sort()).toEqual(
      ['dayPart', 'employeeId', 'employeeName', 'endDate', 'kind', 'startDate'].sort(),
    );
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('sick');
    expect(text).not.toContain(benApproved);
    expect(text).not.toContain('2027-01-04');
  });

  it('shows a manager reports in full, also elsewhere, and others as absence', async () => {
    const { text, items } = await calendar('manager');
    expect(summary(items)).toEqual([
      'Ben Tan:leave',
      'Ben Tan:leave',
      'Priya Shah:leave',
      'Colin Reed:absence',
    ]);
    expect(text).toContain('SECRET-PENDING');
    expect(text).toContain('SECRET-PRIYA');
    expect(text).not.toContain('SECRET-COLIN');
    expect(text).not.toMatch(/SECRET-REJECTED|SECRET-CANCELLED|SECRET-SAM/);
  });

  it.each(['hr', 'admin'] as Who[])('shows %s everything that is live', async (who) => {
    const { text, items } = await calendar(who);
    expect(items.every((item) => item.kind === 'leave')).toBe(true);
    expect(items).toHaveLength(6);
    expect(text).not.toMatch(/SECRET-REJECTED|SECRET-CANCELLED/);
  });

  it('shows only your own leave in scope mine', async () => {
    expect((await calendar('employee', 'mine')).items).toEqual([]);
    expect(summary((await calendar('ben', 'mine')).items)).toEqual([
      'Ben Tan:leave',
      'Ben Tan:leave',
    ]);
    expect((await calendar('hr', 'mine')).items).toEqual([]);
  });

  it.each(['employee', 'manager'] as Who[])('refuses the company scope to %s', async (who) => {
    const reply = await world.call(who, 'get', `/calendar?${RANGE}&scope=company`);
    expect([reply.status, reply.body.code]).toEqual([403, 'FORBIDDEN']);
  });

  it('refuses team and company record lists to an employee', async () => {
    for (const scope of ['team', 'company']) {
      for (const url of [
        `/leave-requests?scope=${scope}`,
        `/attendance?scope=${scope}&from=2026-12-01&to=2026-12-31`,
      ]) {
        expect((await world.call('employee', 'get', url)).status).toBe(403);
      }
    }
  });

  it('refuses the company record lists to a manager', async () => {
    for (const url of [
      '/leave-requests?scope=company',
      '/attendance?scope=company&from=2026-12-01&to=2026-12-31',
    ]) {
      const reply = await world.call('manager', 'get', url);
      expect([url, reply.status, reply.body.code]).toEqual([url, 403, 'FORBIDDEN']);
    }
  });

  it('gives an employee nothing extra through list filters', async () => {
    const reply = await world.call('employee', 'get', `/leave-requests?employeeId=${IDS.ben}`);
    expect(reply.body.data).toEqual([]);
    const team = await world.call(
      'manager',
      'get',
      `/leave-requests?scope=team&employeeId=${IDS.colin}`,
    );
    expect(team.body.data).toEqual([]);
  });

  it('does not treat two people without a department as colleagues', async () => {
    await world.addLeave('admin', '2027-01-13', { status: 'approved' });
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.employee)!.departmentId = null;
    });
    expect((await calendar('employee')).items).toEqual([]);
  });
});

describe('hidden leave requests', () => {
  it('are reported as unknown to colleagues and non-managers', async () => {
    for (const who of ['employee', 'sofia'] as Who[]) {
      const get = await world.call(who, 'get', `/leave-requests/${benPending}`);
      const cancel = await world.call(who, 'post', `/leave-requests/${benPending}/cancel`);
      expect([get.status, get.body.code]).toEqual([404, 'LEAVE_REQUEST_NOT_FOUND']);
      expect([cancel.status, cancel.body.code]).toEqual([404, 'LEAVE_REQUEST_NOT_FOUND']);
    }
    const decide = await world.call('sofia', 'post', `/leave-requests/${benPending}/decision`, {
      decision: 'approve',
      note: '',
    });
    expect([decide.status, decide.body.code]).toEqual([404, 'LEAVE_REQUEST_NOT_FOUND']);
  });

  it('also keeps balances of colleagues closed', async () => {
    for (const who of ['employee', 'sofia'] as Who[]) {
      const reply = await world.call(who, 'get', `/leave-balances?employeeId=${IDS.ben}`);
      expect([reply.status, reply.body.code]).toEqual([403, 'FORBIDDEN']);
    }
    expect(
      (await world.call('manager', 'get', `/leave-balances?employeeId=${IDS.ben}`)).status,
    ).toBe(200);
  });
});

describe('employee redaction', () => {
  const accessOf = async (who: Who): Promise<Record<string, string>> => {
    const reply = await world.call(who, 'get', '/employees');
    const list = data<Employee[]>(reply).map((item) => EmployeeSchema.parse(item));
    return Object.fromEntries(list.map((item) => [item.id, item.access]));
  };

  it('gives full records only to those who may see them', async () => {
    const employee = await accessOf('employee');
    expect(employee[IDS.employee]).toBe('full');
    expect(Object.values(employee).filter((access) => access === 'full')).toHaveLength(1);

    const manager = await accessOf('manager');
    expect(manager[IDS.ben]).toBe('full');
    expect(manager[IDS.priya]).toBe('full');
    expect(manager[IDS.colin]).toBe('basic');

    for (const who of ['hr', 'admin'] as Who[]) {
      expect(new Set(Object.values(await accessOf(who)))).toEqual(new Set(['full']));
    }
  });

  it('leaves private fields out of the JSON', async () => {
    const reply = await world.call('employee', 'get', `/employees/${IDS.ben}`);
    expect(reply.text).not.toMatch(/"(username|role|phone|hireDate|status|createdAt|updatedAt)"/);
  });

  it('never shows or searches the username of a colleague', async () => {
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.ben)!.username = 'zz-hidden-login';
    });
    for (const who of ['employee', 'sofia'] as Who[]) {
      for (const url of ['/employees', `/employees/${IDS.ben}`, '/dashboard', `/calendar?${RANGE}`]) {
        const reply = await world.call(who, 'get', url);
        expect(reply.status).toBe(200);
        expect(reply.text).not.toContain('zz-hidden-login');
      }
      const found = await world.call(who, 'get', '/employees?search=zz-hidden');
      expect(found.body.data).toEqual([]);
    }
    // Not even for those who may see it: search is not about usernames.
    expect((await world.call('hr', 'get', '/employees?search=zz-hidden')).body.data).toEqual([]);
    for (const who of ['ben', 'manager', 'hr'] as Who[]) {
      const reply = await world.call(who, 'get', `/employees/${IDS.ben}`);
      expect(reply.text).toContain('"username":"zz-hidden-login"');
    }
  });

  it('hides deactivated employees from those who cannot manage them', async () => {
    await world.call('hr', 'post', `/employees/${IDS.ben}/deactivate`);
    for (const who of ['employee', 'manager'] as Who[]) {
      const reply = await world.call(who, 'get', `/employees/${IDS.ben}`);
      expect([reply.status, reply.body.code]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
      expect((await world.call(who, 'get', '/employees?status=all')).status).toBe(403);
      expect((await world.call(who, 'get', '/employees')).text).not.toContain('Ben Tan');
    }
    expect((await world.call('hr', 'get', `/employees/${IDS.ben}`)).status).toBe(200);
    expect((await calendar('hr')).text).not.toContain('Ben Tan');
  });
});

describe('announcement and dashboard redaction', () => {
  it('hides announcements for another department or role everywhere', async () => {
    const dates = { startDate: '2026-12-30', endDate: '2026-12-30' };
    const sales = await world.addAnnouncement('hr', 'SECRET-SALES', {
      ...dates,
      audience: { type: 'departments', departmentIds: [SALES] },
    });
    await world.addAnnouncement('hr', 'SECRET-HR', {
      ...dates,
      audience: { type: 'roles', roles: ['hr'] },
    });
    for (const url of ['/announcements', `/calendar?${RANGE}`, '/dashboard']) {
      const reply = await world.call('employee', 'get', url);
      expect(reply.status).toBe(200);
      expect(reply.text).not.toMatch(/SECRET-SALES|SECRET-HR/);
    }
    const put = await world.call('manager', 'put', `/announcements/${sales}`, {
      title: 'x',
      body: 'y',
      audience: { type: 'everyone' },
      startDate: null,
      endDate: null,
    });
    expect([put.status, put.body.code]).toEqual([404, 'ANNOUNCEMENT_NOT_FOUND']);
  });

  it.each(['employee', 'manager', 'hr', 'admin'] as Who[])(
    'gives %s no leave details in outToday',
    async (who) => {
      const reply = await world.call(who, 'get', '/dashboard');
      const dashboard = DashboardSchema.parse(reply.body.data);
      expect(dashboard.outToday).toEqual([
        { employeeId: IDS.ben, employeeName: 'Ben Tan', dayPart: 'full' },
      ]);
      expect(reply.text).not.toContain('SECRET-APPROVED');
      expect(reply.text).not.toContain('"sick","startDate"');
    },
  );
});
