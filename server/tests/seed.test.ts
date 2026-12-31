import { managerRule, PositionsSchema } from '@app/shared';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { DatabaseSchema, emptyDatabase } from '../src/repositories/dataStore';
import { MemoryDataStore } from '../src/repositories/memoryDataStore';
import { SEED_ACCOUNTS } from '../src/services/seedData';
import { DEMO_PASSWORD, seedDatabase } from '../src/services/seedService';
import request from 'supertest';

const options = (at: string) => ({
  defaultTimeZone: 'Asia/Manila',
  nodeEnv: undefined,
  force: false,
  scryptCost: 1024,
  now: () => new Date(at),
});

async function seeded(at: string): Promise<MemoryDataStore> {
  const store = new MemoryDataStore(emptyDatabase());
  await seedDatabase(store, options(at));
  return store;
}

describe('seed', () => {
  // Year end, mid-year, a weekend and the days that push blocks across the year.
  it.each([
    '2026-12-29T02:00:00.000Z',
    '2026-12-31T02:00:00.000Z',
    '2026-12-16T02:00:00.000Z',
    '2027-06-12T02:00:00.000Z',
  ])('produces valid data that obeys the leave rules on %s', async (at) => {
    const db = (await seeded(at)).read();
    expect(() => DatabaseSchema.parse(db)).not.toThrow();
    expect(db.employees.map(({ username, email }) => ({ username, email }))).toEqual(SEED_ACCOUNTS);
    expect(db.employees.map((item) => item.username)).toEqual(
      ['admin', 'hr', 'manager', 'employee', 'ben', 'priya', 'sofia', 'sam', 'former'],
    );
    expect(db.employees).toHaveLength(9);
    for (const leave of db.leaveRequests) {
      expect(leave.startDate.slice(0, 4)).toBe(leave.endDate.slice(0, 4));
      expect(leave.days).toBeGreaterThan(0);
      const overlapping = db.leaveRequests.filter(
        (other) =>
          other.id !== leave.id &&
          other.employeeId === leave.employeeId &&
          other.status !== 'rejected' &&
          leave.status !== 'rejected' &&
          other.startDate <= leave.endDate &&
          leave.startDate <= other.endDate,
      );
      expect(overlapping).toEqual([]);
    }
    expect(db.attendance.filter((item) => item.timeOut === null)).toHaveLength(1);
    expect(db.attendance).toHaveLength(21);
  });

  it('puts every position in its department and follows the managers', async () => {
    const db = (await seeded('2026-12-29T02:00:00.000Z')).read();
    for (const employee of db.employees) {
      const department = db.departments.find((item) => item.id === employee.departmentId);
      expect(department?.positions).toContain(employee.position);
      if (employee.status === 'active') {
        const rule = managerRule(employee, db.employees);
        const manager = db.employees.find((item) => item.id === employee.managerId);
        if (rule.kind === 'fixed') {
          expect([employee.name, employee.managerId]).toEqual([employee.name, rule.managerId]);
        } else if (rule.kind === 'choice') {
          expect([employee.name, rule.managerIds]).toEqual([
            employee.name,
            expect.arrayContaining([employee.managerId]),
          ]);
        } else {
          // Free: no manager, or anyone active.
          expect([employee.name, employee.managerId === null || manager?.status === 'active']).toEqual([
            employee.name,
            true,
          ]);
        }
      }
    }
    for (const { positions } of db.departments) {
      expect(() => PositionsSchema.parse(positions)).not.toThrow();
      expect(positions).toEqual([...positions].sort());
    }
  });

  it('logs in and shows the calendar differences', async () => {
    const at = '2026-12-29T02:00:00.000Z';
    const app = createApp({
      store: await seeded(at),
      defaultTimeZone: 'Asia/Manila',
      scryptCost: 1024,
      now: () => new Date(at),
    });
    for (const identifier of ['admin', 'HR', 'hr@example.com', 'manager', 'employee']) {
      const reply = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier, password: DEMO_PASSWORD });
      expect([identifier, reply.status]).toEqual([identifier, 200]);
    }
    const calendarOf = async (email: string): Promise<string> => {
      const agent = request.agent(app);
      const login = await agent
        .post('/api/v1/auth/login')
        .send({ identifier: email, password: DEMO_PASSWORD });
      expect(login.status).toBe(200);
      const reply = await agent.get('/api/v1/calendar?from=2026-12-28&to=2027-02-28');
      return reply.text;
    };
    const elena = await calendarOf('employee@example.com');
    expect(elena).toContain('"kind":"absence"');
    expect(elena).not.toContain('Family visit');
    expect(elena).not.toContain('Medical check-up');
    const marco = await calendarOf('manager@example.com');
    for (const reason of ['Family visit', 'Family trip']) {
      expect(marco).toContain(reason);
    }
    // Priya is in Sales, so Sofia manages her.
    expect(marco).not.toContain('Medical check-up');
    expect(await calendarOf('sofia@example.com')).toContain('Medical check-up');
  });

  it('gives nobody a picture, and --force removes the old ones from the store', async () => {
    const at = '2026-12-29T02:00:00.000Z';
    const store = await seeded(at);
    expect(store.read().employees.every((item) => item.avatarVersion === null)).toBe(true);
    const versions = [
      '7d9f2c1e-3b5a-4c8d-9e0f-1a2b3c4d5e6f',
      '8e0a3d2f-4c6b-4d9e-af10-2b3c4d5e6f70',
    ];
    for (const version of versions) await store.avatars.write(version, Buffer.from('picture'));
    await store.mutate((draft) => {
      versions.forEach((version, index) => (draft.employees[index].avatarVersion = version));
    });

    await seedDatabase(store, { ...options(at), force: true });
    for (const version of versions) expect(await store.avatars.read(version)).toBeNull();

    // A picture that cannot be removed does not fail the seed.
    await store.mutate((draft) => void (draft.employees[0].avatarVersion = versions[0]));
    const remove = vi.spyOn(store.avatars, 'remove').mockRejectedValue(new Error('locked'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await seedDatabase(store, { ...options(at), force: true });
    expect(remove).toHaveBeenCalledWith(versions[0]);
    expect(log).toHaveBeenCalledTimes(1);
    remove.mockRestore();
    log.mockRestore();
  });

  it('resets the time zone setting with --force and dates the data in the default', async () => {
    // The 29th in Manila, still the 28th in Denver.
    const at = '2026-12-29T02:00:00.000Z';
    const store = await seeded(at);
    await store.mutate((draft) => void (draft.settings.companyTimeZone = 'America/Denver'));
    await seedDatabase(store, { ...options(at), force: true });
    const db = store.read();
    expect(db.settings).toEqual({ companyTimeZone: null });
    // Attendance starts at 09:00 in the default zone.
    expect(db.attendance.every((item) => item.timeIn.endsWith('T01:00:00.000Z'))).toBe(true);
    expect(db.attendance.map((item) => item.workDate).sort().pop()).toBe('2026-12-28');
  });

  it('refuses a used data file unless forced, and always in production', async () => {
    const store = await seeded('2026-12-29T02:00:00.000Z');
    const at = '2026-12-29T02:00:00.000Z';
    await expect(seedDatabase(store, options(at))).rejects.toThrow(/--force/);
    await seedDatabase(store, { ...options(at), force: true });
    expect(store.read().employees).toHaveLength(9);
    await expect(
      seedDatabase(new MemoryDataStore(), { ...options(at), force: true, nodeEnv: 'production' }),
    ).rejects.toThrow(/production/);
  });
});
