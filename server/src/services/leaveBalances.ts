import {
  BalanceLeaveTypeSchema,
  YEARLY_ENTITLEMENT,
  type BalanceLeaveType,
  type LeaveBalance,
  type LeaveBalanceSummary,
  type LeaveStatus,
} from '@app/shared';
import type { Database, EmployeeRecord } from '../repositories/dataStore';

/** Computed from requests and adjustments, never stored. Pending requests reserve days. */
export function balanceFor(
  db: Readonly<Database>,
  employeeId: string,
  year: number,
  type: BalanceLeaveType,
): LeaveBalance {
  const sumDays = (status: LeaveStatus): number =>
    db.leaveRequests
      .filter(
        (item) =>
          item.employeeId === employeeId &&
          item.type === type &&
          item.status === status &&
          Number(item.startDate.slice(0, 4)) === year,
      )
      .reduce((total, item) => total + item.days, 0);

  const entitled = YEARLY_ENTITLEMENT[type];
  const adjusted = db.leaveAdjustments
    .filter((item) => item.employeeId === employeeId && item.type === type && item.year === year)
    .reduce((total, item) => total + item.days, 0);
  const used = sumDays('approved');
  const pending = sumDays('pending');
  const available = entitled + adjusted - used - pending;
  return { type, entitled, adjusted, used, pending, available };
}

export function balanceSummary(
  db: Readonly<Database>,
  employee: EmployeeRecord,
  year: number,
): LeaveBalanceSummary {
  return {
    employeeId: employee.id,
    employeeName: employee.name,
    year,
    balances: BalanceLeaveTypeSchema.options.map((type) => balanceFor(db, employee.id, year, type)),
  };
}
