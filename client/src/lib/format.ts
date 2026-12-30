import { dateInTimeZone, timeInTimeZone, type DayPart } from '@app/shared';

// Calendar dates have no zone, so they are formatted as UTC and never pass through local time.
const DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const MONTH = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });

export function formatDate(date: string): string {
  return DATE.format(Date.parse(`${date}T00:00:00.000Z`));
}

export function formatDateRange(startDate: string, endDate: string): string {
  return startDate === endDate
    ? formatDate(startDate)
    : `${formatDate(startDate)} to ${formatDate(endDate)}`;
}

/** `month` is `YYYY-MM`. */
export function formatMonth(month: string): string {
  return MONTH.format(Date.parse(`${month}-01T00:00:00.000Z`));
}

export function formatTime(timestamp: string, timeZone: string): string {
  return timeInTimeZone(new Date(timestamp), timeZone);
}

export function formatDateTime(timestamp: string, timeZone: string): string {
  const date = dateInTimeZone(new Date(timestamp), timeZone);
  return `${formatDate(date)} ${formatTime(timestamp, timeZone)}`;
}

export function formatMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function formatDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

export function halfDaySuffix(dayPart: DayPart): string {
  if (dayPart === 'am') return ' (morning)';
  return dayPart === 'pm' ? ' (afternoon)' : '';
}

/** The two years before today's, today's, and the next. */
export function yearOptions(today: string): number[] {
  const year = Number(today.slice(0, 4));
  return [year - 2, year - 1, year, year + 1];
}
