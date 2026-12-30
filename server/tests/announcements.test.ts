import { AnnouncementSchema, type Announcement, type Audience } from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  createWorld,
  data,
  ENGINEERING,
  SALES,
  UNKNOWN_ID,
  type Who,
  type World,
} from './helpers/world';

const body = (audience: Audience, title = 'News') => ({
  title,
  body: 'Text',
  audience,
  startDate: null,
  endDate: null,
});

const engineering: Audience = { type: 'departments', departmentIds: [ENGINEERING] };

const post = (world: World, who: Who, audience: Audience, title?: string) =>
  world.call(who, 'post', '/announcements', body(audience, title));

describe('announcements', () => {
  it('limits a manager to the own department', async () => {
    const world = await createWorld();
    const own = await post(world, 'manager', engineering);
    expect(own.status).toBe(201);
    expect(AnnouncementSchema.parse(own.body.data).canManage).toBe(true);
    const audiences: Audience[] = [
      { type: 'everyone' },
      { type: 'roles', roles: ['employee'] },
      { type: 'departments', departmentIds: [SALES] },
      { type: 'departments', departmentIds: [ENGINEERING, SALES] },
    ];
    for (const audience of audiences) {
      expect((await post(world, 'manager', audience)).body.code).toBe('FORBIDDEN');
    }
    const { id } = own.body.data as Announcement;
    const widen = await world.call(
      'manager',
      'put',
      `/announcements/${id}`,
      body({ type: 'everyone' }),
    );
    expect(widen.body.code).toBe('FORBIDDEN');
  });

  it('limits a manager to own posts', async () => {
    const world = await createWorld();
    const { id } = (await post(world, 'hr', engineering)).body.data as Announcement;
    const list = data<Announcement[]>(await world.call('manager', 'get', '/announcements'));
    expect(list[0].canManage).toBe(false);
    const put = await world.call('manager', 'put', `/announcements/${id}`, body(engineering));
    expect(put.body.code).toBe('FORBIDDEN');
    expect((await world.call('manager', 'delete', `/announcements/${id}`)).body.code).toBe(
      'FORBIDDEN',
    );
  });

  it('lets hr use any audience and replace and delete', async () => {
    const world = await createWorld();
    const { id } = (await post(world, 'manager', engineering)).body.data as Announcement;
    const updated = await world.call('hr', 'put', `/announcements/${id}`, {
      ...body({ type: 'roles', roles: ['hr'] }, 'Changed'),
      startDate: '2027-01-04',
      endDate: '2027-01-05',
    });
    expect(updated.body.data).toMatchObject({ title: 'Changed', authorName: 'Marco Cruz' });
    expect((await world.call('hr', 'delete', `/announcements/${id}`)).status).toBe(204);
    expect((await world.call('hr', 'delete', `/announcements/${id}`)).body.code).toBe(
      'ANNOUNCEMENT_NOT_FOUND',
    );
  });

  it('lists what is addressed to the viewer, newest first', async () => {
    const world = await createWorld();
    await post(world, 'hr', { type: 'everyone' }, 'old');
    world.clock.now = new Date('2026-12-29T03:00:00.000Z');
    await post(world, 'hr', engineering, 'new');
    await post(world, 'hr', { type: 'departments', departmentIds: [SALES] }, 'sales');
    const titles = async (who: Who): Promise<string[]> =>
      data<Announcement[]>(await world.call(who, 'get', '/announcements')).map(
        (item) => item.title,
      );
    expect(await titles('employee')).toEqual(['new', 'old']);
    expect(await titles('admin')).toHaveLength(3);
  });

  it('rejects unknown departments and half-set dates', async () => {
    const world = await createWorld();
    const unknown = await post(world, 'hr', {
      type: 'departments',
      departmentIds: [UNKNOWN_ID],
    });
    expect(unknown.body.code).toBe('DEPARTMENT_NOT_FOUND');
    const half = await world.call('hr', 'post', '/announcements', {
      ...body({ type: 'everyone' }),
      startDate: '2027-01-04',
    });
    expect(half.body.code).toBe('VALIDATION_ERROR');
  });
});
