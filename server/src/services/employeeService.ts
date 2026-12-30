import {
  can,
  canHaveReports,
  canManageRole,
  managerRule,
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
import { followDepartmentManagers, isInLine } from '../utils/reporting';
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

function requireDepartment(db: Database, id: string): void {
  if (!db.departments.some((item) => item.id === id)) throw new AppError('DEPARTMENT_NOT_FOUND');
}

/** For a new employee, and for a change of the position or the department. */
function requirePosition(db: Database, departmentId: string | null, position: string): void {
  if (departmentId === null) throw new AppError('DEPARTMENT_REQUIRED');
  const department = db.departments.find((item) => item.id === departmentId);
  if (!department?.positions.includes(position)) throw new AppError('INVALID_POSITION');
}

function isValidManager(manager: EmployeeRecord | undefined): boolean {
  return manager !== undefined && manager.status === 'active' && canHaveReports(manager.role);
}

function requireValidManager(db: Database, managerId: string | null): void {
  if (managerId === null) return;
  if (!isValidManager(db.employees.find((item) => item.id === managerId))) {
    throw new AppError('INVALID_MANAGER');
  }
}

function requireNoCycle(db: Database, employee: EmployeeRecord): void {
  if (isInLine(db.employees, employee.managerId, employee.id)) {
    throw new AppError('REPORTING_CYCLE');
  }
}

function requireNoActiveReports(db: Database, id: string): void {
  if (db.employees.some((item) => item.managerId === id && item.status === 'active')) {
    throw new AppError('HAS_DIRECT_REPORTS');
  }
}

/** The department whose managers include this person, if any. */
function managedDepartment(employee: EmployeeRecord): string | null {
  return employee.role === 'manager' && employee.status === 'active'
    ? employee.departmentId
    : null;
}

/**
 * After someone joined or left the managers of a department: the employees of each
 * such department with exactly one manager follow that person.
 */
function followChangedManagers(
  db: Database,
  before: string | null,
  after: string | null,
  at: string,
): EmployeeRecord[] {
  if (before === after) return [];
  const moved = followDepartmentManagers(
    db.employees,
    (item) =>
      item.departmentId !== null && (item.departmentId === before || item.departmentId === after),
  );
  moved.forEach((item) => (item.updatedAt = at));
  return moved;
}

/** Call after the audit entries of the change itself. */
function recordFollowers(
  draft: Database,
  at: string,
  actor: EmployeeRecord,
  moved: EmployeeRecord[],
): void {
  moved.forEach((item) =>
    recordAudit(
      draft,
      at,
      actor,
      'employee.updated',
      item.id,
      `Updated ${item.name}: managerId (follows the department)`,
    ),
  );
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
      requirePosition(draft, fields.departmentId, fields.position);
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
      const rule = managerRule(employee, draft.employees);
      if (rule.kind === 'free') {
        requireValidManager(draft, employee.managerId);
      } else {
        const allowed = rule.kind === 'fixed' ? [rule.managerId] : rule.managerIds;
        if (employee.managerId === null || !allowed.includes(employee.managerId)) {
          throw new AppError('INVALID_MANAGER');
        }
      }
      const moved = followChangedManagers(draft, null, managedDepartment(employee), at);
      if (rule.kind !== 'free') requireNoCycle(draft, employee);
      recordAudit(draft, at, actor, 'employee.created', employee.id, `Created ${employee.name}`);
      recordFollowers(draft, at, actor, moved);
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
      const departmentChanges =
        dto.departmentId !== undefined && dto.departmentId !== target.departmentId;
      const positionChanges = dto.position !== undefined && dto.position !== target.position;
      if (dto.departmentId !== undefined && departmentChanges) {
        requireDepartment(draft, dto.departmentId);
      }
      if (departmentChanges || positionChanges) {
        requirePosition(
          draft,
          dto.departmentId ?? target.departmentId,
          dto.position ?? target.position,
        );
      }

      const previous = { ...target };
      const at = timestamp(this.ctx);
      Object.assign(target, dto, { updatedAt: at });

      const managerChanges = target.managerId !== previous.managerId;
      const rule = managerRule(target, draft.employees);
      if (rule.kind === 'fixed') {
        // A conflicting value is refused, not overridden.
        if (dto.managerId !== undefined && dto.managerId !== rule.managerId) {
          throw new AppError('INVALID_MANAGER');
        }
        target.managerId = rule.managerId;
      } else if (rule.kind === 'choice') {
        const mustChoose = managerChanges || departmentChanges || roleChanges;
        if (mustChoose && !rule.managerIds.some((managerId) => managerId === target.managerId)) {
          throw new AppError('INVALID_MANAGER');
        }
      } else if (managerChanges) {
        requireValidManager(draft, target.managerId);
        requireNoCycle(draft, target);
      }
      const moved = followChangedManagers(
        draft,
        managedDepartment(previous),
        managedDepartment(target),
        at,
      );
      if (roleChanges && !canHaveReports(newRole)) requireNoActiveReports(draft, target.id);
      if (rule.kind !== 'free') requireNoCycle(draft, target);

      const changed: string[] = (Object.keys(dto) as (keyof UpdateEmployeeDTO)[]).filter(
        (key) => key !== 'role' && dto[key] !== undefined && dto[key] !== previous[key],
      );
      if (target.managerId !== previous.managerId && !changed.includes('managerId')) {
        changed.push('managerId');
      }
      if (roleChanges) {
        recordAudit(
          draft,
          at,
          actor,
          'employee.role_changed',
          target.id,
          `Changed the role of ${target.name} from ${previous.role} to ${newRole}`,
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
      recordFollowers(draft, at, actor, moved);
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

      const managedBefore = managedDepartment(target);
      const at = timestamp(this.ctx);
      target.status = 'inactive';
      target.updatedAt = at;
      // Followers move first, so that a manager with a successor can leave.
      const moved = followChangedManagers(draft, managedBefore, null, at);
      requireNoActiveReports(draft, target.id);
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
      recordFollowers(draft, at, actor, moved);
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
      const rule = managerRule(target, draft.employees);
      if (rule.kind === 'fixed') {
        target.managerId = rule.managerId;
      } else if (!isValidManager(draft.employees.find((item) => item.id === target.managerId))) {
        target.managerId = null;
      }
      const moved = followChangedManagers(draft, null, managedDepartment(target), at);
      if (rule.kind !== 'free') requireNoCycle(draft, target);
      recordAudit(
        draft,
        at,
        actor,
        'employee.reactivated',
        target.id,
        `Reactivated ${target.name}`,
      );
      recordFollowers(draft, at, actor, moved);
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
