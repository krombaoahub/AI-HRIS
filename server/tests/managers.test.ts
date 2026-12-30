/*
 * The automatic manager. Priya and Colin of the fixtures break the rule on purpose, so
 * most people here are created through the API.
 */
import type { Department, FullEmployee, Role } from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  createWorld,
  data,
  ENGINEERING,
  IDS,
  SALES,
  type Reply,
  type World,
} from './helpers/world';

const LATER = '2026-12-29T03:00:00.000Z';

async function setup() {
  const world = await createWorld();
  let count = 0;

  const post = (values: object = {}): Promise<Reply> => {
    count += 1;
    return world.call('admin', 'post', '/employees', {
      name: `New ${count}`,
      email: `new${count}@example.com`,
      username: `new${count}`,
      role: 'employee',
      position: 'Staff',
      departmentId: ENGINEERING,
      managerId: IDS.manager,
      hireDate: '2026-12-01',
      phone: '',
      temporaryPassword: 'Temporary-Pass-1',
      ...values,
    });
  };

  const create = async (
    departmentId: string,
    managerId: string | null,
    role: Role = 'employee',
  ): Promise<string> => {
    const reply = await post({ departmentId, managerId, role });
    expect(reply.body.code).toBeUndefined();
    return data<FullEmployee>(reply).id;
  };

  const department = async (name: string): Promise<string> => {
    const reply = await world.call('hr', 'post', '/departments', { name, positions: ['Staff'] });
    return data<Department>(reply).id;
  };

  const patch = (id: string, body: object) => world.call('admin', 'patch', `/employees/${id}`, body);
  const deactivate = (id: string) => world.call('admin', 'post', `/employees/${id}/deactivate`);
  const reactivate = (id: string) => world.call('admin', 'post', `/employees/${id}/reactivate`);

  return { world, post, create, department, patch, deactivate, reactivate };
}

const record = (world: World, id: string) =>
  world.store.read().employees.find((item) => item.id === id)!;

const managersOf = (world: World, ...ids: string[]) => ids.map((id) => record(world, id).managerId);

const outcome = (reply: Reply) => [reply.status, reply.body.code];
const INVALID = [409, 'INVALID_MANAGER'];
const OK = [200, undefined];

describe('the manager of the person being changed', () => {
  it('is always the only manager of the department', async () => {
    const { world, post, create, patch } = await setup();
    for (const managerId of [IDS.sofia, IDS.admin, null]) {
      expect(outcome(await post({ managerId }))).toEqual(INVALID);
    }
    const id = await create(ENGINEERING, IDS.manager);
    for (const managerId of [IDS.sofia, null]) {
      expect(outcome(await patch(id, { managerId }))).toEqual(INVALID);
    }
    expect(outcome(await patch(id, { managerId: IDS.manager }))).toEqual(OK);
    expect(managersOf(world, id)).toEqual([IDS.manager]);
  });

  it('is set for a new department and for a change to the role employee', async () => {
    const { world, create, patch } = await setup();
    const id = await create(ENGINEERING, IDS.manager);
    const moved = await patch(id, { departmentId: SALES });
    expect(moved.body.data).toMatchObject({ managerId: IDS.sofia, managerName: 'Sofia Lim' });
    expect(world.store.read().auditLog.slice(-1)[0].summary).toBe(
      `Updated ${record(world, id).name}: departmentId, managerId`,
    );

    const specialist = await create(SALES, IDS.admin, 'hr');
    expect((await patch(specialist, { role: 'employee' })).body.data).toMatchObject({
      managerId: IDS.sofia,
    });
  });

  it('is set by a change of something else', async () => {
    const { world, patch } = await setup();
    // Priya is in Sales but still reports to Marco.
    expect(outcome(await patch(IDS.priya, { phone: '1' }))).toEqual(OK);
    expect(managersOf(world, IDS.priya)).toEqual([IDS.sofia]);
    expect(world.store.read().auditLog.slice(-1)[0].summary).toBe(
      'Updated Priya Shah: phone, managerId',
    );
  });

  it('is refused when sent as stored but not the manager of the department', async () => {
    const { world, patch } = await setup();
    const reply = await patch(IDS.priya, { managerId: IDS.manager, phone: '1' });
    expect(outcome(reply)).toEqual(INVALID);
    expect(managersOf(world, IDS.priya)).toEqual([IDS.manager]);
  });

  it('is one of several managers, chosen by the user', async () => {
    const { world, post, create, patch } = await setup();
    const second = await create(ENGINEERING, IDS.admin, 'manager');
    for (const managerId of [null, IDS.sofia, IDS.admin]) {
      expect(outcome(await post({ managerId }))).toEqual(INVALID);
    }
    const id = await create(ENGINEERING, second);
    expect(outcome(await patch(id, { managerId: null }))).toEqual(INVALID);
    expect(outcome(await patch(id, { managerId: IDS.sofia }))).toEqual(INVALID);
    expect(outcome(await patch(id, { managerId: IDS.manager }))).toEqual(OK);

    // Colin reports to Sofia, outside the choice: kept until the manager or place changes.
    expect(outcome(await patch(IDS.colin, { phone: '1' }))).toEqual(OK);
    expect(outcome(await patch(IDS.colin, { departmentId: ENGINEERING }))).toEqual(OK);
    expect(managersOf(world, IDS.colin)).toEqual([IDS.sofia]);

    const outsider = await create(SALES, IDS.sofia);
    expect(outcome(await patch(outsider, { departmentId: ENGINEERING }))).toEqual(INVALID);
    const chosen = await patch(outsider, { departmentId: ENGINEERING, managerId: second });
    expect(outcome(chosen)).toEqual(OK);

    const specialist = await create(ENGINEERING, IDS.admin, 'hr');
    expect(outcome(await patch(specialist, { role: 'employee' }))).toEqual(INVALID);
    const demoted = await patch(specialist, { role: 'employee', managerId: second });
    expect(outcome(demoted)).toEqual(OK);
  });

  it('is free in a department without managers', async () => {
    const { world, post, create, department, patch } = await setup();
    const support = await department('Support');
    const id = await create(support, null);
    expect(outcome(await patch(id, { managerId: IDS.sofia }))).toEqual(OK);
    expect(outcome(await patch(id, { managerId: IDS.ben }))).toEqual(INVALID);
    expect(outcome(await patch(id, { managerId: null }))).toEqual(OK);
    expect(outcome(await post({ departmentId: support, managerId: IDS.ben }))).toEqual(INVALID);
    expect(managersOf(world, id)).toEqual([null]);
  });

  it.each<Role>(['manager', 'hr', 'admin'])('is free for the role %s', async (role) => {
    const { world, create, patch } = await setup();
    const id = await create(ENGINEERING, null, role);
    expect(outcome(await patch(id, { managerId: IDS.sofia }))).toEqual(OK);
    expect(managersOf(world, id)).toEqual([IDS.sofia]);
  });

  it('never closes a loop made possible by hand-edited data', async () => {
    const { world, create, patch } = await setup();
    const id = await create(ENGINEERING, IDS.manager);
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === IDS.manager)!.managerId = id;
    });
    expect(outcome(await patch(id, { phone: '1' }))).toEqual([409, 'REPORTING_CYCLE']);
  });
});

/**
 * A new department without managers: two employees and an hr person reporting to Marco,
 * and a deactivated employee. The clock is then an hour later.
 */
async function team() {
  const tools = await setup();
  const { world, create, department, deactivate } = tools;
  const support = await department('Support');
  const first = await create(support, IDS.manager);
  const second = await create(support, IDS.manager);
  const specialist = await create(support, IDS.manager, 'hr');
  const gone = await create(support, IDS.manager);
  await deactivate(gone);
  world.clock.now = new Date(LATER);
  const auditSize = world.store.read().auditLog.length;

  return {
    ...tools,
    support,
    first,
    second,
    specialist,
    gone,
    addManager: () => create(support, IDS.admin, 'manager'),
    /** Where the two active employees point, and that the others did not move. */
    followed: (): (string | null)[] => {
      expect(managersOf(world, specialist, gone)).toEqual([IDS.manager, IDS.manager]);
      return managersOf(world, first, second);
    },
    audit: () => world.store.read().auditLog.slice(auditSize),
  };
}

describe('the managers of everyone else', () => {
  it('follow a manager who is created, with one audit entry each', async () => {
    const { world, first, second, gone, addManager, followed, audit } = await team();
    const boss = await addManager();
    expect(followed()).toEqual([boss, boss]);
    expect([first, second].map((id) => record(world, id).updatedAt)).toEqual([LATER, LATER]);
    expect(record(world, gone).updatedAt).not.toBe(LATER);
    expect(audit().map((item) => [item.action, item.actorId, item.at, item.targetId])).toEqual(
      [
        ['employee.created', boss],
        ['employee.updated', first],
        ['employee.updated', second],
      ].map(([action, target]) => [action, IDS.admin, LATER, target]),
    );
    expect(audit()[1].summary).toBe(
      `Updated ${record(world, first).name}: managerId (follows the department)`,
    );
  });

  it('follow a manager who moves in, and stay when the only one moves out', async () => {
    const { support, create, patch, followed, audit } = await team();
    const boss = await create(SALES, IDS.admin, 'manager');
    expect(outcome(await patch(boss, { departmentId: support }))).toEqual(OK);
    expect(followed()).toEqual([boss, boss]);
    const before = audit().length;
    expect(outcome(await patch(boss, { departmentId: SALES }))).toEqual(OK);
    expect(followed()).toEqual([boss, boss]);
    expect(audit()).toHaveLength(before + 1);
  });

  it('follow the one who stays when a second manager moves out', async () => {
    const { world, first, patch, addManager, followed } = await team();
    const boss = await addManager();
    const other = await addManager();
    expect(followed()).toEqual([boss, boss]);
    await patch(first, { managerId: other });
    expect(outcome(await patch(other, { departmentId: SALES }))).toEqual(OK);
    expect(followed()).toEqual([boss, boss]);
    // Sales now has two managers, so nobody there moved.
    expect(managersOf(world, IDS.sam, IDS.priya)).toEqual([IDS.sofia, IDS.manager]);
  });

  it('follow a promoted employee', async () => {
    const { world, first, second, patch } = await team();
    expect(outcome(await patch(first, { role: 'manager' }))).toEqual(OK);
    expect(managersOf(world, first, second)).toEqual([IDS.manager, first]);
  });

  it('follow the manager who stays after a demotion, the demoted one included', async () => {
    const { world, first, second, patch, addManager } = await team();
    const boss = await addManager();
    const other = await addManager();
    expect(outcome(await patch(boss, { role: 'employee' }))).toEqual(OK);
    expect(managersOf(world, first, second, boss)).toEqual([other, other, other]);
  });

  it('follow the manager who stays after a deactivation, and stay after a reactivation', async () => {
    const { deactivate, reactivate, addManager, followed, audit } = await team();
    const boss = await addManager();
    const other = await addManager();
    expect(followed()).toEqual([boss, boss]);
    expect(outcome(await deactivate(boss))).toEqual(OK);
    expect(followed()).toEqual([other, other]);
    expect(audit().slice(-3)[0].action).toBe('employee.deactivated');
    const before = audit().length;
    expect(outcome(await reactivate(boss))).toEqual(OK);
    expect(followed()).toEqual([other, other]);
    expect(audit()).toHaveLength(before + 1);
  });

  it('follow a reactivated manager who is the only one', async () => {
    const { world, support, first, patch, deactivate, reactivate, addManager, followed, audit } =
      await team();
    const boss = await addManager();
    // A manager without active reports can leave, so the employees are moved away first.
    await world.store.mutate((draft) => {
      draft.employees
        .filter((item) => item.departmentId === support && item.role === 'employee')
        .forEach((item) => (item.managerId = IDS.manager));
    });
    expect(outcome(await deactivate(boss))).toEqual(OK);
    expect(followed()).toEqual([IDS.manager, IDS.manager]);
    expect(outcome(await reactivate(boss))).toEqual(OK);
    expect(followed()).toEqual([boss, boss]);
    expect(audit().map((item) => item.action).slice(-3)).toEqual([
      'employee.reactivated',
      'employee.updated',
      'employee.updated',
    ]);
    expect(audit().slice(-2)[0].targetId).toBe(first);
    expect(outcome(await patch(first, { phone: '1' }))).toEqual(OK);
  });

  it('allow replacing a manager only once a successor is there', async () => {
    const { world, patch, deactivate, addManager, followed } = await team();
    const boss = await addManager();
    for (const reply of [await deactivate(boss), await patch(boss, { role: 'employee' })]) {
      expect(outcome(reply)).toEqual([409, 'HAS_DIRECT_REPORTS']);
    }
    const successor = await addManager();
    await patch(successor, { managerId: boss });
    const before = JSON.stringify(world.store.read());
    for (const reply of [await deactivate(boss), await patch(boss, { role: 'employee' })]) {
      expect(outcome(reply)).toEqual([409, 'HAS_DIRECT_REPORTS']);
    }
    // The refused change moved nobody and wrote nothing.
    expect(JSON.stringify(world.store.read())).toBe(before);
    expect(followed()).toEqual([boss, boss]);

    await patch(successor, { managerId: IDS.admin });
    expect(outcome(await deactivate(boss))).toEqual(OK);
    expect(followed()).toEqual([successor, successor]);
  });

  it('settle a reactivated employee by the department', async () => {
    const { world, gone, deactivate, reactivate, addManager } = await team();
    const reactivated = async () => {
      expect(outcome(await reactivate(gone))).toEqual(OK);
      const [managerId] = managersOf(world, gone);
      await deactivate(gone);
      return managerId;
    };
    // None: the stored manager stays.
    expect(await reactivated()).toBe(IDS.manager);
    const boss = await addManager();
    expect(await reactivated()).toBe(boss);
    // Several: the stored manager stays, also one outside the choice.
    await addManager();
    expect(await reactivated()).toBe(boss);
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === gone)!.managerId = IDS.sofia;
    });
    expect(await reactivated()).toBe(IDS.sofia);
  });
});

describe('reports that block a replacement, and stored managers that are no longer valid', () => {
  it('blocks a manager with a report of another role or another department, even with a successor', async () => {
    const { world, support, first, second, create, department, patch, deactivate, addManager } =
      await team();
    const boss = await addManager();
    const other = await addManager();
    // Legal has no managers, so an employee there may report to anyone active with reports.
    const legal = await department('Legal');
    const specialist = await create(support, boss, 'hr');
    const legalReport = await create(legal, boss);

    expect(outcome(await deactivate(boss))).toEqual([409, 'HAS_DIRECT_REPORTS']);
    expect(outcome(await patch(boss, { role: 'employee' }))).toEqual([409, 'HAS_DIRECT_REPORTS']);

    // Once both report elsewhere, the replacement goes through.
    expect(outcome(await patch(specialist, { managerId: other }))).toEqual(OK);
    expect(outcome(await deactivate(boss))).toEqual([409, 'HAS_DIRECT_REPORTS']);
    expect(outcome(await patch(legalReport, { managerId: null }))).toEqual(OK);
    expect(outcome(await deactivate(boss))).toEqual(OK);
    expect(managersOf(world, first, second)).toEqual([other, other]);
  });

  it('reactivates an employee without a manager when the stored one is inactive and none is left', async () => {
    const { world, first, second, gone, support, reactivate, deactivate, addManager } = await team();
    const boss = await addManager();
    // The employees of Support report to Marco for the moment, so the boss can leave.
    await world.store.mutate((draft) => {
      draft.employees
        .filter((item) => item.departmentId === support && item.role === 'employee')
        .forEach((item) => (item.managerId = IDS.manager));
    });
    expect(outcome(await deactivate(boss))).toEqual(OK);
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === gone)!.managerId = boss;
    });
    expect(outcome(await reactivate(gone))).toEqual(OK);
    expect(managersOf(world, gone, first, second)).toEqual([null, IDS.manager, IDS.manager]);
  });

  it('does not check the stored manager of a free employee on a change of the phone', async () => {
    const { world, first, gone, patch } = await team();
    // gone is inactive, so it is not a valid manager, yet it is stored.
    await world.store.mutate((draft) => {
      draft.employees.find((item) => item.id === first)!.managerId = gone;
    });
    expect(outcome(await patch(first, { phone: '1' }))).toEqual(OK);
    expect(managersOf(world, first)).toEqual([gone]);
    expect(outcome(await patch(first, { managerId: IDS.admin }))).toEqual(OK);
  });
});
