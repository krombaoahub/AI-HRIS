import {
  dateInTimeZone,
  MAX_ENTRY_HOURS,
  recordScopesFor,
  type AttendanceEntry,
  type AttendanceListQuery,
  type AttendanceToday,
  type CorrectAttendanceEntryDTO,
  type CreateAttendanceEntryDTO,
  type TimeClockDTO,
} from '@app/shared';
import { randomUUID } from 'crypto';
import type { AttendanceRecord, Database } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareText } from '../utils/sort';
import { findVisibleEmployee, isInRecordScope, requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { companyTimeZone, type AuthContext, type ServiceContext } from './context';
import { employeeName, isStale, toAttendanceEntry } from './mappers';
import { requireWorkLocation } from './workLocationService';

const EARLIEST_WORK_DATE = '1950-01-01';

export function attendanceToday(
  db: Readonly<Database>,
  employeeId: string,
  now: Date,
  timeZone: string,
): AttendanceToday {
  const date = dateInTimeZone(now, timeZone);
  const own = db.attendance.filter((item) => item.employeeId === employeeId);
  const open = own.find((item) => item.timeOut === null && !isStale(item, now));
  const entries = own
    .filter((item) => item.workDate === date)
    .sort((a, b) => compareText(a.timeIn, b.timeIn) || compareText(a.id, b.id))
    .map((item) => toAttendanceEntry(db, item, now));
  const finished = entries.some((item) => item.timeOut !== null);
  return {
    date,
    serverTime: now.toISOString(),
    state: open ? 'working' : finished ? 'finished' : 'not_started',
    openEntry: open ? toAttendanceEntry(db, open, now) : null,
    entries,
    workedMinutes: entries.reduce((total, item) => total + (item.workedMinutes ?? 0), 0),
    staleCount: own.filter((item) => isStale(item, now)).length,
    locationRequired: db.workLocations.length > 0,
  };
}

/** The time an entry covers, for overlap checks. Open entries end now; stale ones at once. */
function span(entry: AttendanceRecord, now: Date): { start: number; end: number } {
  const start = Date.parse(entry.timeIn);
  if (entry.timeOut !== null) return { start, end: Date.parse(entry.timeOut) };
  return { start, end: isStale(entry, now) ? start : now.getTime() };
}

/** Rules for an entry written by hr or admin. */
function requireValidTimes(db: Database, entry: AttendanceRecord, now: Date): void {
  const timeIn = Date.parse(entry.timeIn);
  const timeOut = entry.timeOut === null ? null : Date.parse(entry.timeOut);
  const invalid =
    entry.workDate < EARLIEST_WORK_DATE ||
    timeIn > now.getTime() ||
    (timeOut !== null &&
      (timeOut <= timeIn ||
        timeOut - timeIn > MAX_ENTRY_HOURS * 3_600_000 ||
        timeOut > now.getTime()));
  if (invalid) throw new AppError('ATTENDANCE_TIME_INVALID');

  const candidate = span(entry, now);
  const overlaps = db.attendance.some((other) => {
    if (other.id === entry.id || other.employeeId !== entry.employeeId) return false;
    const existing = span(other, now);
    return candidate.start < existing.end && existing.start < candidate.end;
  });
  if (overlaps) throw new AppError('ATTENDANCE_OVERLAP');
}

export class AttendanceService {
  constructor(private readonly ctx: ServiceContext) {}

  today(auth: AuthContext): AttendanceToday {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    const zone = companyTimeZone(db, this.ctx.defaultTimeZone);
    return attendanceToday(db, viewer.id, this.ctx.now(), zone);
  }

  timeIn(auth: AuthContext, dto: TimeClockDTO): Promise<AttendanceToday> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      const now = this.ctx.now();
      const working = draft.attendance.some(
        (item) => item.employeeId === viewer.id && item.timeOut === null && !isStale(item, now),
      );
      if (working) throw new AppError('ALREADY_TIMED_IN');
      requireWorkLocation(draft, dto.position);
      const zone = companyTimeZone(draft, this.ctx.defaultTimeZone);
      draft.attendance.push({
        id: randomUUID(),
        employeeId: viewer.id,
        workDate: dateInTimeZone(now, zone),
        timeIn: now.toISOString(),
        timeOut: null,
        correction: null,
      });
      return attendanceToday(draft, viewer.id, now, zone);
    });
  }

  timeOut(auth: AuthContext, dto: TimeClockDTO): Promise<AttendanceToday> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      const now = this.ctx.now();
      const open = draft.attendance.filter(
        (item) => item.employeeId === viewer.id && item.timeOut === null,
      );
      const current = open.find((item) => !isStale(item, now));
      if (!current) {
        throw new AppError(open.length > 0 ? 'ATTENDANCE_ENTRY_STALE' : 'NOT_TIMED_IN');
      }
      requireWorkLocation(draft, dto.position);
      current.timeOut = now.toISOString();
      const zone = companyTimeZone(draft, this.ctx.defaultTimeZone);
      return attendanceToday(draft, viewer.id, now, zone);
    });
  }

  list(auth: AuthContext, query: AttendanceListQuery): AttendanceEntry[] {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    if (!recordScopesFor(viewer.role).includes(query.scope)) throw new AppError('FORBIDDEN');
    const owners = new Set(
      db.employees
        .filter((item) => isInRecordScope(viewer, item, query.scope))
        .map((item) => item.id),
    );
    const now = this.ctx.now();
    return db.attendance
      .filter(
        (item) =>
          owners.has(item.employeeId) &&
          (query.employeeId === undefined || item.employeeId === query.employeeId) &&
          item.workDate >= query.from &&
          item.workDate <= query.to,
      )
      .sort(
        (a, b) =>
          compareText(b.workDate, a.workDate) ||
          compareText(b.timeIn, a.timeIn) ||
          compareText(a.id, b.id),
      )
      .map((item) => toAttendanceEntry(db, item, now));
  }

  create(auth: AuthContext, dto: CreateAttendanceEntryDTO): Promise<AttendanceEntry> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'attendance.correct');
      const employee = findVisibleEmployee(draft, viewer, dto.employeeId);
      if (employee.id === viewer.id) throw new AppError('SELF_ACTION_FORBIDDEN');
      const now = this.ctx.now();
      const entry: AttendanceRecord = {
        id: randomUUID(),
        employeeId: employee.id,
        workDate: dateInTimeZone(
          new Date(dto.timeIn),
          companyTimeZone(draft, this.ctx.defaultTimeZone),
        ),
        timeIn: dto.timeIn,
        timeOut: dto.timeOut,
        correction: { byId: viewer.id, at: now.toISOString(), reason: dto.reason },
      };
      requireValidTimes(draft, entry, now);
      draft.attendance.push(entry);
      recordAudit(
        draft,
        now.toISOString(),
        viewer,
        'attendance.created',
        entry.id,
        `Added an attendance entry for ${employee.name} on ${entry.workDate}`,
      );
      return toAttendanceEntry(draft, entry, now);
    });
  }

  correct(
    auth: AuthContext,
    id: string,
    dto: CorrectAttendanceEntryDTO,
  ): Promise<AttendanceEntry> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'attendance.correct');
      const entry = draft.attendance.find((item) => item.id === id);
      if (!entry) throw new AppError('ATTENDANCE_ENTRY_NOT_FOUND');
      if (entry.employeeId === viewer.id) throw new AppError('SELF_ACTION_FORBIDDEN');
      const now = this.ctx.now();
      if (dto.timeIn !== undefined) {
        entry.timeIn = dto.timeIn;
        const zone = companyTimeZone(draft, this.ctx.defaultTimeZone);
        entry.workDate = dateInTimeZone(new Date(dto.timeIn), zone);
      }
      if (dto.timeOut !== undefined) entry.timeOut = dto.timeOut;
      entry.correction = { byId: viewer.id, at: now.toISOString(), reason: dto.reason };
      requireValidTimes(draft, entry, now);
      recordAudit(
        draft,
        now.toISOString(),
        viewer,
        'attendance.corrected',
        entry.id,
        `Corrected the attendance of ${employeeName(draft, entry.employeeId)} on ${entry.workDate}`,
      );
      return toAttendanceEntry(draft, entry, now);
    });
  }
}
