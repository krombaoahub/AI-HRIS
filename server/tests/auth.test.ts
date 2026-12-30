import { CurrentUserSchema } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { emptyDatabase } from '../src/repositories/dataStore';
import { MemoryDataStore } from '../src/repositories/memoryDataStore';
import { bootstrapAdmin } from '../src/services/bootstrapService';
import { hashPassword, verifyPassword } from '../src/utils/password';
import { COST, createWorld, IDS, PASSWORD, type Reply, type World } from './helpers/world';

const login = (world: World, email: string, password = PASSWORD): Promise<Reply> =>
  world.call(null, 'post', '/auth/login', { email, password });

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
      email: 'employee@example.com',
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
  const admin = { name: 'Root', email: 'root@example.com', password: 'Bootstrap-Pass-1' };
  const options = { admin, companyTimeZone: 'Asia/Manila', scryptCost: COST };

  it('creates one only when there is no active admin', async () => {
    const store = new MemoryDataStore(emptyDatabase());
    expect(await bootstrapAdmin(store, { ...options, admin: undefined })).toBe('missing');
    expect(await bootstrapAdmin(store, options)).toBe('created');
    expect(await bootstrapAdmin(store, options)).toBe('exists');
    expect(store.read().employees).toHaveLength(1);
    expect(store.read().employees[0]).toMatchObject({ role: 'admin', mustChangePassword: true });
    expect(store.read().auditLog).toEqual([]);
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
