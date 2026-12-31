import { can, type CurrentUser, type Permission } from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  createWorld,
  data,
  ENGINEERING,
  IDS,
  PASSWORD,
  UNKNOWN_ID,
  type Who,
} from './helpers/world';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Endpoint = [Method, string, Permission | null];

const ID = UNKNOWN_ID;

/** Every endpoint except login and logout. */
const ENDPOINTS: Endpoint[] = [
  ['get', '/auth/me', null],
  ['post', '/auth/change-password', null],
  ['patch', '/profile', null],
  ['put', '/profile/avatar', null],
  ['delete', '/profile/avatar', null],
  ['get', `/employees/${ID}/avatar`, null],
  ['get', '/employees', null],
  ['get', `/employees/${ID}`, null],
  ['post', '/employees', 'employees.manage'],
  ['patch', `/employees/${ID}`, 'employees.manage'],
  ['post', `/employees/${ID}/deactivate`, 'employees.manage'],
  ['post', `/employees/${ID}/reactivate`, 'employees.manage'],
  ['post', `/employees/${ID}/reset-password`, 'employees.manage'],
  ['get', '/departments', null],
  ['post', '/departments', 'departments.manage'],
  ['put', `/departments/${ID}`, 'departments.manage'],
  ['delete', `/departments/${ID}`, 'departments.manage'],
  ['get', '/leave-requests', null],
  ['get', `/leave-requests/${ID}`, null],
  ['post', '/leave-requests', null],
  ['post', `/leave-requests/${ID}/decision`, 'leave.decideTeam'],
  ['post', `/leave-requests/${ID}/cancel`, null],
  ['get', '/leave-balances', null],
  ['post', '/leave-balances/adjustments', 'leave.adjustBalances'],
  ['get', '/attendance/today', null],
  ['post', '/attendance/time-in', null],
  ['post', '/attendance/time-out', null],
  ['get', '/attendance', null],
  ['post', '/attendance', 'attendance.correct'],
  ['patch', `/attendance/${ID}`, 'attendance.correct'],
  ['get', '/holidays', null],
  ['post', '/holidays', 'holidays.manage'],
  ['put', `/holidays/${ID}`, 'holidays.manage'],
  ['delete', `/holidays/${ID}`, 'holidays.manage'],
  ['get', '/work-locations', 'locations.manage'],
  ['post', '/work-locations', 'locations.manage'],
  ['put', `/work-locations/${ID}`, 'locations.manage'],
  ['delete', `/work-locations/${ID}`, 'locations.manage'],
  ['get', '/announcements', null],
  ['post', '/announcements', 'announcements.manageDepartment'],
  ['put', `/announcements/${ID}`, 'announcements.manageDepartment'],
  ['delete', `/announcements/${ID}`, 'announcements.manageDepartment'],
  ['get', '/calendar', null],
  ['get', '/dashboard', null],
  ['get', '/audit-log', 'audit.view'],
  ['get', '/settings', 'settings.manage'],
  ['put', '/settings', 'settings.manage'],
];

const ROLES = ['employee', 'manager', 'hr', 'admin'] as const;

describe('every endpoint', () => {
  it.each(ENDPOINTS)('%s %s needs a session', async (method, url) => {
    const world = await createWorld();
    const reply = await world.call(null, method, url);
    expect(reply.status).toBe(401);
    expect(reply.body.code).toBe('UNAUTHENTICATED');
  });

  it('enforces the permission of each role before validating the body', async () => {
    const world = await createWorld();
    for (const [method, url, permission] of ENDPOINTS) {
      if (!permission) continue;
      for (const role of ROLES) {
        const reply = await world.call(role, method, url, { nonsense: true });
        const label = `${role} ${method} ${url}`;
        if (can(role, permission)) expect(reply.status, label).not.toBe(403);
        else expect([reply.status, reply.body.code], label).toEqual([403, 'FORBIDDEN']);
      }
    }
  });

  it('blocks everything but /auth until the temporary password is replaced', async () => {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      draft.employees.forEach((item) => (item.mustChangePassword = true));
    });
    for (const [method, url] of ENDPOINTS) {
      const reply = await world.call('admin', method, url);
      if (url.startsWith('/auth/')) expect(reply.body.code).not.toBe('PASSWORD_CHANGE_REQUIRED');
      else expect([url, reply.body.code]).toEqual([url, 'PASSWORD_CHANGE_REQUIRED']);
    }
  });
});

const newEmployee = (role: string) => ({
  name: 'New Person',
  email: `new-${role}@example.com`,
  username: `new-${role}`,
  role,
  position: 'Staff',
  departmentId: ENGINEERING,
  // An employee follows the manager of the department.
  managerId: role === 'employee' ? IDS.manager : null,
  hireDate: '2026-01-05',
  phone: '',
  temporaryPassword: 'Temporary-Pass-1',
});

describe('privilege escalation', () => {
  it('stops hr from touching admin accounts or granting admin', async () => {
    const world = await createWorld();
    const attempts = [
      await world.call('hr', 'patch', `/employees/${IDS.admin}`, { name: 'Changed' }),
      await world.call('hr', 'patch', `/employees/${IDS.admin}`, { role: 'employee' }),
      await world.call('hr', 'post', `/employees/${IDS.admin}/deactivate`),
      await world.call('hr', 'post', `/employees/${IDS.admin}/reactivate`),
      await world.call('hr', 'post', `/employees/${IDS.admin}/reset-password`, {
        temporaryPassword: 'Temporary-Pass-1',
      }),
      await world.call('hr', 'post', '/employees', newEmployee('admin')),
      await world.call('hr', 'patch', `/employees/${IDS.employee}`, { role: 'admin' }),
    ];
    for (const reply of attempts) expect([reply.status, reply.body.code]).toEqual([403, 'FORBIDDEN']);
    const self = await world.call('hr', 'patch', `/employees/${IDS.hr}`, { role: 'admin' });
    expect(self.body.code).toBe('SELF_ACTION_FORBIDDEN');
    const admins = world.store.read().employees.filter((item) => item.role === 'admin');
    expect(admins.map((item) => [item.id, item.name, item.status])).toEqual([
      [IDS.admin, 'Ada Santos', 'active'],
    ]);
  });

  it('lets nobody change their own role, deactivate or reset themselves', async () => {
    const world = await createWorld();
    for (const who of ['admin', 'hr'] as Who[]) {
      const url = `/employees/${IDS[who]}`;
      const replies = [
        await world.call(who, 'patch', url, { role: 'employee' }),
        await world.call(who, 'post', `${url}/deactivate`),
        await world.call(who, 'post', `${url}/reset-password`, {
          temporaryPassword: 'Temporary-Pass-1',
        }),
      ];
      for (const reply of replies) expect(reply.body.code).toBe('SELF_ACTION_FORBIDDEN');
    }
    const ownName = await world.call('hr', 'patch', `/employees/${IDS.hr}`, {
      name: 'Hana R',
      role: 'hr',
    });
    expect(ownName.status).toBe(200);
  });

  it('refuses extra keys such as role or status in the profile', async () => {
    const world = await createWorld();
    const reply = await world.call('employee', 'patch', '/profile', { phone: '1', role: 'admin' });
    expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
  });

  it('leaves one admin when two admins deactivate each other at once', async () => {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.hr)!.role = 'admin';
    });
    const replies = await Promise.all([
      world.call('admin', 'post', `/employees/${IDS.hr}/deactivate`),
      world.call('hr', 'post', `/employees/${IDS.admin}/deactivate`),
    ]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 401]);
    const active = world.store
      .read()
      .employees.filter((item) => item.role === 'admin' && item.status === 'active');
    expect(active).toHaveLength(1);
  });
});

describe('sessions', () => {
  it('end at once on deactivation and on password reset', async () => {
    const world = await createWorld();
    await world.call('hr', 'post', `/employees/${IDS.employee}/deactivate`);
    await world.call('hr', 'post', `/employees/${IDS.ben}/reset-password`, {
      temporaryPassword: 'Temporary-Pass-1',
    });
    expect((await world.call('employee', 'get', '/auth/me')).status).toBe(401);
    expect((await world.call('ben', 'get', '/auth/me')).status).toBe(401);
    await world.call('hr', 'post', `/employees/${IDS.employee}/reactivate`);
    expect((await world.call('employee', 'get', '/auth/me')).status).toBe(401);
  });

  it('use the current role on the next request', async () => {
    const world = await createWorld();
    expect((await world.call('hr', 'get', '/employees?status=all')).status).toBe(200);
    await world.call('admin', 'patch', `/employees/${IDS.hr}`, { role: 'employee' });
    expect((await world.call('hr', 'get', '/employees?status=all')).status).toBe(403);
    const me = data<CurrentUser>(await world.call('hr', 'get', '/auth/me'));
    expect(me.user.role).toBe('employee');
  });

  it('other than the current one end when the password is changed', async () => {
    const world = await createWorld();
    const other = { token: '' };
    await world.store.mutate((draft) => {
      const own = draft.sessions.find((item) => item.employeeId === IDS.employee)!;
      draft.sessions.push({ ...own, tokenHash: 'other' });
    });
    const login = await world.call(null, 'post', '/auth/login', {
      identifier: 'employee@example.com',
      password: PASSWORD,
    });
    other.token = /hris_session=([0-9a-f]+)/.exec(String(login.headers['set-cookie']))![1];

    const changed = await world.call('employee', 'post', '/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: 'Another-Pass-42',
    });
    expect(changed.status).toBe(204);
    expect((await world.call('employee', 'get', '/auth/me')).status).toBe(200);
    expect((await world.call(other, 'get', '/auth/me')).status).toBe(401);
    const own = world.store.read().sessions.filter((item) => item.employeeId === IDS.employee);
    expect(own).toHaveLength(1);
  });

  it('that are expired or made up give 401', async () => {
    const world = await createWorld();
    expect((await world.call({ token: 'a'.repeat(64) }, 'get', '/auth/me')).status).toBe(401);
    expect((await world.call({ token: 'garbage' }, 'get', '/auth/me')).status).toBe(401);
    world.clock.now = new Date('2027-07-01T00:00:00.000Z');
    expect((await world.call('employee', 'get', '/auth/me')).status).toBe(401);
  });

  it('cannot be used by a stored hash', async () => {
    const world = await createWorld();
    const hash = world.store.read().sessions[0].tokenHash;
    expect((await world.call({ token: hash }, 'get', '/auth/me')).status).toBe(401);
  });
});

describe('secrets', () => {
  it('never appear in any response or in the audit log', async () => {
    const world = await createWorld();
    const password = 'Temporary-Pass-1';
    const replies = [
      await world.call('admin', 'post', '/employees', newEmployee('employee')),
      await world.call('admin', 'patch', `/employees/${IDS.ben}`, { phone: '12' }),
      await world.call('admin', 'post', `/employees/${IDS.ben}/reset-password`, {
        temporaryPassword: password,
      }),
      await world.call('admin', 'post', `/employees/${IDS.priya}/deactivate`),
      await world.call(null, 'post', '/auth/login', {
        identifier: 'employee@example.com',
        password: PASSWORD,
      }),
      await world.call('admin', 'get', '/employees?status=all'),
      await world.call('admin', 'get', `/employees/${IDS.ben}`),
      await world.call('admin', 'get', '/auth/me'),
      await world.call('admin', 'get', '/dashboard'),
      await world.call('admin', 'get', '/audit-log'),
      await world.call('admin', 'post', '/employees', { ...newEmployee('hr'), extra: password }),
    ];
    const stored = world.store.read();
    expect([replies[0].status, replies[10].status]).toEqual([201, 400]);
    const secrets = [
      'passwordHash',
      'tokenHash',
      'scrypt$',
      password,
      PASSWORD,
      ...stored.sessions.map((item) => item.tokenHash),
      ...Object.values(world.tokens),
    ];
    for (const reply of replies) {
      for (const secret of secrets) expect(reply.text).not.toContain(secret);
    }
    const audit = JSON.stringify(stored.auditLog);
    for (const secret of secrets) expect(audit).not.toContain(secret);
  });
});
