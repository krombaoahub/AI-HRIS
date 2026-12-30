import { FullEmployeeSchema, type Employee, type FullEmployee } from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  createWorld,
  data,
  ENGINEERING,
  IDS,
  PASSWORD,
  SALES,
  UNKNOWN_ID,
  type Who,
  type World,
} from './helpers/world';

const input = {
  name: 'Nina New',
  email: 'Nina@Example.com',
  username: 'Nina.N',
  role: 'employee',
  position: 'Analyst',
  departmentId: ENGINEERING,
  managerId: IDS.manager,
  hireDate: '2026-12-01',
  phone: '',
  temporaryPassword: 'Temporary-Pass-1',
};

const patch = (world: World, id: string, body: object, who: Who = 'admin') =>
  world.call(who, 'patch', `/employees/${id}`, body);

describe('employees', () => {
  it('creates an account that must change its password', async () => {
    const world = await createWorld();
    const reply = await world.call('hr', 'post', '/employees', input);
    expect(reply.status).toBe(201);
    const created = FullEmployeeSchema.parse(reply.body.data);
    expect(created).toMatchObject({ email: 'nina@example.com', managerName: 'Marco Cruz' });
    const login = await world.call(null, 'post', '/auth/login', {
      identifier: 'nina@example.com',
      password: input.temporaryPassword,
    });
    expect((login.body.data as { mustChangePassword: boolean }).mustChangePassword).toBe(true);
  });

  it('searches and filters, sorted by name', async () => {
    const world = await createWorld();
    const names = async (who: Who, query: string): Promise<string[]> =>
      data<Employee[]>(await world.call(who, 'get', `/employees${query}`)).map((item) => item.name);
    // Marco matches through his email, manager@example.com.
    const matchingAn = ['Ada Santos', 'Ben Tan', 'Hana Reyes', 'Marco Cruz'];
    expect(await names('hr', '?search=an')).toEqual(matchingAn);
    expect(await names('hr', '?search=SAM%40')).toEqual(['Sam Ortiz']);
    expect(await names('hr', `?departmentId=${SALES}`)).toEqual([
      'Priya Shah',
      'Sam Ortiz',
      'Sofia Lim',
    ]);
    // An Engineering employee sees nobody in Sales: its manager is not theirs.
    expect(await names('employee', '?search=an')).toEqual(matchingAn);
    expect(await names('employee', '?search=SAM%40')).toEqual([]);
    expect(await names('employee', `?departmentId=${SALES}`)).toEqual([]);
    expect((await world.call('employee', 'get', '/employees?search=')).status).toBe(400);
    expect((await world.call('employee', 'get', '/employees?search=a&search=b')).status).toBe(400);
  });

  it('applies the account rules', async () => {
    const world = await createWorld();
    const create = (values: object) =>
      world.call('admin', 'post', '/employees', { ...input, ...values });
    // Usernames of inactive accounts stay taken.
    await world.call('hr', 'post', `/employees/${IDS.colin}/deactivate`);
    const cases: [object, number, string][] = [
      [{ email: 'BEN@example.com' }, 409, 'EMAIL_TAKEN'],
      [{ email: 'ben@example.com', username: 'ben' }, 409, 'EMAIL_TAKEN'],
      [{ username: ' BEN ' }, 409, 'USERNAME_TAKEN'],
      [{ username: 'colin' }, 409, 'USERNAME_TAKEN'],
      [{ username: 'ben', departmentId: UNKNOWN_ID }, 409, 'USERNAME_TAKEN'],
      [{ username: 'a' }, 400, 'VALIDATION_ERROR'],
      [{ username: 'nina@example.com' }, 400, 'VALIDATION_ERROR'],
      [{ username: undefined }, 400, 'VALIDATION_ERROR'],
      [{ departmentId: UNKNOWN_ID }, 404, 'DEPARTMENT_NOT_FOUND'],
      [{ managerId: UNKNOWN_ID }, 409, 'INVALID_MANAGER'],
      [{ managerId: IDS.ben }, 409, 'INVALID_MANAGER'],
    ];
    for (const [values, status, code] of cases) {
      const reply = await create(values);
      expect([reply.status, reply.body.code]).toEqual([status, code]);
    }
    expect((await patch(world, UNKNOWN_ID, { name: 'x' })).body.code).toBe('EMPLOYEE_NOT_FOUND');
    expect((await patch(world, IDS.ben, { email: 'priya@example.com' })).body.code).toBe(
      'EMAIL_TAKEN',
    );
    expect((await patch(world, IDS.ben, {})).body.code).toBe('VALIDATION_ERROR');
    expect((await patch(world, IDS.ben, { email: 'ben@example.com' })).status).toBe(200);
  });

  it('keeps usernames unique and signs in with a changed one', async () => {
    const world = await createWorld();
    const signIn = (identifier: string) =>
      world.call(null, 'post', '/auth/login', { identifier, password: PASSWORD });
    for (const username of ['PRIYA', 'HR']) {
      expect((await patch(world, IDS.ben, { username })).body.code).toBe('USERNAME_TAKEN');
    }
    await world.call('hr', 'post', `/employees/${IDS.colin}/deactivate`);
    expect((await patch(world, IDS.ben, { username: 'Colin' })).body.code).toBe('USERNAME_TAKEN');
    expect((await patch(world, IDS.ben, { username: 'Ben' })).status).toBe(200);

    const changed = await patch(world, IDS.ben, { username: ' Benjie ' });
    expect(FullEmployeeSchema.parse(changed.body.data).username).toBe('benjie');
    expect((await world.call('ben', 'get', '/auth/me')).status).toBe(200);
    expect((await signIn('ben')).status).toBe(401);
    expect((await signIn('BENJIE')).status).toBe(200);
    expect((await patch(world, IDS.hr, { username: 'hana' }, 'hr')).status).toBe(200);

    const audit = world.store.read().auditLog;
    expect(audit.map((item) => item.summary)).toContain('Updated Ben Tan: username');
    expect(JSON.stringify(audit)).not.toMatch(/benjie|hana/);
  });

  it('refuses reporting cycles of length one, two and three', async () => {
    const world = await createWorld();
    expect((await patch(world, IDS.manager, { managerId: IDS.manager })).body.code).toBe(
      'REPORTING_CYCLE',
    );
    expect((await patch(world, IDS.admin, { managerId: IDS.manager })).body.code).toBe(
      'REPORTING_CYCLE',
    );
    expect((await patch(world, IDS.sofia, { managerId: IDS.manager })).status).toBe(200);
    expect((await patch(world, IDS.admin, { managerId: IDS.sofia })).body.code).toBe(
      'REPORTING_CYCLE',
    );
  });

  it('keeps direct reports managed', async () => {
    const world = await createWorld();
    const deactivate = await world.call('hr', 'post', `/employees/${IDS.manager}/deactivate`);
    expect(deactivate.body.code).toBe('HAS_DIRECT_REPORTS');
    expect((await patch(world, IDS.manager, { role: 'employee' })).body.code).toBe(
      'HAS_DIRECT_REPORTS',
    );
    expect((await patch(world, IDS.manager, { role: 'hr' })).status).toBe(200);
  });

  it('deactivates once, cancelling pending leave', async () => {
    const world = await createWorld();
    const pending = await world.addLeave('ben', '2027-01-04');
    const approved = await world.addLeave('ben', '2027-01-05', { status: 'approved' });
    const reply = await world.call('hr', 'post', `/employees/${IDS.ben}/deactivate`);
    expect((reply.body.data as FullEmployee).status).toBe('inactive');
    const again = await world.call('hr', 'post', `/employees/${IDS.ben}/deactivate`);
    expect(again.status).toBe(200);
    const statuses = Object.fromEntries(
      world.store.read().leaveRequests.map((item) => [item.id, item.status]),
    );
    expect(statuses).toEqual({ [pending]: 'cancelled', [approved]: 'approved' });
    const audit = world.store.read().auditLog;
    expect(audit.map((item) => item.action)).toEqual(['employee.deactivated']);
    expect(audit[0].summary).toContain('cancelled 1 pending');
  });

  it('drops a manager who is no longer valid on reactivation', async () => {
    const world = await createWorld();
    await world.call('hr', 'post', `/employees/${IDS.sam}/deactivate`);
    await world.call('hr', 'post', `/employees/${IDS.colin}/deactivate`);
    await world.call('hr', 'post', `/employees/${IDS.sofia}/deactivate`);
    const reply = await world.call('hr', 'post', `/employees/${IDS.sam}/reactivate`);
    expect(reply.body.data).toMatchObject({ status: 'active', managerId: null });
    expect((await world.call('hr', 'post', `/employees/${IDS.sam}/reactivate`)).status).toBe(200);
  });

  it('audits a role change separately and names changed fields only', async () => {
    const world = await createWorld();
    await patch(world, IDS.ben, { role: 'manager', phone: '999888' });
    await patch(world, IDS.priya, { role: 'manager' });
    const audit = world.store.read().auditLog;
    expect(audit.map((item) => item.action)).toEqual([
      'employee.role_changed',
      'employee.updated',
      'employee.role_changed',
    ]);
    expect(audit[1].summary).toBe('Updated Ben Tan: phone');
  });
});

describe('positions', () => {
  /** Sales gets a position that Engineering lacks, and the other way round. */
  async function setup(): Promise<World> {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      draft.departments.find((item) => item.id === ENGINEERING)!.positions.push('Tester');
      draft.departments.find((item) => item.id === SALES)!.positions.push('Seller');
    });
    return world;
  }
  const create = (world: World, values: object) =>
    world.call('admin', 'post', '/employees', { ...input, ...values });

  it('must be one of the department on create', async () => {
    const world = await setup();
    for (const position of ['Seller', 'analyst', 'Unlisted']) {
      const reply = await create(world, { position });
      expect([position, reply.status, reply.body.code]).toEqual([position, 409, 'INVALID_POSITION']);
    }
    const trimmed = await create(world, { position: ' Tester ' });
    expect(trimmed.body.data).toMatchObject({ position: 'Tester' });
  });

  it('must fit after a change of the position, the department or both', async () => {
    const world = await setup();
    const code = async (body: object) => (await patch(world, IDS.ben, body)).body.code;
    expect(await code({ position: 'Seller' })).toBe('INVALID_POSITION');
    expect(await code({ position: 'staff' })).toBe('INVALID_POSITION');
    expect((await patch(world, IDS.ben, { position: 'Tester' })).status).toBe(200);
    // Sales has no Tester.
    expect(await code({ departmentId: SALES })).toBe('INVALID_POSITION');
    const moved = await patch(world, IDS.ben, { departmentId: SALES, position: 'Seller' });
    expect(moved.body.data).toMatchObject({ departmentId: SALES, position: 'Seller' });
    expect(await code({ departmentId: UNKNOWN_ID, position: 'x' })).toBe('DEPARTMENT_NOT_FOUND');
  });

  it('needs a department in every request that names one', async () => {
    const world = await setup();
    const replies = [
      await create(world, { departmentId: null }),
      await create(world, { departmentId: '' }),
      await create(world, { departmentId: undefined }),
      await patch(world, IDS.ben, { departmentId: null }),
      await patch(world, IDS.ben, { departmentId: '' }),
    ];
    for (const reply of replies) {
      expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
      expect(reply.body.details).toContainEqual({
        field: 'departmentId',
        message: 'Department is required',
      });
    }
  });

  it('cannot be changed without a department', async () => {
    const world = await setup();
    const reply = await patch(world, IDS.hr, { position: 'Staff Lead' });
    expect([reply.status, reply.body.code]).toEqual([409, 'DEPARTMENT_REQUIRED']);
    expect((await patch(world, IDS.hr, { departmentId: ENGINEERING })).status).toBe(200);
  });

  it('leaves older records editable while position and department stay', async () => {
    const world = await setup();
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.ben)!.position = 'Old Title';
      draft.employees.find((item) => item.id === IDS.hr)!.position = 'Old Title';
    });
    expect((await patch(world, IDS.ben, { phone: '1' })).status).toBe(200);
    expect((await patch(world, IDS.hr, { phone: '1' })).status).toBe(200);
    const same = await patch(world, IDS.ben, { position: 'Old Title', departmentId: ENGINEERING });
    expect(same.status).toBe(200);
    expect((await patch(world, IDS.hr, { position: 'Old Title' })).status).toBe(200);
    await world.call('hr', 'post', `/employees/${IDS.ben}/deactivate`);
    expect((await world.call('hr', 'post', `/employees/${IDS.ben}/reactivate`)).status).toBe(200);
  });
});
