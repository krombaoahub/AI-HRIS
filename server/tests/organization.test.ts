import { DepartmentSchema, HolidaySchema, type Department, type Holiday } from '@app/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  createWorld,
  data,
  ENGINEERING,
  IDS,
  SALES,
  UNKNOWN_ID,
  type World,
} from './helpers/world';

describe('departments', () => {
  it('lists by name with counts, and supports create, rename and delete', async () => {
    const world = await createWorld();
    const created = await world.call('hr', 'post', '/departments', {
      name: ' finance ',
      positions: [],
    });
    expect(created.status).toBe(201);
    const { id } = DepartmentSchema.parse(created.body.data);
    const list = data<Department[]>(await world.call('employee', 'get', '/departments'));
    expect(list.map((item) => [item.name, item.employeeCount])).toEqual([
      ['Engineering', 4],
      ['finance', 0],
      ['Sales', 3],
    ]);
    const renamed = await world.call('hr', 'put', `/departments/${id}`, {
      name: 'Finance',
      positions: [],
    });
    expect(renamed.body.data).toMatchObject({ name: 'Finance' });
    expect((await world.call('hr', 'delete', `/departments/${id}`)).status).toBe(204);
    expect((await world.call('hr', 'delete', `/departments/${id}`)).body.code).toBe(
      'DEPARTMENT_NOT_FOUND',
    );
  });

  it('keeps names unique ignoring case and keeps departments in use', async () => {
    const world = await createWorld();
    const create = await world.call('hr', 'post', '/departments', {
      name: 'SALES',
      positions: [],
    });
    expect(create.body.code).toBe('DEPARTMENT_NAME_TAKEN');
    const rename = await world.call('hr', 'put', `/departments/${ENGINEERING}`, {
      name: 'sales',
      positions: ['Analyst', 'Staff'],
    });
    expect(rename.body.code).toBe('DEPARTMENT_NAME_TAKEN');
    expect((await world.call('hr', 'delete', `/departments/${SALES}`)).body.code).toBe(
      'DEPARTMENT_IN_USE',
    );

    const empty = await world.call('hr', 'post', '/departments', {
      name: 'Legal',
      positions: [],
    });
    const { id } = empty.body.data as Department;
    await world.addAnnouncement('hr', 'For legal', {
      audience: { type: 'departments', departmentIds: [id] },
    });
    expect((await world.call('hr', 'delete', `/departments/${id}`)).body.code).toBe(
      'DEPARTMENT_IN_USE',
    );
  });
});

describe('department positions', () => {
  const put = (world: World, id: string, name: string, positions: string[]) =>
    world.call('hr', 'put', `/departments/${id}`, { name, positions });

  const summaries = (world: World): string[] =>
    world.store.read().auditLog.map((item) => item.summary);

  it('are stored and returned trimmed and sorted ignoring case', async () => {
    const world = await createWorld();
    const created = await world.call('hr', 'post', '/departments', {
      name: 'Legal',
      positions: [' paralegal ', 'Counsel', 'Clerk'],
    });
    const department = DepartmentSchema.parse(created.body.data);
    expect(department.positions).toEqual(['Clerk', 'Counsel', 'paralegal']);
    const list = data<Department[]>(await world.call('employee', 'get', '/departments'));
    expect(list.find((item) => item.id === department.id)).toEqual(department);
  });

  it('refuses repeated, blank and too many positions', async () => {
    const world = await createWorld();
    const create = (positions: string[]) =>
      world.call('hr', 'post', '/departments', { name: 'Legal', positions });
    const fields = async (positions: string[]) => {
      const reply = await create(positions);
      expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
      return reply.body.details?.map((item) => item.field);
    };
    const many = (count: number) => Array.from({ length: count }, (_, index) => `Job ${index}`);
    expect(await fields(['Clerk', 'Counsel', ' CLERK'])).toContain('positions.2');
    expect(await fields(['Clerk', '   '])).toContain('positions.1');
    expect(await fields(many(51))).toContain('positions');
    expect((await create(many(50))).status).toBe(201);
    const missing = await world.call('hr', 'post', '/departments', { name: 'Audit' });
    expect(missing.body.details?.map((item) => item.field)).toContain('positions');
  });

  it('cannot lose a position that someone holds, active or not', async () => {
    const world = await createWorld();
    const sales = (positions: string[]) => put(world, SALES, 'Sales', positions);
    const before = world.store.read().departments;

    // Removed, renamed and written in another letter case.
    for (const positions of [['Analyst'], ['Analyst', 'Clerk'], ['Analyst', 'staff']]) {
      expect((await sales(positions)).body.code).toBe('POSITION_IN_USE');
    }
    await world.store.mutate((draft) => {
      draft.employees
        .filter((item) => item.departmentId === SALES)
        .forEach((item) => (item.status = 'inactive'));
    });
    expect((await sales(['Analyst'])).body.code).toBe('POSITION_IN_USE');
    expect(world.store.read().departments).toEqual(before);
    expect(summaries(world)).toEqual([]);
    // Nobody holds Analyst, whoever holds Staff elsewhere.
    expect((await sales(['Staff'])).status).toBe(200);

    // A holder in another department does not count.
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.ben)!.position = 'Analyst';
    });
    expect((await sales(['Staff', 'Clerk'])).status).toBe(200);
    expect((await put(world, ENGINEERING, 'Engineering', ['Staff'])).body.code).toBe(
      'POSITION_IN_USE',
    );
  });

  it('checks the name before the positions', async () => {
    const world = await createWorld();
    expect((await put(world, ENGINEERING, 'sales', [])).body.code).toBe('DEPARTMENT_NAME_TAKEN');
    expect((await put(world, UNKNOWN_ID, 'sales', [])).body.code).toBe('DEPARTMENT_NOT_FOUND');
  });

  it('writes nothing for the same name and positions in another order', async () => {
    const world = await createWorld();
    const mutate = vi.spyOn(world.store, 'mutate');
    const reply = await put(world, ENGINEERING, 'Engineering', ['Staff', 'Analyst']);
    expect(reply.status).toBe(200);
    expect(reply.body.data).toMatchObject({ positions: ['Analyst', 'Staff'] });
    expect(mutate).not.toHaveBeenCalled();
    expect(summaries(world)).toEqual([]);
  });

  it('are named in one audit entry per request', async () => {
    const world = await createWorld();
    const created = await world.call('hr', 'post', '/departments', {
      name: 'Legal',
      positions: ['Paralegal', 'Counsel'],
    });
    const { id } = created.body.data as Department;
    await put(world, id, 'Legal', ['Paralegal', 'Counsel', 'Clerk']);
    await put(world, id, 'Legal', ['Counsel', 'paralegal']);
    await put(world, id, 'Legal Affairs', ['Counsel', 'paralegal']);
    await put(world, id, 'Law', ['Counsel', 'Notary']);
    await world.call('hr', 'post', '/departments', { name: 'Audit', positions: [] });
    expect(summaries(world)).toEqual([
      'Created department Legal; added positions: Counsel, Paralegal',
      'Updated department Legal; added positions: Clerk',
      'Updated department Legal; added positions: paralegal; removed positions: Clerk, Paralegal',
      'Renamed a department to Legal Affairs',
      'Renamed a department to Law; added positions: Notary; removed positions: paralegal',
      'Created department Audit',
    ]);
  });
});

describe('holidays', () => {
  it('supports CRUD, filters by year and keeps one per date', async () => {
    const world = await createWorld();
    const add = (date: string, name: string) =>
      world.call('hr', 'post', '/holidays', { date, name });
    await add('2027-05-01', 'Labor Day');
    const first = HolidaySchema.parse((await add('2027-01-01', "New Year's Day")).body.data);
    await add('2028-01-01', 'Later');
    expect((await add('2027-01-01', 'Again')).body.code).toBe('HOLIDAY_DATE_TAKEN');

    const names = async (query: string): Promise<string[]> =>
      data<Holiday[]>(await world.call('employee', 'get', `/holidays${query}`)).map(
        (item) => item.name,
      );
    expect(await names('?year=2027')).toEqual(["New Year's Day", 'Labor Day']);
    expect(await names('')).toHaveLength(3);

    const url = `/holidays/${first.id}`;
    const taken = await world.call('hr', 'put', url, { date: '2027-05-01', name: 'x' });
    expect(taken.body.code).toBe('HOLIDAY_DATE_TAKEN');
    const same = await world.call('hr', 'put', url, { date: '2027-01-01', name: 'New Year' });
    expect(same.body.data).toMatchObject({ name: 'New Year' });
    expect((await world.call('hr', 'delete', url)).status).toBe(204);
    const missing = await world.call('hr', 'put', `/holidays/${UNKNOWN_ID}`, {
      date: '2027-01-02',
      name: 'x',
    });
    expect(missing.body.code).toBe('HOLIDAY_NOT_FOUND');
  });
});
