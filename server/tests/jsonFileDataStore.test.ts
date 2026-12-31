import { UsernameSchema } from '@app/shared';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSchema, emptyDatabase } from '../src/repositories/dataStore';
import { JsonFileDataStore } from '../src/repositories/jsonFileDataStore';

let directory: string;
let file: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hris-store-'));
  file = path.join(directory, 'nested', 'hris.json');
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

async function write(content: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

const VERSION = '7d9f2c1e-3b5a-4c8d-9e0f-1a2b3c4d5e6f';

/** A version 5 database: no work locations. */
function version5(extra: object = {}) {
  const { workLocations: _workLocations, ...old } = emptyDatabase();
  return { ...old, version: 5, ...extra };
}

/** An empty database as versions 1 to 4 had it: without settings and work locations. */
function withoutSettings() {
  const { settings: _settings, workLocations: _workLocations, ...rest } = emptyDatabase();
  return rest;
}

/** A version 2 database: usernames, but no profile pictures. */
function version2(emails: string[], extra: object = {}) {
  const old = version1(emails);
  return {
    ...old,
    version: 2,
    employees: old.employees.map((item, index) => ({
      ...item,
      username: `user${index}`,
      ...extra,
    })),
  };
}

/** A version 1 database: employees without usernames. */
function version1(emails: string[], extra: object = {}) {
  const at = '2026-12-29T02:00:00.000Z';
  return {
    ...withoutSettings(),
    version: 1,
    departments: [{ id: 'd1', name: 'Engineering' }],
    employees: emails.map((email, index) => ({
      id: `e${index}`,
      name: `Person ${index}`,
      email,
      passwordHash: 'hash',
      mustChangePassword: false,
      role: 'employee',
      status: 'active',
      position: 'Staff',
      departmentId: 'd1',
      managerId: null,
      hireDate: '2024-03-04',
      phone: '',
      createdAt: at,
      updatedAt: at,
      ...extra,
    })),
  };
}

const add = (store: JsonFileDataStore, id: string) =>
  store.mutate((draft) => void draft.departments.push({ id, name: id, positions: [] }));

describe('JsonFileDataStore', () => {
  it('writes on the first change and keeps data across a reopen', async () => {
    const store = await JsonFileDataStore.open(file);
    await expect(fs.stat(file)).rejects.toThrow();
    await add(store, 'one');
    const reopened = await JsonFileDataStore.open(file);
    expect(reopened.read().departments).toEqual([{ id: 'one', name: 'one', positions: [] }]);
  });

  it('serializes fifty parallel changes', async () => {
    const store = await JsonFileDataStore.open(file);
    await Promise.all(Array.from({ length: 50 }, (_, index) => add(store, `d${index}`)));
    expect((await JsonFileDataStore.open(file)).read().departments).toHaveLength(50);
  });

  it('changes nothing when a change throws, and carries on', async () => {
    const store = await JsonFileDataStore.open(file);
    await add(store, 'one');
    const before = await fs.readFile(file, 'utf8');
    await expect(
      store.mutate((draft) => {
        draft.departments = [];
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(store.read().departments).toHaveLength(1);
    expect(await fs.readFile(file, 'utf8')).toBe(before);
    await add(store, 'two');
    expect(store.read().departments).toHaveLength(2);
  });

  it('keeps memory unchanged when writing fails', async () => {
    const store = await JsonFileDataStore.open(file);
    await add(store, 'one');
    // A directory where the temporary file goes makes the write fail.
    await fs.mkdir(`${file}.tmp`);
    await expect(add(store, 'two')).rejects.toThrow();
    expect(store.read().departments).toHaveLength(1);
  });

  it.each([
    '{ not json secret-content',
    'null',
    '{"version":1}',
    '{"version":2}',
    '{"version":3}',
    '{"version":4}',
    '{"version":5}',
    JSON.stringify(version1(['secret-content@example.com'], { extra: true })),
    JSON.stringify(version1(['secret-content@example.com'], { username: 'kept' })),
    JSON.stringify(version1(['secret-content@example.com'], { avatarVersion: null })),
    // Version 2 without usernames.
    JSON.stringify({ ...version1(['secret-content@example.com']), version: 2 }),
    JSON.stringify(version2(['secret-content@example.com'], { extra: true })),
    JSON.stringify(version2(['secret-content@example.com'], { avatarVersion: null })),
    // Version 3 without avatarVersion, and with one that is not a UUID.
    JSON.stringify({ ...version2(['secret-content@example.com']), version: 3 }),
    JSON.stringify({
      ...version2(['secret-content@example.com'], { avatarVersion: '../secret-content' }),
      version: 3,
    }),
    // Version 3 with positions, and version 4 without them.
    JSON.stringify({
      ...version2(['secret-content@example.com'], { avatarVersion: null }),
      version: 3,
      departments: [{ id: 'd1', name: 'secret-content', positions: [] }],
    }),
    JSON.stringify({
      ...version2(['secret-content@example.com'], { avatarVersion: null }),
      version: 4,
    }),
    // Version 4 with settings, version 5 without them, and with a zone that is not text.
    JSON.stringify({
      ...version5(),
      version: 4,
      departments: [{ id: 'd1', name: 'secret-content', positions: [] }],
    }),
    JSON.stringify({ ...withoutSettings(), version: 5 }),
    JSON.stringify({ ...emptyDatabase(), settings: { companyTimeZone: 8 } }),
    JSON.stringify({ ...emptyDatabase(), settings: {} }),
    JSON.stringify({ ...emptyDatabase(), settings: { companyTimeZone: null, extra: true } }),
    // Version 5 with work locations, version 6 without them, and a radius below the limit.
    JSON.stringify(version5({ workLocations: [] })),
    JSON.stringify(version5({ version: 6 })),
    JSON.stringify({
      ...emptyDatabase(),
      workLocations: [
        { id: 'w1', name: 'secret-content', latitude: 0, longitude: 0, radiusMeters: 49 },
      ],
    }),
    JSON.stringify({ ...emptyDatabase(), version: 7 }),
    JSON.stringify({ ...emptyDatabase(), version: '1' }),
  ])('rejects an invalid file and leaves it untouched: %s', async (content) => {
    await write(content);
    const error: Error = await JsonFileDataStore.open(file).then(
      () => new Error('opened'),
      (reason: Error) => reason,
    );
    expect(error.message).toMatch(/data file/);
    expect(error.message).not.toContain('secret-content');
    expect(await fs.readFile(file, 'utf8')).toBe(content);
  });
});

describe('version 1 upgrade', () => {
  const long = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const cut = long.slice(0, 30);

  const usernamesOf = async (emails: string[]): Promise<string[]> => {
    await write(JSON.stringify(version1(emails)));
    const store = await JsonFileDataStore.open(file);
    return store.read().employees.map((item) => item.username);
  };

  it.each<[string, string[], string[]]>([
    ['collisions', ['ben@a.com', 'ben@b.org', 'ben@c.net'], ['ben', 'ben2', 'ben3']],
    ['illegal characters', ["o'brien+hr@example.com"], ['o-brien-hr']],
    ['runs and leading marks', ['._-jo++  n@x.io', "+'+kim@x.io"], ['jo-n', 'kim']],
    [
      'short names',
      ['al@example.com', 'al@example.org', "'@x.io", '_a@x.io'],
      ['al', 'al2', 'user', 'usera'],
    ],
    ['long names', [`${long}@a.io`, `${long}@b.io`], [cut, `${cut.slice(0, 29)}2`]],
    ['a taken suffix', ['ben2@x.io', 'ben@x.io', 'ben@y.io'], ['ben2', 'ben', 'ben3']],
  ])('derives usernames: %s', async (_name, emails, expected) => {
    const usernames = await usernamesOf(emails);
    expect(usernames).toEqual(expected);
    for (const username of usernames) expect(UsernameSchema.parse(username)).toBe(username);
  });

  it('cuts further for a two-digit suffix', async () => {
    const usernames = await usernamesOf(
      Array.from({ length: 10 }, (_, index) => `${'x'.repeat(40)}@host${index}.io`),
    );
    expect(usernames[1]).toBe(`${'x'.repeat(29)}2`);
    expect(usernames[9]).toBe(`${'x'.repeat(28)}10`);
    expect(new Set(usernames).size).toBe(10);
  });

  it('keeps the data, includes inactive people and writes nothing until a change', async () => {
    const old = version1(['ben@example.com', 'ben@example.org']);
    old.employees[0].status = 'inactive';
    const content = JSON.stringify(old);
    await write(content);

    const first = await JsonFileDataStore.open(file);
    const second = await JsonFileDataStore.open(file);
    expect(second.read()).toEqual(first.read());
    expect(first.read()).toEqual({
      ...old,
      version: 6,
      settings: { companyTimeZone: null },
      workLocations: [],
      departments: [{ id: 'd1', name: 'Engineering', positions: ['Staff'] }],
      employees: [
        { ...old.employees[0], username: 'ben', avatarVersion: null },
        { ...old.employees[1], username: 'ben2', avatarVersion: null },
      ],
    });
    expect(await fs.readFile(file, 'utf8')).toBe(content);
    await expect(fs.stat(`${file}.tmp`)).rejects.toThrow();

    await add(first, 'one');
    const saved = DatabaseSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')));
    expect(saved.version).toBe(6);
    expect(saved.employees.map((item) => item.username)).toEqual(['ben', 'ben2']);
    expect(saved.employees.map((item) => item.avatarVersion)).toEqual([null, null]);
    expect((await JsonFileDataStore.open(file)).read()).toEqual(first.read());
  });
});

describe('version 2 upgrade', () => {
  it('keeps everything, adds no picture and writes nothing until a change', async () => {
    const old = version2(['ben@example.com', 'ana@example.org']);
    old.employees[0].status = 'inactive';
    const content = JSON.stringify(old);
    await write(content);

    const store = await JsonFileDataStore.open(file);
    expect(store.read()).toEqual({
      ...old,
      version: 6,
      settings: { companyTimeZone: null },
      workLocations: [],
      departments: [{ id: 'd1', name: 'Engineering', positions: ['Staff'] }],
      employees: old.employees.map((item) => ({ ...item, avatarVersion: null })),
    });
    expect(await fs.readFile(file, 'utf8')).toBe(content);

    await add(store, 'one');
    const saved = DatabaseSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')));
    expect(saved.version).toBe(6);
    expect((await JsonFileDataStore.open(file)).read()).toEqual(store.read());
  });

  it('keeps the picture of a version 3 file', async () => {
    const old = version2(['ben@example.com'], { avatarVersion: VERSION });
    await write(JSON.stringify({ ...old, version: 3 }));
    const store = await JsonFileDataStore.open(file);
    expect(store.read().employees[0].avatarVersion).toBe(VERSION);
  });
});

describe('version 3 upgrade', () => {
  const at = '2026-01-01T00:00:00.000Z';

  interface Values {
    role?: string;
    status?: string;
    position?: string;
    departmentId?: string | null;
    managerId?: string | null;
  }

  function person(id: string, values: Values = {}) {
    return {
      id,
      name: id,
      email: `${id}@example.com`,
      username: `user-${id.toLowerCase()}`,
      passwordHash: 'hash',
      mustChangePassword: false,
      role: 'employee',
      status: 'active',
      position: 'Staff',
      departmentId: 'one',
      managerId: null,
      hireDate: '2024-03-04',
      phone: '',
      avatarVersion: null,
      createdAt: at,
      updatedAt: at,
      ...values,
    };
  }

  const departments = ['one', 'several', 'none', 'empty'].map((id) => ({ id, name: id }));

  async function upgraded(employees: ReturnType<typeof person>[]) {
    const content = JSON.stringify({ ...withoutSettings(), version: 3, departments, employees });
    await write(content);
    const first = await JsonFileDataStore.open(file);
    expect((await JsonFileDataStore.open(file)).read()).toEqual(first.read());
    expect(await fs.readFile(file, 'utf8')).toBe(content);
    return first;
  }

  it('collects the positions of each department, keeping the first spelling', async () => {
    const store = await upgraded([
      person('a', { position: 'tester' }),
      person('b', { position: 'Analyst', status: 'inactive' }),
      person('c', { position: 'Tester' }),
      person('d', { position: 'ANALYST' }),
      person('e', { position: '' }),
      person('f', { position: 'Loose', departmentId: null }),
      person('g', { position: 'TESTER', departmentId: 'several' }),
    ]);
    const db = store.read();
    expect(db.version).toBe(6);
    expect(db.departments.map((item) => [item.id, item.positions])).toEqual([
      ['one', ['Analyst', 'tester']],
      ['several', ['TESTER']],
      ['none', []],
      ['empty', []],
    ]);
    expect(db.employees.map((item) => item.position)).toEqual([
      'tester',
      'Analyst',
      'tester',
      'Analyst',
      '',
      'Loose',
      'TESTER',
    ]);
  });

  it('applies the automatic manager without touching updatedAt or the audit log', async () => {
    const store = await upgraded([
      person('boss', { role: 'manager' }),
      person('follower', { managerId: 'other' }),
      person('away', { status: 'inactive', managerId: 'other' }),
      person('hrPerson', { role: 'hr', managerId: 'other' }),
      person('first', { role: 'manager', departmentId: 'several' }),
      person('second', { role: 'manager', departmentId: 'several' }),
      person('chooser', { departmentId: 'several', managerId: 'other' }),
      person('loner', { departmentId: 'none', managerId: 'boss' }),
      person('other', { role: 'manager', departmentId: null }),
    ]);
    const managers = Object.fromEntries(
      store.read().employees.map((item) => [item.id, item.managerId]),
    );
    expect(managers).toEqual({
      boss: null,
      follower: 'boss',
      away: 'other',
      hrPerson: 'other',
      first: null,
      second: null,
      chooser: 'other',
      loner: 'boss',
      other: null,
    });
    expect(store.read().employees.every((item) => item.updatedAt === at)).toBe(true);
    expect(store.read().auditLog).toEqual([]);

    await add(store, 'new');
    expect(DatabaseSchema.parse(JSON.parse(await fs.readFile(file, 'utf8'))).version).toBe(6);
    expect((await JsonFileDataStore.open(file)).read()).toEqual(store.read());
  });

  it('keeps the manager of someone who would otherwise close a loop', async () => {
    // Made by hand: the department's manager reports to an employee of the department.
    const store = await upgraded([
      person('boss', { role: 'manager', managerId: 'looped' }),
      person('looped', { managerId: 'other' }),
      person('free', { managerId: 'other' }),
      person('other', { role: 'manager', departmentId: null }),
    ]);
    const managers = store.read().employees.map((item) => item.managerId);
    expect(managers).toEqual(['looped', 'other', 'boss', null]);
  });

  it('opens a department with more positions than a request may hold', async () => {
    const store = await upgraded(
      Array.from({ length: 51 }, (_, index) => person(`p${index}`, { position: `Job ${index}` })),
    );
    expect(store.read().departments[0].positions).toHaveLength(51);
  });
});

describe('version 4 upgrade', () => {
  it('keeps everything, chooses no zone and writes nothing until a change', async () => {
    const at = '2026-01-01T00:00:00.000Z';
    const old = {
      ...version2(['ben@example.com'], { avatarVersion: VERSION }),
      version: 4,
      departments: [{ id: 'd1', name: 'Engineering', positions: ['Recruiter', 'Staff'] }],
      attendance: [
        {
          id: 'a1',
          employeeId: 'e0',
          workDate: '2026-01-01',
          timeIn: at,
          timeOut: null,
          correction: null,
        },
      ],
      holidays: [{ id: 'h1', date: '2026-01-01', name: "New Year's Day" }],
    };
    const content = JSON.stringify(old);
    await write(content);

    const store = await JsonFileDataStore.open(file);
    expect((await JsonFileDataStore.open(file)).read()).toEqual(store.read());
    expect(store.read()).toEqual({
      ...old,
      version: 6,
      settings: { companyTimeZone: null },
      workLocations: [],
    });
    expect(await fs.readFile(file, 'utf8')).toBe(content);

    await add(store, 'one');
    const saved = DatabaseSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')));
    expect([saved.version, saved.settings]).toEqual([6, { companyTimeZone: null }]);
    expect((await JsonFileDataStore.open(file)).read()).toEqual(store.read());
  });
});

describe('version 5 upgrade', () => {
  it('keeps everything, the chosen zone included, and adds no work location', async () => {
    const old = version5({
      settings: { companyTimeZone: 'Asia/Manila' },
      departments: [{ id: 'd1', name: 'Engineering', positions: ['Staff'] }],
      holidays: [{ id: 'h1', date: '2027-01-01', name: "New Year's Day" }],
    });
    const content = JSON.stringify(old);
    await write(content);

    const store = await JsonFileDataStore.open(file);
    expect(store.read()).toEqual({ ...old, version: 6, workLocations: [] });
    expect(await fs.readFile(file, 'utf8')).toBe(content);

    const location = {
      id: 'w1',
      name: 'Head office',
      latitude: 14.5547,
      longitude: 121.0244,
      radiusMeters: 150,
    };
    await store.mutate((draft) => void draft.workLocations.push(location));
    const reopened = (await JsonFileDataStore.open(file)).read();
    expect(reopened).toEqual({ ...old, version: 6, workLocations: [location] });
  });
});

describe('time zone setting', () => {
  it('keeps a chosen zone on reopen', async () => {
    const store = await JsonFileDataStore.open(file);
    await store.mutate((draft) => void (draft.settings.companyTimeZone = 'America/Denver'));
    const reopened = await JsonFileDataStore.open(file);
    expect(reopened.read().settings).toEqual({ companyTimeZone: 'America/Denver' });
  });

  it('opens a file with a zone name this server does not know, and keeps it', async () => {
    const content = JSON.stringify({
      ...emptyDatabase(),
      settings: { companyTimeZone: 'Mars/Base' },
    });
    await write(content);
    const store = await JsonFileDataStore.open(file);
    expect(store.read().settings.companyTimeZone).toBe('Mars/Base');
    expect(await fs.readFile(file, 'utf8')).toBe(content);
  });
});
