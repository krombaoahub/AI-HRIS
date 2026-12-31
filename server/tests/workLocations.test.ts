import {
  AttendanceTodaySchema,
  WorkLocationSchema,
  type GeoPosition,
  type WorkLocation,
  type WorkLocationInput,
} from '@app/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  createWorld,
  data,
  IDS,
  UNKNOWN_ID,
  type Reply,
  type Who,
  type World,
} from './helpers/world';

const OFFICE: WorkLocationInput = {
  name: 'Head office',
  latitude: 14.5547,
  longitude: 121.0244,
  radiusMeters: 150,
};
const DEPOT: WorkLocationInput = {
  name: 'Depot',
  latitude: 10.3157,
  longitude: 123.8854,
  radiusMeters: 50,
};

/** 0.001 degrees of latitude is about 111 m. */
const near = (place: WorkLocationInput, north = 0, accuracyMeters = 10): GeoPosition => ({
  latitude: place.latitude + north,
  longitude: place.longitude,
  accuracyMeters,
});

const add = async (world: World, input: WorkLocationInput): Promise<WorkLocation> => {
  const reply = await world.call('hr', 'post', '/work-locations', input);
  expect(reply.status).toBe(201);
  return WorkLocationSchema.parse(reply.body.data);
};

const punch = (
  world: World,
  action: 'time-in' | 'time-out',
  who: Who,
  position?: GeoPosition,
): Promise<Reply> =>
  world.call(who, 'post', `/attendance/${action}`, position ? { position } : {});

const locationRequired = async (world: World): Promise<boolean> => {
  const reply = await world.call('employee', 'get', '/attendance/today');
  return AttendanceTodaySchema.parse(reply.body.data).locationRequired;
};

const summaries = (world: World): string[] =>
  world.store.read().auditLog.map((item) => item.summary);

describe('work location CRUD', () => {
  it('creates, lists by name, updates and deletes, with audit entries', async () => {
    const world = await createWorld();
    const office = await add(world, OFFICE);
    const depot = await add(world, DEPOT);
    const list = async () =>
      data<WorkLocation[]>(await world.call('admin', 'get', '/work-locations'));
    expect(await list()).toEqual([depot, office]);

    const changed = { ...OFFICE, name: 'Annex', radiusMeters: 200 };
    const updated = await world.call('hr', 'put', `/work-locations/${office.id}`, changed);
    expect(updated.status).toBe(200);
    expect(updated.body.data).toEqual({ id: office.id, ...changed });
    expect(await list()).toEqual([{ id: office.id, ...changed }, depot]);
    await world.call('hr', 'put', `/work-locations/${office.id}`, {
      ...changed,
      latitude: 1.5,
      longitude: 2.5,
    });

    expect((await world.call('hr', 'delete', `/work-locations/${depot.id}`)).status).toBe(204);
    expect(await list()).toHaveLength(1);
    expect(summaries(world)).toEqual([
      'Added work location Head office',
      'Added work location Depot',
      'Updated work location Annex: name, radiusMeters',
      'Updated work location Annex: latitude, longitude',
      'Deleted work location Depot',
    ]);
    expect(world.store.read().auditLog.map((item) => item.action)).toEqual([
      'workLocation.created',
      'workLocation.created',
      'workLocation.updated',
      'workLocation.updated',
      'workLocation.deleted',
    ]);
  });

  it('keeps names unique ignoring case, but allows respelling its own', async () => {
    const world = await createWorld();
    const office = await add(world, OFFICE);
    const depot = await add(world, DEPOT);
    const post = await world.call('hr', 'post', '/work-locations', {
      ...DEPOT,
      name: 'HEAD OFFICE',
    });
    expect([post.status, post.body.code]).toEqual([409, 'WORK_LOCATION_NAME_TAKEN']);
    const put = await world.call('hr', 'put', `/work-locations/${depot.id}`, {
      ...DEPOT,
      name: 'head office',
    });
    expect([put.status, put.body.code]).toEqual([409, 'WORK_LOCATION_NAME_TAKEN']);
    const respelled = await world.call('hr', 'put', `/work-locations/${office.id}`, {
      ...OFFICE,
      name: 'Head Office',
    });
    expect(respelled.status).toBe(200);
    expect(summaries(world)).toContain('Updated work location Head Office: name');
  });

  it('writes nothing for an unchanged PUT', async () => {
    const world = await createWorld();
    const office = await add(world, OFFICE);
    const mutate = vi.spyOn(world.store, 'mutate');
    const reply = await world.call('hr', 'put', `/work-locations/${office.id}`, OFFICE);
    expect(reply.status).toBe(200);
    expect(reply.body.data).toEqual(office);
    expect(mutate).not.toHaveBeenCalled();
    expect(world.store.read().auditLog).toHaveLength(1);
  });

  it.each<[string, object]>([
    ['latitude', { latitude: 90.5 }],
    ['latitude', { latitude: -90.5 }],
    ['latitude', { latitude: '14.5' }],
    ['longitude', { longitude: 180.5 }],
    ['longitude', { longitude: -180.5 }],
    ['radiusMeters', { radiusMeters: 49 }],
    ['radiusMeters', { radiusMeters: 5001 }],
    ['radiusMeters', { radiusMeters: 100.5 }],
    ['radiusMeters', { radiusMeters: '100' }],
    ['name', { name: ' ' }],
    ['body', { extra: true }],
    ['body', { id: UNKNOWN_ID }],
  ])('refuses a bad %s: %o', async (field, values) => {
    const world = await createWorld();
    const office = await add(world, OFFICE);
    const body = { ...DEPOT, ...values };
    for (const reply of [
      await world.call('hr', 'post', '/work-locations', body),
      await world.call('hr', 'put', `/work-locations/${office.id}`, body),
    ]) {
      expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
      expect(reply.body.details?.[0].field).toBe(field);
    }
    expect(world.store.read().workLocations).toHaveLength(1);
  });

  it('answers 404 for an unknown id', async () => {
    const world = await createWorld();
    for (const reply of [
      await world.call('hr', 'put', `/work-locations/${UNKNOWN_ID}`, OFFICE),
      await world.call('hr', 'delete', `/work-locations/${UNKNOWN_ID}`),
    ]) {
      expect([reply.status, reply.body.code]).toEqual([404, 'WORK_LOCATION_NOT_FOUND']);
    }
  });
});

describe.each(['employee', 'manager', 'hr', 'admin'] as Who[])('the check for %s', (who) => {
  describe.each(['time-in', 'time-out'] as const)('on %s', (action) => {
    /** Two work locations; for time out, already timed in. */
    async function prepare(): Promise<World> {
      const world = await createWorld();
      if (action === 'time-out') await punch(world, 'time-in', who);
      await add(world, OFFICE);
      await add(world, DEPOT);
      return world;
    }

    it.each<[string, GeoPosition | undefined, string | undefined]>([
      ['inside', near(OFFICE, 0.001), undefined],
      ['inside the second area', near(DEPOT), undefined],
      ['accuracy 200 at the centre', near(OFFICE, 0, 200), undefined],
      ['no position', undefined, 'LOCATION_REQUIRED'],
      ['accuracy 201 at the centre', near(OFFICE, 0, 201), 'LOCATION_INACCURATE'],
      ['inaccurate and outside', near(OFFICE, 1, 201), 'LOCATION_INACCURATE'],
      ['outside', near(OFFICE, 1), 'OUTSIDE_WORK_LOCATION'],
      // About 167 m from a 150 m area, with an accuracy of 100 m.
      ['outside by less than the accuracy', near(OFFICE, 0.0015, 100), 'OUTSIDE_WORK_LOCATION'],
    ])('%s', async (_name, position, code) => {
      const world = await prepare();
      const before = JSON.stringify(world.store.read());
      const reply = await punch(world, action, who, position);
      expect([reply.status, reply.body.code]).toEqual([code ? 409 : 200, code]);
      if (code) expect(JSON.stringify(world.store.read())).toBe(before);
      // Accepted or not, only the two work locations are in the audit log.
      expect(world.store.read().auditLog).toHaveLength(2);
    });
  });
});

describe('the check', () => {
  it('reports state errors before location errors', async () => {
    const world = await createWorld();
    await add(world, OFFICE);
    expect((await punch(world, 'time-out', 'employee')).body.code).toBe('NOT_TIMED_IN');
    await punch(world, 'time-in', 'employee', near(OFFICE));
    expect((await punch(world, 'time-in', 'employee')).body.code).toBe('ALREADY_TIMED_IN');
    world.clock.now = new Date('2026-12-30T02:00:00.000Z');
    expect((await punch(world, 'time-out', 'employee')).body.code).toBe('ATTENDANCE_ENTRY_STALE');
  });

  it('is off without a work location, yet validates a position', async () => {
    const world = await createWorld();
    expect(await locationRequired(world)).toBe(false);
    const bad: [string, object][] = [
      ['position.latitude', { position: { ...near(OFFICE), latitude: 91 } }],
      ['position.accuracyMeters', { position: { latitude: 0, longitude: 0 } }],
      ['position', { position: { ...near(OFFICE), extra: 1 } }],
      ['position', { position: null }],
      ['body', { extra: 1 }],
    ];
    for (const action of ['time-in', 'time-out']) {
      for (const [field, body] of bad) {
        const reply = await world.call('employee', 'post', `/attendance/${action}`, body);
        expect([reply.status, reply.body.code]).toEqual([400, 'VALIDATION_ERROR']);
        expect(reply.body.details?.[0].field).toBe(field);
      }
    }
    expect((await punch(world, 'time-in', 'employee', near(DEPOT, 5, 9999))).status).toBe(200);
    expect((await punch(world, 'time-out', 'employee')).status).toBe(200);
  });

  it('starts with the first work location and stops with the last', async () => {
    const world = await createWorld();
    await punch(world, 'time-in', 'employee');
    const office = await add(world, OFFICE);
    expect(await locationRequired(world)).toBe(true);
    expect((await punch(world, 'time-out', 'employee')).body.code).toBe('LOCATION_REQUIRED');
    const dashboard = await world.call('employee', 'get', '/dashboard');
    expect(dashboard.body.data).toMatchObject({ attendance: { locationRequired: true } });

    await world.call('hr', 'put', `/work-locations/${office.id}`, DEPOT);
    const moved = await punch(world, 'time-out', 'employee', near(OFFICE));
    expect(moved.body.code).toBe('OUTSIDE_WORK_LOCATION');

    await world.call('hr', 'delete', `/work-locations/${office.id}`);
    expect(await locationRequired(world)).toBe(false);
    expect((await punch(world, 'time-out', 'employee')).status).toBe(200);
  });

  it('does not apply to corrections', async () => {
    const world = await createWorld();
    await add(world, OFFICE);
    const created = await world.call('hr', 'post', '/attendance', {
      employeeId: IDS.employee,
      timeIn: '2026-12-28T01:00:00.000Z',
      timeOut: '2026-12-28T09:00:00.000Z',
      reason: 'No signal',
    });
    expect(created.status).toBe(201);
    const { id } = data<{ id: string }>(created);
    const corrected = await world.call('hr', 'patch', `/attendance/${id}`, {
      timeOut: '2026-12-28T08:00:00.000Z',
      reason: 'Left early',
    });
    expect(corrected.status).toBe(200);
  });
});
