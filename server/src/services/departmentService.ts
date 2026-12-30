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
      const department = { id: randomUUID(), name: input.name };
      draft.departments.push(department);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'department.created',
        department.id,
        `Created department ${department.name}`,
      );
      return toDepartment(draft, department);
    });
  }

  async update(auth: AuthContext, id: string, input: DepartmentInput): Promise<Department> {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'departments.manage');
    const current = findDepartment(db, id);
    if (current.name === input.name) return toDepartment(db, current);

    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'departments.manage');
      const department = findDepartment(draft, id);
      requireFreeName(draft, input.name, id);
      department.name = input.name;
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'department.updated',
        id,
        `Renamed a department to ${department.name}`,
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
