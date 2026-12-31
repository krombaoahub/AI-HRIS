import { calendarScopesFor, can, isWorkingDay, type Dashboard, type OutToday } from '@app/shared';
import type { Database, EmployeeRecord, LeaveRequestRecord } from '../repositories/dataStore';
import { compareIgnoringCase, compareText } from '../utils/sort';
import { canDecideLeave, isInCalendarScope, requireViewer } from './access';
import { visibleAnnouncements } from './announcementService';
import { attendanceToday } from './attendanceService';
import { companyTimeZone, today, type AuthContext, type ServiceContext } from './context';
import { sortedHolidays } from './holidayService';
import { balanceSummary } from './leaveBalances';
import { isStale, toAnnouncement, toHoliday } from './mappers';

/** Approved leave of active employees covering `date`; none on weekends and holidays. */
function leaveOn(
  db: Readonly<Database>,
  date: string,
): { request: LeaveRequestRecord; owner: EmployeeRecord }[] {
  if (!isWorkingDay(date, new Set(db.holidays.map((item) => item.date)))) return [];
  return db.leaveRequests.flatMap((request) => {
    const owner = db.employees.find((item) => item.id === request.employeeId);
    const covers = request.startDate <= date && date <= request.endDate;
    return owner?.status === 'active' && covers && request.status === 'approved'
      ? [{ request, owner }]
      : [];
  });
}

export class DashboardService {
  constructor(private readonly ctx: ServiceContext) {}

  get(auth: AuthContext): Dashboard {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    const now = this.ctx.now();
    const date = today(this.ctx, db);
    const zone = companyTimeZone(db, this.ctx.defaultTimeZone);
    const onLeave = leaveOn(db, date);

    const scopes = calendarScopesFor(viewer.role);
    const widest = scopes[scopes.length - 1];
    // Never the leave type or reason, for any role.
    const outToday: OutToday[] = onLeave
      .filter(({ owner }) => isInCalendarScope(viewer, owner, widest))
      .sort(
        (a, b) =>
          compareIgnoringCase(a.owner.name, b.owner.name) ||
          compareText(a.request.id, b.request.id),
      )
      .map(({ request, owner }) => ({
        employeeId: owner.id,
        employeeName: owner.name,
        dayPart: request.dayPart,
      }));

    const pendingApprovals = can(viewer.role, 'leave.decideTeam')
      ? db.leaveRequests.filter((request) => {
          const owner = db.employees.find((item) => item.id === request.employeeId);
          return owner !== undefined && canDecideLeave(viewer, request, owner);
        }).length
      : null;

    const active = new Set(
      db.employees.filter((item) => item.status === 'active').map((item) => item.id),
    );
    const headcount = can(viewer.role, 'company.view')
      ? {
          active: active.size,
          onLeaveToday: new Set(onLeave.map(({ owner }) => owner.id)).size,
          timedInNow: new Set(
            db.attendance
              .filter(
                (item) =>
                  active.has(item.employeeId) && item.timeOut === null && !isStale(item, now),
              )
              .map((item) => item.employeeId),
          ).size,
        }
      : null;

    return {
      today: date,
      attendance: attendanceToday(db, viewer.id, now, zone),
      leaveBalances: balanceSummary(db, viewer, Number(date.slice(0, 4))),
      myPendingRequests: db.leaveRequests.filter(
        (item) => item.employeeId === viewer.id && item.status === 'pending',
      ).length,
      pendingApprovals,
      outToday,
      upcomingHolidays: sortedHolidays(db)
        .filter((item) => item.date >= date)
        .slice(0, 3)
        .map(toHoliday),
      announcements: visibleAnnouncements(db, viewer)
        .filter((item) => item.endDate === null || item.endDate >= date)
        .slice(0, 5)
        .map((item) => toAnnouncement(db, viewer, item)),
      headcount,
    };
  }
}
