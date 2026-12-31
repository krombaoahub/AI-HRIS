import { CurrentUserSchema } from '@app/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { emptyDatabase } from '../src/repositories/dataStore';
import { MemoryDataStore } from '../src/repositories/memoryDataStore';
import { bootstrapAdmin } from '../src/services/bootstrapService';
import { hashPassword, verifyPassword } from '../src/utils/password';
import { COST, createWorld, IDS, PASSWORD, type Reply, type World } from './helpers/world';

const login = (world: World, identifier: string, password = PASSWORD): Promise<Reply> =>
  world.call(null, 'post', '/auth/login', { identifier, password });

const tokenOf = (reply: Reply): string =>
  /hris_session=([0-9a-f]{64})/.exec(String(reply.headers['set-cookie']))?.[1] ?? '';

describe('passwords', () => {
  it('are stored with their scrypt parameters and a fresh salt', async () => {
    const first = await hashPassword(PASSWORD, COST);
    const second = await hashPassword(PASSWORD, COST);
    expect(first).toMatch(/^scrypt\$1024\$8\$1\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword(PASSWORD, first)).toBe(true);
    expect(await verifyPassword('wrong', first)).toBe(false);
  });
});

describe('login', () => {
  it('returns the current user and sets a safe cookie', async () => {
    const world = await createWorld();
    const reply = await login(world, '  EMPLOYEE@example.com ');
    expect(reply.status).toBe(200);
    const user = CurrentUserSchema.parse(reply.body.data);
    expect(user).toMatchObject({ today: '2026-12-29', companyTimeZone: 'Asia/Manila' });
    const cookie = String(reply.headers['set-cookie']);
    for (const part of ['HttpOnly', 'SameSite=Strict', 'Path=/api', 'Max-Age=43200']) {
      expect(cookie).toContain(part);
    }
    expect(cookie).not.toContain('Secure');
    expect(reply.headers['cache-control']).toBe('no-store');
    expect((await world.call({ token: tokenOf(reply) }, 'get', '/auth/me')).status).toBe(200);
  });

  it.each(['employee@example.com', ' EMPLOYEE@Example.com ', 'employee', '  EmPloYee '])(
    'accepts the email or the username: "%s"',
    async (identifier) => {
      const world = await createWorld();
      const reply = await login(world, identifier);
      expect(reply.status).toBe(200);
      const { user } = CurrentUserSchema.parse(reply.body.data);
      expect([user.id, user.username]).toEqual([IDS.employee, 'employee']);
      const audit = world.store.read().auditLog;
      expect(audit.map((item) => item.summary)).toEqual(['Elena Garcia signed in']);
    },
  );

  it('does not check the format of the identifier, only its presence and length', async () => {
    const world = await createWorld();
    expect((await login(world, 'not@an@email')).body.code).toBe('INVALID_CREDENTIALS');
    for (const identifier of ['   ', 'a'.repeat(255)]) {
      expect((await login(world, identifier)).body.code).toBe('VALIDATION_ERROR');
    }
    const old = await world.call(null, 'post', '/auth/login', {
      email: 'employee@example.com',
      password: PASSWORD,
    });
    expect([old.status, old.body.code]).toEqual([400, 'VALIDATION_ERROR']);
  });

  it('marks the cookie Secure when configured, and clears it with the same attributes', async () => {
    const world = await createWorld({ cookieSecure: true });
    expect(String((await login(world, 'hr@example.com')).headers['set-cookie'])).toContain('Secure');
    const out = await world.call('hr', 'post', '/auth/logout');
    const cleared = String(out.headers['set-cookie']);
    for (const part of ['hris_session=;', 'Path=/api', 'HttpOnly', 'Secure', 'SameSite=Strict']) {
      expect(cleared).toContain(part);
    }
  });

  it('replaces a session sent along and never reuses its token', async () => {
    const world = await createWorld();
    const reply = await world.call('employee', 'post', '/auth/login', {
      identifier: 'employee@example.com',
      password: PASSWORD,
    });
    expect(tokenOf(reply)).not.toBe(world.tokens.employee);
    expect((await world.call('employee', 'get', '/auth/me')).status).toBe(401);
  });

  it('purges expired sessions', async () => {
    const world = await createWorld();
    world.addSession(IDS.ben);
    await world.store.mutate((draft) => {
      draft.sessions[0].expiresAt = '2026-12-01T00:00:00.000Z';
    });
    const before = world.store.read().sessions.length;
    await login(world, 'hr@example.com');
    expect(world.store.read().sessions.length).toBe(before);
  });

  it('answers unknown, wrong and deactivated the same way', async () => {
    const world = await createWorld();
    await world.call('hr', 'post', `/employees/${IDS.ben}/deactivate`);
    const replies = [
      await login(world, 'nobody@example.com'),
      await login(world, 'nobody'),
      await login(world, 'employee', 'wrong password'),
      await login(world, 'ben'),
      await login(world, 'employee@example.com', 'wrong password'),
      await login(world, 'ben@example.com'),
    ];
    for (const reply of replies) {
      expect(reply.status).toBe(401);
      expect(reply.body).toEqual(replies[0].body);
      expect(reply.headers['set-cookie']).toBeUndefined();
    }
  });

  it('throttles after five failures, even for the right password, then recovers', async () => {
    const world = await createWorld();
    for (let index = 0; index < 5; index += 1) {
      expect((await login(world, 'employee@example.com', 'wrong')).status).toBe(401);
    }
    world.clock.now = new Date(world.clock.now.getTime() + 60_000);
    const blocked = await login(world, 'employee@example.com');
    expect([blocked.status, blocked.body.code]).toEqual([429, 'TOO_MANY_ATTEMPTS']);
    expect(blocked.headers['retry-after']).toBe('840');
    expect((await login(world, 'ben@example.com')).status).toBe(200);
    world.clock.now = new Date(world.clock.now.getTime() + 840_000);
    expect((await login(world, 'employee@example.com')).status).toBe(200);
  });

  it('cannot be beaten by parallel guesses', async () => {
    const world = await createWorld();
    const replies = await Promise.all(
      Array.from({ length: 12 }, () => login(world, 'employee@example.com', 'wrong')),
    );
    expect(replies.filter((reply) => reply.status === 401)).toHaveLength(5);
    expect(replies.filter((reply) => reply.status === 429)).toHaveLength(7);
  });

  it('clears the failure count on success', async () => {
    const world = await createWorld();
    for (let round = 0; round < 2; round += 1) {
      for (let index = 0; index < 4; index += 1) await login(world, 'hr@example.com', 'wrong');
      expect((await login(world, 'hr@example.com')).status).toBe(200);
    }
  });
});

describe('login throttle across email and username', () => {
  const EMAIL = 'employee@example.com';
  const rejected = [401, 'INVALID_CREDENTIALS'];
  const refused = [429, 'TOO_MANY_ATTEMPTS'];
  const outcome = (reply: Reply): [number, string | undefined] => [reply.status, reply.body.code];
  const fail = async (world: World, identifier: string, times: number): Promise<void> => {
    for (let index = 0; index < times; index += 1) {
      expect(outcome(await login(world, identifier, 'wrong'))).toEqual(rejected);
    }
  };
  const advance = (world: World, ms: number): void => {
    world.clock.now = new Date(world.clock.now.getTime() + ms);
  };

  it('gives one account five password checks however the names are mixed', async () => {
    const world = await createWorld();
    await fail(world, EMAIL, 3);
    await fail(world, 'Employee', 2);
    for (const identifier of [EMAIL, 'employee']) {
      const reply = await login(world, identifier);
      expect(outcome(reply)).toEqual(rejected);
      expect(reply.headers['retry-after']).toBeUndefined();
      expect(reply.headers['set-cookie']).toBeUndefined();
    }
    expect((await login(world, 'ben')).status).toBe(200);
    advance(world, 15 * 60_000);
    expect((await login(world, 'employee')).status).toBe(200);
  });

  it('does not reveal by a 429 that two names belong together', async () => {
    const world = await createWorld();
    await fail(world, EMAIL, 5);
    expect(outcome(await login(world, EMAIL))).toEqual(refused);
    // The other name of the account behaves like a name that does not exist.
    for (let index = 0; index < 5; index += 1) {
      expect(outcome(await login(world, 'employee'))).toEqual(rejected);
      expect(outcome(await login(world, 'nobody'))).toEqual(rejected);
    }
    for (const identifier of ['employee', 'nobody']) {
      const sixth = await login(world, identifier);
      expect(outcome(sixth)).toEqual(refused);
      expect(sixth.headers['retry-after']).toBe('900');
    }
  });

  it.each(['employee', EMAIL, 'nobody', 'nobody@example.com'])(
    'refuses the sixth attempt with %s',
    async (identifier) => {
      const world = await createWorld();
      await fail(world, identifier, 5);
      expect(outcome(await login(world, identifier))).toEqual(refused);
    },
  );

  it('does not count refused attempts against the account', async () => {
    const world = await createWorld();
    await fail(world, EMAIL, 5);
    advance(world, 10 * 60_000);
    for (let index = 0; index < 5; index += 1) {
      expect(outcome(await login(world, EMAIL))).toEqual(refused);
    }
    // Had those counted, the account would still be full after its own window.
    advance(world, 5 * 60_000);
    expect((await login(world, EMAIL)).status).toBe(200);
  });

  it.each(['employee', EMAIL])('clears both names on success by %s', async (identifier) => {
    const world = await createWorld();
    await fail(world, EMAIL, 2);
    await fail(world, 'employee', 2);
    expect((await login(world, identifier)).status).toBe(200);
    // Four more by one name fit only if its counter and the account's were both cleared.
    await fail(world, EMAIL, 4);
    expect((await login(world, EMAIL)).status).toBe(200);
    await fail(world, 'employee', 4);
    expect((await login(world, 'employee')).status).toBe(200);
  });

  it('holds against parallel guesses by both names', async () => {
    const world = await createWorld();
    const replies = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        login(world, index % 2 ? 'employee' : EMAIL, index < 5 ? 'wrong' : PASSWORD),
      ),
    );
    // Only the first five reach the real hash; the right password comes too late.
    expect(replies.map(outcome)).toEqual(Array.from({ length: 10 }, () => rejected));
  });
});

describe('logout', () => {
  it('ends the session and succeeds without one', async () => {
    const world = await createWorld();
    expect((await world.call('employee', 'post', '/auth/logout')).status).toBe(204);
    expect((await world.call('employee', 'get', '/auth/me')).status).toBe(401);
    expect((await world.call(null, 'post', '/auth/logout')).status).toBe(204);
  });
});

describe('changing the password', () => {
  const change = (world: World, currentPassword: string): Promise<Reply> =>
    world.call('employee', 'post', '/auth/change-password', {
      currentPassword,
      newPassword: 'Brand-New-Pass-9',
    });

  it('clears the forced change and works for the next login', async () => {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.employee)!.mustChangePassword = true;
    });
    expect((await world.call('employee', 'get', '/dashboard')).body.code).toBe(
      'PASSWORD_CHANGE_REQUIRED',
    );
    expect((await change(world, PASSWORD)).status).toBe(204);
    expect((await world.call('employee', 'get', '/dashboard')).status).toBe(200);
    expect((await login(world, 'employee@example.com')).status).toBe(401);
    expect((await login(world, 'employee@example.com', 'Brand-New-Pass-9')).status).toBe(200);
  });

  it('is throttled per employee until a reset clears it', async () => {
    const world = await createWorld();
    for (let index = 0; index < 5; index += 1) {
      expect((await change(world, 'wrong')).body.code).toBe('INVALID_CURRENT_PASSWORD');
    }
    expect((await change(world, PASSWORD)).status).toBe(429);
    await world.call('hr', 'post', `/employees/${IDS.employee}/reset-password`, {
      temporaryPassword: PASSWORD,
    });
    world.tokens.employee = tokenOf(await login(world, 'employee@example.com'));
    expect((await change(world, PASSWORD)).status).toBe(204);
  });
});

describe('profile', () => {
  it('changes only the phone', async () => {
    const world = await createWorld();
    const reply = await world.call('employee', 'patch', '/profile', { phone: '+63 2 1234' });
    expect(CurrentUserSchema.parse(reply.body.data).user.phone).toBe('+63 2 1234');
  });
});

describe('first admin and configuration', () => {
  const admin = {
    name: 'Root',
    email: 'root@example.com',
    username: 'root',
    password: 'Bootstrap-Pass-1',
  };
  const options = { admin, defaultTimeZone: 'Asia/Manila', scryptCost: COST };

  it('creates one only when there is no active admin', async () => {
    const store = new MemoryDataStore(emptyDatabase());
    expect(await bootstrapAdmin(store, { ...options, admin: undefined })).toBe('missing');
    expect(await bootstrapAdmin(store, options)).toBe('created');
    expect(await bootstrapAdmin(store, options)).toBe('exists');
    expect(store.read().employees).toHaveLength(1);
    expect(store.read().employees[0]).toMatchObject({ role: 'admin', mustChangePassword: true });
    expect(store.read().auditLog).toEqual([]);
  });

  it.each([
    [null, '2026-12-29'],
    // Still the 28th in Honolulu.
    ['Pacific/Honolulu', '2026-12-28'],
    // A zone this server does not know falls back to the default.
    ['Mars/Base', '2026-12-29'],
  ])('hires on today in the stored zone %s', async (companyTimeZone, hireDate) => {
    const store = new MemoryDataStore({ ...emptyDatabase(), settings: { companyTimeZone } });
    await bootstrapAdmin(store, { ...options, now: () => new Date('2026-12-29T02:00:00.000Z') });
    expect(store.read().employees[0].hireDate).toBe(hireDate);
  });

  it('fails when the email is taken by a non-admin', async () => {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.admin)!.status = 'inactive';
    });
    await expect(
      bootstrapAdmin(world.store, {
        ...options,
        admin: { ...admin, email: 'hr@example.com' },
      }),
    ).rejects.toThrow(/already used/);
  });

  it('fails when the username is taken', async () => {
    const world = await createWorld();
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.admin)!.status = 'inactive';
    });
    const before = world.store.read().employees.length;
    await expect(
      bootstrapAdmin(world.store, { ...options, admin: { ...admin, username: 'hr' } }),
    ).rejects.toThrow(/BOOTSTRAP_ADMIN_USERNAME is already used/);
    expect(world.store.read().employees).toHaveLength(before);
  });

  it.each([
    [undefined, 'admin'],
    [' Root.Admin ', 'root.admin'],
  ])('signs the bootstrap admin in, given the username %s', async (given, username) => {
    const config = loadConfig({
      BOOTSTRAP_ADMIN_NAME: admin.name,
      BOOTSTRAP_ADMIN_EMAIL: admin.email,
      BOOTSTRAP_ADMIN_PASSWORD: admin.password,
      BOOTSTRAP_ADMIN_USERNAME: given,
    });
    const store = new MemoryDataStore(emptyDatabase());
    await bootstrapAdmin(store, { ...options, admin: config.bootstrapAdmin });
    expect(store.read().employees[0].username).toBe(username);
    const app = createApp({ store, defaultTimeZone: 'Asia/Manila', scryptCost: COST });
    for (const identifier of [username, admin.email]) {
      const reply = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier, password: admin.password });
      expect(reply.status).toBe(200);
    }
  });

  it('takes the default time zone from COMPANY_TIMEZONE, else from the server', () => {
    expect(loadConfig({ COMPANY_TIMEZONE: 'Europe/Paris' }).defaultTimeZone).toBe('Europe/Paris');
    expect(loadConfig({}).defaultTimeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  });

  it('reads defaults and rejects bad values without printing them', () => {
    expect(loadConfig({})).toMatchObject({
      port: 4100,
      host: '127.0.0.1',
      cookieSecure: false,
      sessionTtlMs: 43_200_000,
    });
    expect(() => loadConfig({ PORT: '0' })).toThrow(/PORT/);
    expect(() => loadConfig({ COMPANY_TIMEZONE: 'Mars/Base' })).toThrow(/COMPANY_TIMEZONE/);
    expect(() => loadConfig({ COOKIE_SECURE: 'yes' })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ BOOTSTRAP_ADMIN_NAME: 'Root' })).toThrow(/all of/);
    expect(() => loadConfig({ BOOTSTRAP_ADMIN_USERNAME: 'a@b' })).toThrow(
      /BOOTSTRAP_ADMIN_USERNAME/,
    );
    expect(loadConfig({ BOOTSTRAP_ADMIN_USERNAME: 'root' }).bootstrapAdmin).toBeUndefined();
    let message = '';
    try {
      loadConfig({ BOOTSTRAP_ADMIN_PASSWORD: 'short' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('BOOTSTRAP_ADMIN_PASSWORD');
    expect(message).not.toContain('short:');
  });
});
