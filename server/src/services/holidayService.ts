import type { Holiday, HolidayInput, HolidayListQuery } from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, HolidayRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareText } from '../utils/sort';
import { requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { timestamp, type AuthContext, type ServiceContext } from './context';
import { toHoliday } from './mappers';

export function sortedHolidays(db: Readonly<Database>): HolidayRecord[] {
  return [...db.holidays].sort((a, b) => compareText(a.date, b.date) || compareText(a.id, b.id));
}

function findHoliday(db: Readonly<Database>, id: string): HolidayRecord {
  const holiday = db.holidays.find((item) => item.id === id);
  if (!holiday) throw new AppError('HOLIDAY_NOT_FOUND');
  return holiday;
}

function requireFreeDate(db: Database, date: string, ownId?: string): void {
  if (db.holidays.some((item) => item.date === date && item.id !== ownId)) {
    throw new AppError('HOLIDAY_DATE_TAKEN');
  }
}

export class HolidayService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext, query: HolidayListQuery): Holiday[] {
    const db = this.ctx.store.read();
    requireViewer(db, auth);
    return sortedHolidays(db)
      .filter((item) => query.year === undefined || Number(item.date.slice(0, 4)) === query.year)
      .map(toHoliday);
  }

  create(auth: AuthContext, input: HolidayInput): Promise<Holiday> {
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'holidays.manage');
      requireFreeDate(draft, input.date);
      const holiday = { id: randomUUID(), date: input.date, name: input.name };
      draft.holidays.push(holiday);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'holiday.created',
        holiday.id,
        `Added holiday ${holiday.name} on ${holiday.date}`,
      );
      return toHoliday(holiday);
    });
  }

  async update(auth: AuthContext, id: string, input: HolidayInput): Promise<Holiday> {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'holidays.manage');
    const current = findHoliday(db, id);
    if (current.date === input.date && current.name === input.name) return toHoliday(current);

    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'holidays.manage');
      const holiday = findHoliday(draft, id);
      requireFreeDate(draft, input.date, id);
      holiday.date = input.date;
      holiday.name = input.name;
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'holiday.updated',
        id,
        `Updated holiday ${holiday.name} on ${holiday.date}`,
      );
      return toHoliday(holiday);
    });
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    await this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'holidays.manage');
      const holiday = findHoliday(draft, id);
      draft.holidays = draft.holidays.filter((item) => item.id !== id);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'holiday.deleted',
        id,
        `Deleted holiday ${holiday.name} on ${holiday.date}`,
      );
    });
  }
}
