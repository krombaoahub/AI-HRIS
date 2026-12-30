import {
  ApiErrorSchema,
  AVATAR_MAX_BYTES,
  CurrentUserSchema,
  type CurrentUser,
  type Employee,
} from '@app/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { API, createWorld, data, IDS, UNKNOWN_ID, type Who, type World } from './helpers/world';

/** Start and end of a JPEG around filler; `fill` tells two pictures apart. */
function jpeg(size = 64, fill = 1): Buffer {
  const bytes = Buffer.alloc(size, fill);
  bytes.set([0xff, 0xd8, 0xff], 0);
  bytes.set([0xff, 0xd9], size - 2);
  return bytes;
}

const upload = (world: World, who: Who, picture: Buffer) =>
  world.call(who, 'put', '/profile/avatar', { image: picture.toString('base64') });

async function uploaded(world: World, who: Who, picture: Buffer = jpeg()): Promise<string> {
  const reply = await upload(world, who, picture);
  expect(reply.status).toBe(200);
  return data<CurrentUser>(reply).user.avatarVersion as string;
}

const urlOf = (who: Who, version: string): string => `/employees/${IDS[who]}/avatar?v=${version}`;

const versionOf = (world: World, who: Who): string | null =>
  world.store.read().employees.find((item) => item.id === IDS[who])?.avatarVersion ?? null;

/** A GET that keeps the body as bytes. */
function fetchPicture(world: World, who: Who, url: string) {
  return request(world.app)
    .get(`${API}${url}`)
    .set('Cookie', `hris_session=${world.tokens[who]}`)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
}

/** Watches what the world's picture store is asked to do. */
function spyOnAvatars(world: World) {
  return {
    write: vi.spyOn(world.store.avatars, 'write'),
    remove: vi.spyOn(world.store.avatars, 'remove'),
  };
}

describe('upload', () => {
  it('returns the current user with a new version, and serves the same bytes', async () => {
    const world = await createWorld();
    const picture = jpeg(500, 7);
    const reply = await upload(world, 'employee', picture);
    expect(reply.status).toBe(200);
    const current = CurrentUserSchema.parse(reply.body.data);
    expect(current.user.id).toBe(IDS.employee);
    expect(current.user.avatarVersion).not.toBeNull();
    expect(current.user.updatedAt).toBe(world.clock.now.toISOString());
    expect(reply.text).not.toContain(picture.toString('base64'));

    const version = current.user.avatarVersion as string;
    const served = await fetchPicture(world, 'employee', urlOf('employee', version));
    expect(served.status).toBe(200);
    expect(picture.equals(served.body as Buffer)).toBe(true);
  });

  it.each(['employee', 'manager', 'hr', 'admin'] as const)('works for %s', async (who) => {
    const world = await createWorld();
    await uploaded(world, who);
    expect(versionOf(world, who)).not.toBeNull();
  });

  it('accepts exactly the largest size, and refuses more', async () => {
    const world = await createWorld();
    await uploaded(world, 'employee', jpeg(AVATAR_MAX_BYTES));

    const larger = await upload(world, 'employee', jpeg(AVATAR_MAX_BYTES + 3));
    expect(larger.status).toBe(400);
    expect(larger.body.code).toBe('VALIDATION_ERROR');
    expect(larger.body.details?.map((item) => item.field)).toContain('image');

    const huge = await world.call('employee', 'put', '/profile/avatar', {
      image: 'A'.repeat(104_000),
    });
    expect(huge.status).toBe(413);
    expect(huge.body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  const valid = jpeg(5).toString('base64');
  it.each<[string, unknown]>([
    ['missing', {}],
    ['empty', { image: '' }],
    ['a data URL', { image: `data:image/jpeg;base64,${valid}` }],
    ['a line break', { image: `${valid.slice(0, 4)}\n${valid.slice(4)}` }],
    ['wrong padding', { image: valid.replace(/=+$/, '') }],
    ['the URL-safe alphabet', { image: '_9j_2Q==' }],
    ['unused bits that are not zero', { image: '/9j/2R==' }],
    ['an extra key', { image: valid, id: IDS.ben }],
    ['not text', { image: 1 }],
  ])('refuses %s as invalid input', async (_name, body) => {
    const world = await createWorld();
    const spies = spyOnAvatars(world);
    const reply = await world.call('employee', 'put', '/profile/avatar', body);
    expect(reply.status).toBe(400);
    expect(reply.body.code).toBe('VALIDATION_ERROR');
    expect(() => ApiErrorSchema.parse(reply.body)).not.toThrow();
    expect(spies.write).not.toHaveBeenCalled();
  });

  it.each<[string, Buffer]>([
    ['PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['GIF', Buffer.from('GIF89a;')],
    ['SVG text', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['a cut-off JPEG', jpeg(64).slice(0, 40)],
    ['only a start', Buffer.from([0xff, 0xd8, 0xff])],
  ])('refuses %s and keeps the old picture', async (_name, bytes) => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');
    const spies = spyOnAvatars(world);

    const reply = await upload(world, 'employee', bytes);
    expect(reply.status).toBe(400);
    expect(reply.body.code).toBe('INVALID_IMAGE');
    expect(versionOf(world, 'employee')).toBe(version);
    expect(spies.write).not.toHaveBeenCalled();
    expect(spies.remove).not.toHaveBeenCalled();
    expect((await fetchPicture(world, 'employee', urlOf('employee', version))).status).toBe(200);
  });

  it('needs the JSON content type', async () => {
    const world = await createWorld();
    const reply = await request(world.app)
      .put(`${API}/profile/avatar`)
      .set('Cookie', `hris_session=${world.tokens.employee}`)
      .set('Content-Type', 'image/jpeg')
      .send(jpeg());
    expect(reply.status).toBe(415);
  });
});

describe('change and remove', () => {
  it('replaces the picture under a new version', async () => {
    const world = await createWorld();
    const first = await uploaded(world, 'employee', jpeg(64, 1));
    const second = await uploaded(world, 'employee', jpeg(64, 2));
    expect(second).not.toBe(first);
    expect(await world.store.avatars.read(first)).toBeNull();
    expect((await world.call('employee', 'get', urlOf('employee', first))).status).toBe(404);
    const served = await fetchPicture(world, 'employee', urlOf('employee', second));
    expect(jpeg(64, 2).equals(served.body as Buffer)).toBe(true);
  });

  it('removes the picture, and a second time changes nothing', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');

    const reply = await world.call('employee', 'delete', '/profile/avatar');
    expect(reply.status).toBe(200);
    expect(CurrentUserSchema.parse(reply.body.data).user.avatarVersion).toBeNull();
    expect(await world.store.avatars.read(version)).toBeNull();
    const gone = await world.call('employee', 'get', urlOf('employee', version));
    expect([gone.status, gone.body.code]).toEqual([404, 'AVATAR_NOT_FOUND']);

    const entries = world.store.read().auditLog.length;
    const mutate = vi.spyOn(world.store, 'mutate');
    const again = await world.call('employee', 'delete', '/profile/avatar');
    expect(again.status).toBe(200);
    expect(data<CurrentUser>(again).user.avatarVersion).toBeNull();
    expect(mutate).not.toHaveBeenCalled();
    expect(world.store.read().auditLog).toHaveLength(entries);
  });

  it('records one of two removals made at once', async () => {
    const world = await createWorld();
    await uploaded(world, 'employee');
    const replies = await Promise.all([
      world.call('employee', 'delete', '/profile/avatar'),
      world.call('employee', 'delete', '/profile/avatar'),
    ]);
    expect(replies.map((item) => item.status)).toEqual([200, 200]);
    expect(world.store.read().auditLog).toHaveLength(2);
  });

  it('leaves exactly the current picture after two uploads at once', async () => {
    const world = await createWorld();
    const spies = spyOnAvatars(world);
    const replies = await Promise.all([
      upload(world, 'employee', jpeg(64, 1)),
      upload(world, 'employee', jpeg(64, 2)),
    ]);
    expect(replies.map((item) => item.status)).toEqual([200, 200]);
    const written = spies.write.mock.calls.map(([version]) => version);
    const stored = await Promise.all(
      written.map(async (version) => ((await world.store.avatars.read(version)) ? version : null)),
    );
    expect(written).toHaveLength(2);
    expect(stored.filter(Boolean)).toEqual([versionOf(world, 'employee')]);
  });

  it('removes the new picture when saving fails, and keeps the old one', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee', jpeg(64, 1));
    const spies = spyOnAvatars(world);
    vi.spyOn(world.store, 'mutate').mockRejectedValueOnce(new Error('disk full'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const reply = await upload(world, 'employee', jpeg(64, 2));
    log.mockRestore();
    expect([reply.status, reply.body.code]).toEqual([500, 'INTERNAL_ERROR']);
    const added = spies.write.mock.calls[0][0];
    expect(await world.store.avatars.read(added)).toBeNull();
    expect(versionOf(world, 'employee')).toBe(version);
    expect((await fetchPicture(world, 'employee', urlOf('employee', version))).status).toBe(200);
  });

  it('keeps the old picture when writing the new one fails', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');
    vi.spyOn(world.store.avatars, 'write').mockRejectedValueOnce(new Error('disk full'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reply = await upload(world, 'employee', jpeg(64, 2));
    log.mockRestore();
    expect(reply.status).toBe(500);
    expect(versionOf(world, 'employee')).toBe(version);
    expect(world.store.read().auditLog).toHaveLength(1);
  });

  it('answers normally when the old picture cannot be removed', async () => {
    const world = await createWorld();
    await uploaded(world, 'employee');
    vi.spyOn(world.store.avatars, 'remove').mockRejectedValue(new Error('locked'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await upload(world, 'employee', jpeg(64, 2))).status).toBe(200);
    expect((await world.call('employee', 'delete', '/profile/avatar')).status).toBe(200);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});

describe('serving', () => {
  it('sends the image headers', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');
    const reply = await fetchPicture(world, 'employee', urlOf('employee', version));
    expect(reply.headers['content-type']).toBe('image/jpeg');
    expect(reply.headers['cache-control']).toBe('private, no-cache');
    expect(reply.headers['etag']).toBe(`"${version}"`);
    expect(reply.headers['x-content-type-options']).toBe('nosniff');
  });

  it('answers 304 only after the session and visibility checks', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');
    const url = `${API}${urlOf('employee', version)}`;
    const conditional = (token?: string) => {
      const pending = request(world.app).get(url).set('If-None-Match', `"${version}"`);
      return token ? pending.set('Cookie', `hris_session=${token}`) : pending;
    };

    const fresh = await conditional(world.tokens.ben);
    expect(fresh.status).toBe(304);
    expect(fresh.text).toBe('');
    expect((await conditional()).status).toBe(401);

    await world.call('hr', 'post', `/employees/${IDS.employee}/deactivate`);
    expect((await conditional(world.tokens.ben)).status).toBe(404);
  });

  it('answers HEAD', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee', jpeg(64));
    const reply = await request(world.app)
      .head(`${API}${urlOf('employee', version)}`)
      .set('Cookie', `hris_session=${world.tokens.ben}`);
    expect(reply.status).toBe(200);
    expect(reply.headers['content-length']).toBe('64');
    expect(reply.headers['etag']).toBe(`"${version}"`);
  });

  it.each(['', '?v=', '?v=1', `?v=${UNKNOWN_ID}&x=1`, `?v=${UNKNOWN_ID}&v=${UNKNOWN_ID}`])(
    'needs one valid version: "%s"',
    async (query) => {
      const world = await createWorld();
      const reply = await world.call('employee', 'get', `/employees/${IDS.ben}/avatar${query}`);
      expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
    },
  );

  it('answers 404 with its code and without caching', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');
    const check = async (url: string, code: string): Promise<void> => {
      const reply = await world.call('ben', 'get', url);
      expect([url, reply.status, reply.body.code]).toEqual([url, 404, code]);
      expect(reply.headers['cache-control']).toBe('no-store');
      expect(reply.headers['etag']).toBeUndefined();
    };
    await check(`/employees/${UNKNOWN_ID}/avatar?v=${version}`, 'EMPLOYEE_NOT_FOUND');
    await check(urlOf('ben', version), 'AVATAR_NOT_FOUND');
    await check(urlOf('employee', UNKNOWN_ID), 'AVATAR_NOT_FOUND');
    // A picture file that has gone missing.
    await world.store.avatars.remove(version);
    await check(urlOf('employee', version), 'AVATAR_NOT_FOUND');
  });

  it('hides the picture of a person the employee cannot see', async () => {
    const world = await createWorld();
    for (const who of ['sam', 'sofia'] as const) {
      const version = await uploaded(world, who);
      const reply = await world.call('employee', 'get', urlOf(who, version));
      expect([who, reply.status, reply.body.code]).toEqual([who, 404, 'EMPLOYEE_NOT_FOUND']);
      // sofia manages colin, and sam is in the department of priya.
      const viewer = who === 'sofia' ? 'colin' : 'priya';
      expect((await fetchPicture(world, viewer, urlOf(who, version))).status).toBe(200);
    }
  });

  it('shows a deactivated person only to account managers', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'ben');
    expect((await fetchPicture(world, 'employee', urlOf('ben', version))).status).toBe(200);
    await world.call('hr', 'post', `/employees/${IDS.ben}/deactivate`);

    for (const who of ['employee', 'manager'] as const) {
      const reply = await world.call(who, 'get', urlOf('ben', version));
      expect([reply.status, reply.body.code]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
    }
    for (const who of ['hr', 'admin'] as const) {
      expect((await fetchPicture(world, who, urlOf('ben', version))).status).toBe(200);
    }
  });

  it('gives the version in the list, the details and /auth/me', async () => {
    const world = await createWorld();
    const version = await uploaded(world, 'employee');

    const list = data<Employee[]>(await world.call('ben', 'get', '/employees'));
    const listed = list.find((item) => item.id === IDS.employee);
    expect([listed?.access, listed?.avatarVersion]).toEqual(['basic', version]);
    expect(list.find((item) => item.id === IDS.ben)?.avatarVersion).toBeNull();
    const details = await world.call('hr', 'get', `/employees/${IDS.employee}`);
    expect(data<Employee>(details).avatarVersion).toBe(version);
    const me = await world.call('employee', 'get', '/auth/me');
    expect(data<CurrentUser>(me).user.avatarVersion).toBe(version);
  });

  it('cannot be set through the employee endpoints', async () => {
    const world = await createWorld();
    const reply = await world.call('hr', 'patch', `/employees/${IDS.employee}`, {
      avatarVersion: UNKNOWN_ID,
    });
    expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
    expect(versionOf(world, 'employee')).toBeNull();
  });
});

describe('audit', () => {
  it('records each upload and removal, without the version or the picture', async () => {
    const world = await createWorld();
    const picture = jpeg();
    const version = await uploaded(world, 'employee', picture);
    await world.call('employee', 'delete', '/profile/avatar');

    const entries = world.store.read().auditLog;
    expect(entries.map((item) => item.summary)).toEqual([
      'Updated Elena Garcia: profile picture',
      'Updated Elena Garcia: profile picture removed',
    ]);
    for (const entry of entries) {
      expect(entry).toMatchObject({
        action: 'employee.updated',
        actorId: IDS.employee,
        targetId: IDS.employee,
      });
    }
    const text = JSON.stringify(entries);
    expect(text).not.toContain(version);
    expect(text).not.toContain(picture.toString('base64'));
  });
});
