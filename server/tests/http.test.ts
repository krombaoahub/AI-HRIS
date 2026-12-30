import { ApiErrorSchema } from '@app/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { API, createWorld, type World } from './helpers/world';

async function rawPost(world: World, contentType: string | null, body: string) {
  let pending = request(world.app)
    .post(`${API}/departments`)
    .set('Cookie', `hris_session=${world.tokens.hr}`);
  if (contentType) pending = pending.set('Content-Type', contentType);
  const reply = await pending.send(body);
  ApiErrorSchema.parse(reply.body);
  return [reply.status, (reply.body as { code: string }).code];
}

describe('HTTP behaviour', () => {
  it('maps body problems to their codes', async () => {
    const world = await createWorld();
    const json = 'application/json';
    expect(await rawPost(world, json, '{bad')).toEqual([400, 'INVALID_JSON']);
    expect(await rawPost(world, json, '"text"')).toEqual([400, 'INVALID_JSON']);
    expect(await rawPost(world, json, `{"name":"${'x'.repeat(120_000)}"}`)).toEqual([
      413,
      'PAYLOAD_TOO_LARGE',
    ]);
    expect(await rawPost(world, 'text/plain', '{}')).toEqual([415, 'UNSUPPORTED_MEDIA_TYPE']);
    expect(await rawPost(world, `${json}; charset=klingon`, '{}')).toEqual([
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    ]);
    expect(await rawPost(world, null, '')).toEqual([415, 'UNSUPPORTED_MEDIA_TYPE']);
    expect(await rawPost(world, json, '')).toEqual([400, 'VALIDATION_ERROR']);
  });

  it('requires the content type on bodyless action posts and logout', async () => {
    const world = await createWorld();
    for (const url of ['/attendance/time-in', '/auth/logout']) {
      const reply = await request(world.app)
        .post(`${API}${url}`)
        .set('Cookie', `hris_session=${world.tokens.employee}`);
      expect(reply.status).toBe(415);
    }
    expect(world.store.read().attendance).toEqual([]);
  });

  it('describes validation errors field by field', async () => {
    const world = await createWorld();
    const reply = await world.call('hr', 'post', '/holidays', { date: 'x', name: '' });
    expect(reply.body.details).toEqual(
      expect.arrayContaining([{ field: 'name', message: 'Name is required' }]),
    );
    const params = await world.call('hr', 'get', '/employees/not-an-id');
    expect(params.body.message).toBe('id: Must be a valid id');
    const bad = await world.call('hr', 'get', '/employees/%ZZ');
    expect([bad.status, bad.body.code]).toEqual([400, 'BAD_REQUEST']);
  });

  it('answers unknown routes and methods with 404, also signed out', async () => {
    const world = await createWorld();
    for (const reply of [
      await world.call(null, 'get', '/nothing'),
      await world.call(null, 'get', '/api/v2/employees'),
      await world.call(null, 'delete', '/employees'),
      await world.call(null, 'put', '/profile'),
      await request(world.app).options(`${API}/employees`),
    ]) {
      expect(reply.status).toBe(404);
      expect(ApiErrorSchema.parse(reply.body).code).toBe('ROUTE_NOT_FOUND');
    }
  });

  it('serves HEAD like GET and sends no identifying or caching headers', async () => {
    const world = await createWorld();
    const head = await request(world.app)
      .head(`${API}/departments`)
      .set('Cookie', `hris_session=${world.tokens.employee}`);
    expect(head.status).toBe(200);
    expect(head.headers['cache-control']).toBe('no-store');
    expect(head.headers['x-content-type-options']).toBe('nosniff');
    expect(head.headers['x-powered-by']).toBeUndefined();
    expect(head.headers.etag).toBeUndefined();
    expect(head.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('logs the path without query, body or cookie', async () => {
    const lines: string[] = [];
    const world = await createWorld({ logRequest: (line) => lines.push(line) });
    await world.call('employee', 'get', '/employees?search=private');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^GET \/api\/v1\/employees 200 \d+\.\dms$/);
  });

  it('hides the message of unexpected errors', async () => {
    const world = await createWorld();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(world.store, 'mutate').mockRejectedValueOnce(new Error('disk C:/secret is full'));
    const reply = await world.call('employee', 'post', '/attendance/time-in');
    expect(reply.body).toEqual({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      details: [],
    });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
