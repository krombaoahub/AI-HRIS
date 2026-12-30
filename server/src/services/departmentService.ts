import type { Department, DepartmentInput } from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, DepartmentRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareIgnoringCase, compareText } from '../utils/sort';
import { requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { timestamp, type AuthContext, type ServiceContext } from './context';

function toDepartment(db: Readonly<Database>, department: DepartmentRecord): Department {
  return {
    id: department.id,
    name: department.name,
    positions: [...department.positions],
    employeeCount: db.employees.filter((item) => item.departmentId === department.id).length,
  };
}

function findDepartment(db: Readonly<Database>, id: string): DepartmentRecord {
  const department = db.departments.find((item) => item.id === id);
  if (!department) throw new AppError('DEPARTMENT_NOT_FOUND');
  return department;
}

function requireFreeName(db: Database, name: string, ownId?: string): void {
  const taken = db.departments.some(
    (item) => item.id !== ownId && item.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new AppError('DEPARTMENT_NAME_TAKEN');
}

function sortPositions(positions: readonly string[]): string[] {
  return [...positions].sort(compareIgnoringCase);
}

/** Positions are compared exactly, so a new spelling is a removal and an addition. */
function without(positions: readonly string[], others: readonly string[]): string[] {
  return sortPositions(positions.filter((item) => !others.includes(item)));
}

function isUnchanged(department: DepartmentRecord, input: DepartmentInput): boolean {
  return (
    department.name === input.name &&
    without(department.positions, input.positions).length === 0 &&
    without(input.positions, department.positions).length === 0
  );
}

/** The parts of an audit summary about positions; empty lists are left out. */
function positionChanges(added: string[], removed: string[]): string[] {
  const parts: string[] = [];
  if (added.length > 0) parts.push(`added positions: ${added.join(', ')}`);
  if (removed.length > 0) parts.push(`removed positions: ${removed.join(', ')}`);
  return parts;
}

/** Active or not: nobody may be left with a position their department no longer lists. */
function requireUnheld(db: Database, departmentId: string, removed: string[]): void {
  const held = db.employees.some(
    (item) => item.departmentId === departmentId && removed.includes(item.position),
  );
  if (held) throw new AppError('POSITION_IN_USE');
}

export class DepartmentService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext): Department[] {
    const db = this.ctx.store.read();
    requireViewer(db, auth);
    return [...db.departments]
      .sort((a, b) => compareIgnoringCase(a.name, b.name) || compareText(a.id, b.id))
      .map((item) => toDepartment(db, item));
  }

  create(auth: AuthContext, input: DepartmentInput): Promise<Department> {
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'departments.manage');
      requireFreeName(draft, input.name);
      const positions = sortPositions(input.positions);
      const department = { id: randomUUID(), name: input.name, positions };
      draft.departments.push(department);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'department.created',
        department.id,
        [`Created department ${department.name}`, ...positionChanges(positions, [])].join('; '),
      );
      return toDepartment(draft, department);
    });
  }

  async update(auth: AuthContext, id: string, input: DepartmentInput): Promise<Department> {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'departments.manage');
    const current = findDepartment(db, id);
    if (isUnchanged(current, input)) return toDepartment(db, current);

    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'departments.manage');
      const department = findDepartment(draft, id);
      requireFreeName(draft, input.name, id);
      const added = without(input.positions, department.positions);
      const removed = without(department.positions, input.positions);
      requireUnheld(draft, id, removed);
      // Another request may have made the same change in the meantime.
      if (isUnchanged(department, input)) return toDepartment(draft, department);
      const subject =
        department.name === input.name
          ? `Updated department ${input.name}`
          : `Renamed a department to ${input.name}`;
      department.name = input.name;
      department.positions = sortPositions(input.positions);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'department.updated',
        id,
        [subject, ...positionChanges(added, removed)].join('; '),
      );
      return toDepartment(draft, department);
    });
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    await this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'departments.manage');
      const department = findDepartment(draft, id);
      const inUse =
        draft.employees.some((item) => item.departmentId === id) ||
        draft.announcements.some(
          (item) =>
            item.audience.type === 'departments' && item.audience.departmentIds.includes(id),
        );
      if (inUse) throw new AppError('DEPARTMENT_IN_USE');
      draft.departments = draft.departments.filter((item) => item.id !== id);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'department.deleted',
        id,
        `Deleted department ${department.name}`,
      );
    });
  }
}
