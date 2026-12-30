import {
  can,
  canHaveReports,
  canManageRole,
  type CreateEmployeeDTO,
  type Employee,
  type EmployeeListQuery,
  type FullEmployee,
  type Role,
  type UpdateEmployeeDTO,
} from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, EmployeeRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { hashPassword } from '../utils/password';
import { compareIgnoringCase, compareText } from '../utils/sort';
import { canSeeEmployee, findVisibleEmployee, requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { timestamp, type AuthContext, type ServiceContext } from './context';
import { toEmployee, toFullEmployee } from './mappers';

function findEmployee(db: Readonly<Database>, id: string): EmployeeRecord {
  const employee = db.employees.find((item) => item.id === id);
  if (!employee) throw new AppError('EMPLOYEE_NOT_FOUND');
  return employee;
}

function requireCanManage(actor: EmployeeRecord, role: Role): void {
  if (!canManageRole(actor.role, role)) throw new AppError('FORBIDDEN');
}

function requireOtherActiveAdmin(db: Database, target: EmployeeRecord): void {
  if (target.role !== 'admin' || target.status !== 'active') return;
  const another = db.employees.some(
    (item) => item.id !== target.id && item.role === 'admin' && item.status === 'active',
  );
  if (!another) throw new AppError('LAST_ADMIN');
}

function requireFreeEmail(db: Database, email: string, ownId?: string): void {
  if (db.employees.some((item) => item.email === email && item.id !== ownId)) {
    throw new AppError('EMAIL_TAKEN');
  }
}

function requireFreeUsername(db: Database, username: string, ownId?: string): void {
  if (db.employees.some((item) => item.username === username && item.id !== ownId)) {
    throw new AppError('USERNAME_TAKEN');
  }
}

function requireDepartment(db: Database, id: string | null): void {
  if (id !== null && !db.departments.some((item) => item.id === id)) {
    throw new AppError('DEPARTMENT_NOT_FOUND');
  }
}

function isValidManager(manager: EmployeeRecord | undefined): boolean {
  return manager !== undefined && manager.status === 'active' && canHaveReports(manager.role);
}

/** `employeeId` is undefined while the employee does not exist yet. */
function requireValidManager(db: Database, managerId: string | null, employeeId?: string): void {
  if (managerId === null) return;
  if (!isValidManager(db.employees.find((item) => item.id === managerId))) {
    throw new AppError('INVALID_MANAGER');
  }
  const visited = new Set<string>();
  let current: string | null = managerId;
  while (current !== null && !visited.has(current)) {
    if (current === employeeId) throw new AppError('REPORTING_CYCLE');
    visited.add(current);
    const id: string = current;
    current = db.employees.find((item) => item.id === id)?.managerId ?? null;
  }
}

function requireNoActiveReports(db: Database, id: string): void {
  if (db.employees.some((item) => item.managerId === id && item.status === 'active')) {
    throw new AppError('HAS_DIRECT_REPORTS');
  }
}

export class EmployeeService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext, query: EmployeeListQuery): Employee[] {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    if (query.status !== 'active' && !can(viewer.role, 'employees.manage')) {
      throw new AppError('FORBIDDEN');
    }
    const search = query.search?.toLowerCase();
    return db.employees
      .filter(
        (item) =>
          canSeeEmployee(viewer, item) &&
          (query.status === 'all' || item.status === query.status) &&
          (query.departmentId === undefined || item.departmentId === query.departmentId) &&
          (search === undefined ||
            [item.name, item.email, item.position].some((value) =>
              value.toLowerCase().includes(search),
            )),
      )
      .sort((a, b) => compareIgnoringCase(a.name, b.name) || compareText(a.id, b.id))
      .map((item) => toEmployee(db, viewer, item));
  }

  get(auth: AuthContext, id: string): Employee {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    return toEmployee(db, viewer, findVisibleEmployee(db, viewer, id));
  }

  async create(auth: AuthContext, dto: CreateEmployeeDTO): Promise<FullEmployee> {
    const { temporaryPassword, ...fields } = dto;
    const passwordHash = await hashPassword(temporaryPassword, this.ctx.scryptCost);
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'employees.manage');
      requireCanManage(actor, fields.role);
      requireFreeEmail(draft, fields.email);
      requireFreeUsername(draft, fields.username);
      requireDepartment(draft, fields.departmentId);
      requireValidManager(draft, fields.managerId);
      const at = timestamp(this.ctx);
      const employee: EmployeeRecord = {
        ...fields,
        id: randomUUID(),
        passwordHash,
        mustChangePassword: true,
        status: 'active',
        avatarVersion: null,
        createdAt: at,
        updatedAt: at,
      };
      draft.employees.push(employee);
      recordAudit(draft, at, actor, 'employee.created', employee.id, `Created ${employee.name}`);
      return toFullEmployee(draft, employee);
    });
  }

  update(auth: AuthContext, id: string, dto: UpdateEmployeeDTO): Promise<FullEmployee> {
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'employees.manage');
      const target = findEmployee(draft, id);
      const newRole = dto.role ?? target.role;
      const roleChanges = newRole !== target.role;
      if (target.id === actor.id && roleChanges) throw new AppError('SELF_ACTION_FORBIDDEN');
      requireCanManage(actor, target.role);
      requireCanManage(actor, newRole);
      if (roleChanges) requireOtherActiveAdmin(draft, target);
      if (dto.email !== undefined) requireFreeEmail(draft, dto.email, target.id);
      if (dto.username !== undefined) requireFreeUsername(draft, dto.username, target.id);
      if (dto.departmentId !== undefined) requireDepartment(draft, dto.departmentId);
      if (dto.managerId !== undefined && dto.managerId !== target.managerId) {
        requireValidManager(draft, dto.managerId, target.id);
      }
      if (roleChanges && !canHaveReports(newRole)) requireNoActiveReports(draft, target.id);

      const changed = (Object.keys(dto) as (keyof UpdateEmployeeDTO)[]).filter(
        (key) => key !== 'role' && dto[key] !== undefined && dto[key] !== target[key],
      );
      const previousRole = target.role;
      const at = timestamp(this.ctx);
      Object.assign(target, dto, { updatedAt: at });
      if (roleChanges) {
        recordAudit(
          draft,
          at,
          actor,
          'employee.role_changed',
          target.id,
          `Changed the role of ${target.name} from ${previousRole} to ${newRole}`,
        );
      }
      if (changed.length > 0) {
        recordAudit(
          draft,
          at,
          actor,
          'employee.updated',
          target.id,
          `Updated ${target.name}: ${changed.join(', ')}`,
        );
      }
      return toFullEmployee(draft, target);
    });
  }

  deactivate(auth: AuthContext, id: string): Promise<FullEmployee> {
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'employees.manage');
      const target = findEmployee(draft, id);
      if (target.id === actor.id) throw new AppError('SELF_ACTION_FORBIDDEN');
      requireCanManage(actor, target.role);
      if (target.status === 'inactive') return toFullEmployee(draft, target);
      requireOtherActiveAdmin(draft, target);
      requireNoActiveReports(draft, target.id);

      const at = timestamp(this.ctx);
      target.status = 'inactive';
      target.updatedAt = at;
      draft.sessions = draft.sessions.filter((item) => item.employeeId !== target.id);
      const pending = draft.leaveRequests.filter(
        (item) => item.employeeId === target.id && item.status === 'pending',
      );
      pending.forEach((request) => {
        request.status = 'cancelled';
        request.updatedAt = at;
      });
      recordAudit(
        draft,
        at,
        actor,
        'employee.deactivated',
        target.id,
        `Deactivated ${target.name}; cancelled ${pending.length} pending leave request(s)`,
      );
      return toFullEmployee(draft, target);
    });
  }

  reactivate(auth: AuthContext, id: string): Promise<FullEmployee> {
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'employees.manage');
      const target = findEmployee(draft, id);
      requireCanManage(actor, target.role);
      if (target.status === 'active') return toFullEmployee(draft, target);

      const at = timestamp(this.ctx);
      target.status = 'active';
      target.updatedAt = at;
      const manager = draft.employees.find((item) => item.id === target.managerId);
      if (!isValidManager(manager)) target.managerId = null;
      recordAudit(
        draft,
        at,
        actor,
        'employee.reactivated',
        target.id,
        `Reactivated ${target.name}`,
      );
      return toFullEmployee(draft, target);
    });
  }

  async resetPassword(auth: AuthContext, id: string, temporaryPassword: string): Promise<void> {
    const passwordHash = await hashPassword(temporaryPassword, this.ctx.scryptCost);
    await this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'employees.manage');
      const target = findEmployee(draft, id);
      if (target.id === actor.id) throw new AppError('SELF_ACTION_FORBIDDEN');
      requireCanManage(actor, target.role);
      const at = timestamp(this.ctx);
      target.passwordHash = passwordHash;
      target.mustChangePassword = true;
      target.updatedAt = at;
      draft.sessions = draft.sessions.filter((item) => item.employeeId !== target.id);
      recordAudit(
        draft,
        at,
        actor,
        'employee.password_reset',
        target.id,
        `Reset the password of ${target.name}`,
      );
    });
    this.ctx.passwordChangeThrottle.clear(id);
  }
}
