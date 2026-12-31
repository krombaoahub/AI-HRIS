import {
  CalendarSchema,
  DashboardSchema,
  EmployeeSchema,
  type Calendar,
  type CalendarItem,
  type Employee,
} from '@app/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createWorld,
  data,
  ENGINEERING,
  IDS,
  SALES,
  UNKNOWN_ID,
  type Who,
  type World,
} from './helpers/world';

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

describe('manager redaction with automatic managers', () => {
  const create = async (values: object): Promise<string> => {
    const reply = await world.call('admin', 'post', '/employees', {
      name: 'Built Person',
      email: 'built@example.com',
      username: 'built',
      role: 'employee',
      position: 'Staff',
      departmentId: ENGINEERING,
      managerId: IDS.manager,
      hireDate: '2026-01-05',
      phone: '',
      temporaryPassword: 'Temporary-Pass-1',
      ...values,
    });
    expect(reply.status).toBe(201);
    return data<Employee>(reply).id;
  };

  it('shows a report in a department without managers in full', async () => {
    const department = await world.call('hr', 'post', '/departments', {
      name: 'Support',
      positions: ['Staff'],
    });
    const departmentId = (department.body.data as { id: string }).id;
    const id = await create({ name: 'Remote Report', departmentId });
    await world.store.mutate((draft) => {
      const own = draft.leaveRequests.find((item) => item.id === benPending)!;
      draft.leaveRequests.push({ ...own, id: UNKNOWN_ID, employeeId: id, reason: 'SECRET-REMOTE' });
    });
    const { text, items } = await calendar('manager', 'team');
    expect(summary(items)).toContain('Remote Report:leave');
    expect(text).toContain('SECRET-REMOTE');
  });

  it('shows a colleague who chose the other manager as absence only', async () => {
    const second = await create({
      name: 'Second Manager',
      role: 'manager',
      managerId: IDS.admin,
    });
    const chosen = await world.call('hr', 'patch', `/employees/${IDS.ben}`, { managerId: second });
    expect(chosen.status).toBe(200);
    const { text, items } = await calendar('manager', 'team');
    expect(summary(items)).toContain('Ben Tan:absence');
    expect(summary(items)).not.toContain('Ben Tan:leave');
    for (const hidden of ['SECRET-APPROVED', 'SECRET-PENDING', benApproved, benPending]) {
      expect(text).not.toContain(hidden);
    }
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

describe('employee visibility', () => {
  const everyone = Object.keys(IDS) as Who[];
  const idsOf = (...people: Who[]): string[] => people.map((who) => IDS[who]).sort();

  const listed = async (who: Who, query = ''): Promise<string[]> => {
    const reply = await world.call(who, 'get', `/employees${query}`);
    expect(reply.status).toBe(200);
    return data<Employee[]>(reply)
      .map((item) => item.id)
      .sort();
  };

  const change = (who: Who, values: object): Promise<void> =>
    world.store.mutate((draft) => {
      Object.assign(draft.employees.find((item) => item.id === IDS[who])!, values);
    });

  const expectUnknown = async (viewer: Who, hidden: Who[]): Promise<void> => {
    const unknown = await world.call(viewer, 'get', `/employees/${UNKNOWN_ID}`);
    expect([unknown.status, unknown.body.code]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
    for (const who of hidden) {
      const reply = await world.call(viewer, 'get', `/employees/${IDS[who]}`);
      expect([who, reply.status]).toEqual([who, 404]);
      expect(reply.body).toEqual(unknown.body);
    }
  };

  it('lists the own department, the own manager, hr and admins to an employee', async () => {
    // hr and admin have no department. sofia is the manager of colin and sam, not of employee.
    expect(await listed('employee')).toEqual(
      idsOf('employee', 'ben', 'colin', 'manager', 'hr', 'admin'),
    );
    // colin's manager is in another department; manager is in his own but is not his.
    expect(await listed('colin')).toEqual(
      idsOf('employee', 'ben', 'colin', 'manager', 'sofia', 'hr', 'admin'),
    );
    expect(await listed('priya')).toEqual(
      idsOf('priya', 'sam', 'sofia', 'manager', 'hr', 'admin'),
    );
    expect(await listed('sam')).toEqual(idsOf('priya', 'sam', 'sofia', 'hr', 'admin'));
  });

  it('includes hr and admins of another department', async () => {
    await change('hr', { departmentId: SALES });
    await change('admin', { departmentId: SALES });
    expect(await listed('employee')).toEqual(
      idsOf('employee', 'ben', 'colin', 'manager', 'hr', 'admin'),
    );
  });

  it('does not show the manager of the own manager', async () => {
    await change('manager', { managerId: IDS.sofia });
    expect(await listed('employee')).toEqual(
      idsOf('employee', 'ben', 'colin', 'manager', 'hr', 'admin'),
    );
    await expectUnknown('employee', ['sofia']);
  });

  it('leaves out deactivated people and employees without a department', async () => {
    await change('colin', { status: 'inactive' });
    await change('ben', { departmentId: null });
    expect(await listed('employee')).toEqual(idsOf('employee', 'manager', 'hr', 'admin'));
  });

  it('hides a deactivated own manager, in the own department or another', async () => {
    await change('manager', { status: 'inactive' });
    await change('sofia', { status: 'inactive' });
    expect(await listed('employee')).toEqual(idsOf('employee', 'ben', 'colin', 'hr', 'admin'));
    expect(await listed('colin')).toEqual(idsOf('employee', 'ben', 'colin', 'hr', 'admin'));
    await expectUnknown('employee', ['manager']);
    await expectUnknown('colin', ['sofia']);
  });

  it('does not find hidden people through search or the department filter', async () => {
    await change('sam', { position: 'Quokka Wrangler' });
    await change('sofia', { position: 'Narwhal Keeper' });
    const hidden: [Who, string[]][] = [
      ['sam', ['Sam%20Ortiz', 'sam%40example.com', 'quokka']],
      ['sofia', ['Sofia%20Lim', 'sofia%40example.com', 'narwhal']],
    ];
    for (const [who, searches] of hidden) {
      for (const search of searches) {
        expect(await listed('employee', `?search=${search}`)).toEqual([]);
        expect(await listed('employee', `?search=${search}&departmentId=${SALES}`)).toEqual([]);
        // The same query does find the person for those who may see them.
        expect(await listed('hr', `?search=${search}&departmentId=${SALES}`)).toEqual(idsOf(who));
      }
    }
    expect(await listed('employee', `?departmentId=${SALES}`)).toEqual([]);
    expect(await listed('employee', `?departmentId=${ENGINEERING}`)).toEqual(
      idsOf('employee', 'ben', 'colin', 'manager'),
    );
    expect(await listed('colin', `?departmentId=${SALES}`)).toEqual(idsOf('sofia'));
  });

  it('gives only the hr, admins and own manager of another department', async () => {
    await change('hr', { departmentId: SALES });
    await change('admin', { departmentId: SALES });
    expect(await listed('employee', `?departmentId=${SALES}`)).toEqual(idsOf('hr', 'admin'));
    expect(await listed('colin', `?departmentId=${SALES}`)).toEqual(idsOf('sofia', 'hr', 'admin'));
    await change('hr', { departmentId: null });
    await change('admin', { departmentId: null });
    expect(await listed('employee', `?departmentId=${SALES}`)).toEqual([]);
  });

  it('reports a hidden person to an employee as unknown', async () => {
    await expectUnknown('employee', ['priya', 'sam', 'sofia']);
    await expectUnknown('sam', ['manager']);
    for (const who of ['employee', 'ben', 'colin', 'manager', 'hr', 'admin'] as Who[]) {
      expect((await world.call('employee', 'get', `/employees/${IDS[who]}`)).status).toBe(200);
    }
  });

  it('gives a basic record of the own manager in another department', async () => {
    const reply = await world.call('colin', 'get', `/employees/${IDS.sofia}`);
    expect(reply.status).toBe(200);
    expect(EmployeeSchema.parse(reply.body.data).access).toBe('basic');
  });

  it('names a hidden manager on the record of a colleague', async () => {
    const reply = await world.call('employee', 'get', `/employees/${IDS.colin}`);
    expect(reply.body.data).toMatchObject({ managerId: IDS.sofia, managerName: 'Sofia Lim' });
    await expectUnknown('employee', ['sofia']);
  });

  it('gives an employee without a department only their manager, hr and admins', async () => {
    await change('employee', { departmentId: null });
    await change('ben', { departmentId: null });
    expect(await listed('employee')).toEqual(idsOf('employee', 'manager', 'hr', 'admin'));
    await expectUnknown('employee', ['ben', 'colin', 'sofia']);
  });

  it('shows the own manager without a department only to their reports', async () => {
    await change('manager', { departmentId: null });
    expect(await listed('employee')).toEqual(
      idsOf('employee', 'ben', 'colin', 'manager', 'hr', 'admin'),
    );
    expect(await listed('colin')).toEqual(
      idsOf('employee', 'ben', 'colin', 'sofia', 'hr', 'admin'),
    );
  });

  it.each(['manager', 'sofia', 'hr', 'admin'] as Who[])(
    'still shows %s every active employee',
    async (viewer) => {
      await change('ben', { departmentId: null });
      expect(await listed(viewer)).toEqual(idsOf(...everyone));
      for (const who of everyone) {
        expect((await world.call(viewer, 'get', `/employees/${IDS[who]}`)).status).toBe(200);
      }
    },
  );

  it('answers balances of hidden people with 404 and of visible ones with 403', async () => {
    const balancesOf = async (viewer: Who, who: Who): Promise<unknown[]> => {
      const reply = await world.call(viewer, 'get', `/leave-balances?employeeId=${IDS[who]}`);
      return [reply.status, reply.body.code];
    };
    for (const who of ['priya', 'sam', 'sofia'] as Who[]) {
      expect(await balancesOf('employee', who)).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
    }
    for (const who of ['ben', 'colin', 'manager'] as Who[]) {
      expect(await balancesOf('employee', who)).toEqual([403, 'FORBIDDEN']);
    }
    // The own manager from another department.
    expect(await balancesOf('colin', 'sofia')).toEqual([403, 'FORBIDDEN']);
    expect(await balancesOf('priya', 'manager')).toEqual([403, 'FORBIDDEN']);
    expect(await balancesOf('sam', 'manager')).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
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

describe('work location redaction', () => {
  const office = {
    name: 'SECRET-SITE',
    latitude: 14.987654,
    longitude: 121.123456,
    radiusMeters: 4321,
  };
  const SECRETS = /SECRET-SITE|14\.987654|121\.123456|4321/;

  it.each(['employee', 'manager'] as Who[])('shows %s no work location', async (who) => {
    expect((await world.call('hr', 'post', '/work-locations', office)).status).toBe(201);
    const far = { latitude: 0, longitude: 0, accuracyMeters: 10 };
    const replies = [
      await world.call(who, 'get', '/attendance/today'),
      await world.call(who, 'get', '/dashboard'),
      await world.call(who, 'post', '/attendance/time-in'),
      await world.call(who, 'post', '/attendance/time-in', {
        position: { ...far, accuracyMeters: 500 },
      }),
      await world.call(who, 'post', '/attendance/time-in', { position: far }),
    ];
    expect(replies.map((reply) => reply.body.code)).toEqual([
      undefined,
      undefined,
      'LOCATION_REQUIRED',
      'LOCATION_INACCURATE',
      'OUTSIDE_WORK_LOCATION',
    ]);
    for (const reply of replies) expect(reply.text).not.toMatch(SECRETS);
  });

  it('keeps no position of a time in', async () => {
    const lines: string[] = [];
    world = await createWorld({ logRequest: (line) => lines.push(line) });
    await world.call('hr', 'post', '/work-locations', office);
    const accepted = {
      latitude: 14.987777,
      longitude: 121.123999,
      accuracyMeters: 17.171717,
    };
    const refused = { latitude: -33.765432, longitude: 66.654321, accuracyMeters: 23.232323 };
    const replies = [
      await world.call('employee', 'post', '/attendance/time-in', { position: refused }),
      await world.call('employee', 'post', '/attendance/time-in', { position: accepted }),
      await world.call('employee', 'get', '/attendance/today'),
      await world.call('employee', 'get', '/dashboard'),
      await world.call('admin', 'get', '/audit-log'),
      await world.call('hr', 'get', '/attendance?scope=company&from=2026-12-01&to=2026-12-31'),
    ];
    expect(replies.map((reply) => reply.status)).toEqual([409, 200, 200, 200, 200, 200]);
    const everything = [
      JSON.stringify(world.store.read()),
      ...replies.map((reply) => reply.text),
      ...lines,
    ].join('\n');
    expect(lines).toHaveLength(7);
    for (const value of [...Object.values(accepted), ...Object.values(refused)]) {
      expect(everything).not.toContain(String(value));
    }
  });
});
