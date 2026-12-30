import { addDays, dayOfWeek, eachDate, isWorkingDay, type CalendarItem } from '@app/shared';

export function shiftMonth(month: string, delta: number): string {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function monthRange(month: string): { first: string; last: string } {
  return { first: `${month}-01`, last: addDays(`${shiftMonth(month, 1)}-01`, -1) };
}

/** Whole weeks, Monday to Sunday, that cover the month. */
export function gridRange(month: string): { from: string; to: string } {
  const { first, last } = monthRange(month);
  return {
    from: addDays(first, -((dayOfWeek(first) + 6) % 7)),
    to: addDays(last, (7 - dayOfWeek(last)) % 7),
  };
}

export function gridWeeks(month: string): string[][] {
  const { from, to } = gridRange(month);
  const days = eachDate(from, to);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

export function holidayDatesOf(items: CalendarItem[]): Set<string> {
  return new Set(items.filter((item) => item.kind === 'holiday').map((item) => item.startDate));
}

/** Leave and absences are not shown on weekends or holidays. */
export function itemsOn(
  items: CalendarItem[],
  date: string,
  holidays: ReadonlySet<string>,
): CalendarItem[] {
  return items.filter((item) => {
    if (date < item.startDate || date > item.endDate) return false;
    if (item.kind === 'holiday' || item.kind === 'announcement') return true;
    return isWorkingDay(date, holidays);
  });
}
