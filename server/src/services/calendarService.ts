import {
  calendarScopesFor,
  defaultCalendarScope,
  isAddressedTo,
  rangesOverlap,
  type Calendar,
  type CalendarItem,
  type CalendarQuery,
} from '@app/shared';
import type { Database, EmployeeRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareIgnoringCase, compareText } from '../utils/sort';
import { canSeeFull, isInCalendarScope, requireViewer } from './access';
import type { AuthContext, ServiceContext } from './context';
import { departmentName } from './mappers';

const KIND_ORDER: Record<CalendarItem['kind'], number> = {
  holiday: 0,
  announcement: 1,
  leave: 2,
  absence: 3,
};

interface Sortable {
  item: CalendarItem;
  label: string;
  id: string;
}

/** Each request of the selected people, redacted for the viewer. */
function leaveItems(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
  people: ReadonlyMap<string, EmployeeRecord>,
  range: { startDate: string; endDate: string },
): Sortable[] {
  const items: Sortable[] = [];
  for (const request of db.leaveRequests) {
    const owner = people.get(request.employeeId);
    const { status } = request;
    if (!owner || !rangesOverlap(request, range)) continue;
    if (status !== 'pending' && status !== 'approved') continue;

    const base = {
      startDate: request.startDate,
      endDate: request.endDate,
      employeeId: owner.id,
      employeeName: owner.name,
      dayPart: request.dayPart,
    };
    if (canSeeFull(viewer, owner)) {
      items.push({
        id: request.id,
        label: owner.name,
        item: {
          kind: 'leave',
          ...base,
          requestId: request.id,
          departmentName: departmentName(db, owner.departmentId),
          type: request.type,
          status,
          days: request.days,
          reason: request.reason,
        },
      });
    } else if (status === 'approved') {
      items.push({ id: request.id, label: owner.name, item: { kind: 'absence', ...base } });
    }
  }
  return items;
}

export class CalendarService {
  constructor(private readonly ctx: ServiceContext) {}

  get(auth: AuthContext, query: CalendarQuery): Calendar {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    const scope = query.scope ?? defaultCalendarScope(viewer.role);
    if (!calendarScopesFor(viewer.role).includes(scope)) throw new AppError('FORBIDDEN');
    const { from, to } = query;
    const range = { startDate: from, endDate: to };

    const people = new Map(
      db.employees
        .filter((item) => item.status === 'active' && isInCalendarScope(viewer, item, scope))
        .map((item) => [item.id, item]),
    );
    const items = leaveItems(db, viewer, people, range);

    for (const holiday of db.holidays) {
      if (holiday.date < from || holiday.date > to) continue;
      items.push({
        id: holiday.id,
        label: holiday.name,
        item: {
          kind: 'holiday',
          startDate: holiday.date,
          endDate: holiday.date,
          holidayId: holiday.id,
          name: holiday.name,
        },
      });
    }

    for (const announcement of db.announcements) {
      const { startDate, endDate } = announcement;
      if (startDate === null || endDate === null) continue;
      if (!rangesOverlap({ startDate, endDate }, range)) continue;
      const shown =
        scope === 'company' ||
        announcement.authorId === viewer.id ||
        isAddressedTo(announcement.audience, viewer);
      if (!shown) continue;
      items.push({
        id: announcement.id,
        label: announcement.title,
        item: {
          kind: 'announcement',
          startDate,
          endDate,
          announcementId: announcement.id,
          title: announcement.title,
          body: announcement.body,
        },
      });
    }

    items.sort(
      (a, b) =>
        compareText(a.item.startDate, b.item.startDate) ||
        KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind] ||
        compareIgnoringCase(a.label, b.label) ||
        compareText(a.id, b.id),
    );
    return { from, to, scope, items: items.map((entry) => entry.item) };
  }
}
