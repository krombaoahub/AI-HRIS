import {
  addDays,
  can,
  countLeaveDays,
  hasBalance,
  leaveConflicts,
  MAX_BACKDATE_DAYS,
  recordScopesFor,
  type AdjustLeaveBalanceDTO,
  type CreateLeaveRequestDTO,
  type DecideLeaveRequestDTO,
  type LeaveBalanceQuery,
  type LeaveBalanceSummary,
  type LeaveListQuery,
  type LeaveRequest,
} from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, EmployeeRecord, LeaveRequestRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareText } from '../utils/sort';
import {
  canSeeFull,
  findVisibleEmployee,
  isCancellableBy,
  isInRecordScope,
  mayDecideFor,
  requireViewer,
} from './access';
import { recordAudit } from './auditTrail';
import { timestamp, today, type AuthContext, type ServiceContext } from './context';
import { balanceFor, balanceSummary } from './leaveBalances';
import { toLeaveRequest } from './mappers';

/** A request the viewer may not see is the same as one that does not exist. */
function findVisibleRequest(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
  id: string,
): { request: LeaveRequestRecord; owner: EmployeeRecord } {
  const request = db.leaveRequests.find((item) => item.id === id);
  const owner = db.employees.find((item) => item.id === request?.employeeId);
  if (!request || !owner || !canSeeFull(viewer, owner)) {
    throw new AppError('LEAVE_REQUEST_NOT_FOUND');
  }
  return { request, owner };
}

function holidayDates(db: Readonly<Database>): Set<string> {
  return new Set(db.holidays.map((item) => item.date));
}

function describe(request: LeaveRequestRecord, owner: EmployeeRecord): string {
  return `${request.type} leave of ${owner.name}, ${request.startDate} to ${request.endDate}`;
}

export class LeaveService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext, query: LeaveListQuery): LeaveRequest[] {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    if (!recordScopesFor(viewer.role).includes(query.scope)) throw new AppError('FORBIDDEN');
    const owners = new Set(
      db.employees
        .filter((item) => isInRecordScope(viewer, item, query.scope))
        .map((item) => item.id),
    );
    const day = today(this.ctx, db);
    return db.leaveRequests
      .filter(
        (item) =>
          owners.has(item.employeeId) &&
          (query.employeeId === undefined || item.employeeId === query.employeeId) &&
          (query.status === undefined || item.status === query.status) &&
          (query.year === undefined || Number(item.startDate.slice(0, 4)) === query.year),
      )
      .sort(
        (a, b) =>
          compareText(b.startDate, a.startDate) ||
          compareText(b.createdAt, a.createdAt) ||
          compareText(a.id, b.id),
      )
      .map((item) => toLeaveRequest(db, viewer, item, day));
  }

  get(auth: AuthContext, id: string): LeaveRequest {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    const { request } = findVisibleRequest(db, viewer, id);
    return toLeaveRequest(db, viewer, request, today(this.ctx, db));
  }

  create(auth: AuthContext, dto: CreateLeaveRequestDTO): Promise<LeaveRequest> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      const day = today(this.ctx, draft);
      const year = Number(dto.startDate.slice(0, 4));
      if (
        dto.startDate < addDays(day, -MAX_BACKDATE_DAYS) ||
        year > Number(day.slice(0, 4)) + 1
      ) {
        throw new AppError('LEAVE_DATE_NOT_ALLOWED');
      }
      const days = countLeaveDays(dto, holidayDates(draft));
      if (days <= 0) throw new AppError('NO_WORKING_DAYS');
      const overlaps = draft.leaveRequests.some(
        (item) =>
          item.employeeId === viewer.id &&
          (item.status === 'pending' || item.status === 'approved') &&
          leaveConflicts(item, dto),
      );
      if (overlaps) throw new AppError('LEAVE_OVERLAP');
      if (hasBalance(dto.type) && days > balanceFor(draft, viewer.id, year, dto.type).available) {
        throw new AppError('INSUFFICIENT_BALANCE');
      }
      const at = timestamp(this.ctx);
      const request: LeaveRequestRecord = {
        ...dto,
        id: randomUUID(),
        employeeId: viewer.id,
        days,
        status: 'pending',
        decidedById: null,
        decidedAt: null,
        decisionNote: '',
        createdAt: at,
        updatedAt: at,
      };
      draft.leaveRequests.push(request);
      return toLeaveRequest(draft, viewer, request, day);
    });
  }

  decide(auth: AuthContext, id: string, dto: DecideLeaveRequestDTO): Promise<LeaveRequest> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'leave.decideTeam');
      const { request, owner } = findVisibleRequest(draft, viewer, id);
      if (owner.id === viewer.id) throw new AppError('SELF_ACTION_FORBIDDEN');
      if (!mayDecideFor(viewer, owner)) throw new AppError('FORBIDDEN');
      if (request.status !== 'pending') throw new AppError('LEAVE_ALREADY_DECIDED');

      if (dto.decision === 'approve') {
        const days = countLeaveDays(request, holidayDates(draft));
        if (days <= 0) throw new AppError('NO_WORKING_DAYS');
        const growth = days - request.days;
        if (growth > 0 && hasBalance(request.type)) {
          const year = Number(request.startDate.slice(0, 4));
          // `available` already reserves the old count.
          if (growth > balanceFor(draft, owner.id, year, request.type).available) {
            throw new AppError('INSUFFICIENT_BALANCE');
          }
        }
        request.days = days;
      }
      const at = timestamp(this.ctx);
      const status = dto.decision === 'approve' ? 'approved' : 'rejected';
      request.status = status;
      request.decidedById = viewer.id;
      request.decidedAt = at;
      request.decisionNote = dto.note;
      request.updatedAt = at;
      recordAudit(
        draft,
        at,
        viewer,
        `leave.${status}`,
        request.id,
        `${status === 'approved' ? 'Approved' : 'Rejected'} ${describe(request, owner)}`,
      );
      return toLeaveRequest(draft, viewer, request, today(this.ctx, draft));
    });
  }

  cancel(auth: AuthContext, id: string): Promise<LeaveRequest> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      const { request, owner } = findVisibleRequest(draft, viewer, id);
      if (owner.id !== viewer.id && !can(viewer.role, 'leave.decideAll')) {
        throw new AppError('FORBIDDEN');
      }
      const day = today(this.ctx, draft);
      if (!isCancellableBy(viewer, request, day)) throw new AppError('LEAVE_NOT_CANCELLABLE');
      const at = timestamp(this.ctx);
      request.status = 'cancelled';
      request.updatedAt = at;
      recordAudit(
        draft,
        at,
        viewer,
        'leave.cancelled',
        request.id,
        `Cancelled ${describe(request, owner)}`,
      );
      return toLeaveRequest(draft, viewer, request, day);
    });
  }

  balances(auth: AuthContext, query: LeaveBalanceQuery): LeaveBalanceSummary {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    const employee = findVisibleEmployee(db, viewer, query.employeeId ?? viewer.id);
    if (!canSeeFull(viewer, employee)) throw new AppError('FORBIDDEN');
    return balanceSummary(db, employee, query.year ?? Number(today(this.ctx, db).slice(0, 4)));
  }

  adjustBalance(auth: AuthContext, dto: AdjustLeaveBalanceDTO): Promise<LeaveBalanceSummary> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'leave.adjustBalances');
      const employee = findVisibleEmployee(draft, viewer, dto.employeeId);
      if (employee.id === viewer.id) throw new AppError('SELF_ACTION_FORBIDDEN');
      const { available } = balanceFor(draft, employee.id, dto.year, dto.type);
      if (dto.days < 0 && available + dto.days < 0) throw new AppError('INSUFFICIENT_BALANCE');
      const at = timestamp(this.ctx);
      draft.leaveAdjustments.push({ ...dto, id: randomUUID(), byId: viewer.id, at });
      recordAudit(
        draft,
        at,
        viewer,
        'leave.balance_adjusted',
        employee.id,
        `Adjusted the ${dto.type} balance of ${employee.name} for ${dto.year} by ${dto.days} day(s)`,
      );
      return balanceSummary(draft, employee, dto.year);
    });
  }
}
