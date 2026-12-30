import { DepartmentSchema, HolidaySchema, type Department, type Holiday } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { createWorld, data, ENGINEERING, SALES, UNKNOWN_ID } from './helpers/world';

describe('departments', () => {
  it('lists by name with counts, and supports create, rename and delete', async () => {
    const world = await createWorld();
    const created = await world.call('hr', 'post', '/departments', { name: ' finance ' });
    expect(created.status).toBe(201);
    const { id } = DepartmentSchema.parse(created.body.data);
    const list = data<Department[]>(await world.call('employee', 'get', '/departments'));
    expect(list.map((item) => [item.name, item.employeeCount])).toEqual([
      ['Engineering', 4],
      ['finance', 0],
      ['Sales', 3],
    ]);
    const renamed = await world.call('hr', 'put', `/departments/${id}`, { name: 'Finance' });
    expect(renamed.body.data).toMatchObject({ name: 'Finance' });
    expect((await world.call('hr', 'delete', `/departments/${id}`)).status).toBe(204);
    expect((await world.call('hr', 'delete', `/departments/${id}`)).body.code).toBe(
      'DEPARTMENT_NOT_FOUND',
    );
  });

  it('keeps names unique ignoring case and keeps departments in use', async () => {
    const world = await createWorld();
    const create = await world.call('hr', 'post', '/departments', { name: 'SALES' });
    expect(create.body.code).toBe('DEPARTMENT_NAME_TAKEN');
    const rename = await world.call('hr', 'put', `/departments/${ENGINEERING}`, { name: 'sales' });
    expect(rename.body.code).toBe('DEPARTMENT_NAME_TAKEN');
    expect((await world.call('hr', 'delete', `/departments/${SALES}`)).body.code).toBe(
      'DEPARTMENT_IN_USE',
    );

    const empty = await world.call('hr', 'post', '/departments', { name: 'Legal' });
    const { id } = empty.body.data as Department;
    await world.addAnnouncement('hr', 'For legal', {
      audience: { type: 'departments', departmentIds: [id] },
    });
    expect((await world.call('hr', 'delete', `/departments/${id}`)).body.code).toBe(
      'DEPARTMENT_IN_USE',
    );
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
