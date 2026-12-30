import { z } from 'zod';

/*
 * Calendar dates are `YYYY-MM-DD` strings with no time zone. They compare correctly with < and >.
 * Never build one from a local-time Date; use dateInTimeZone.
 */

const DAY_MS = 86_400_000;

export const MAX_RANGE_DAYS = 92;

function parseUtc(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`);
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = parseUtc(value);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export const IsoDateSchema = z
  .string()
  .refine(isRealDate, 'Must be a valid date in YYYY-MM-DD format')
  .refine((value) => value >= '1950-01-01' && value <= '2100-12-31', 'Date is out of range');

/** ISO 8601 UTC with milliseconds, as produced by Date.prototype.toISOString. */
export const IsoDateTimeSchema = z.string().refine((value) => {
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString() === value;
}, 'Must be a UTC timestamp like 2026-12-28T12:00:00.000Z');

export function addDays(date: string, days: number): string {
  return new Date(parseUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Number of dates from `from` to `to`, both included. 1 when they are equal. */
export function inclusiveDays(from: string, to: string): number {
  return Math.round((parseUtc(to) - parseUtc(from)) / DAY_MS) + 1;
}

/** Every date from `from` to `to`, both included. */
export function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

/** 0 is Sunday, 6 is Saturday. */
export function dayOfWeek(date: string): number {
  return new Date(parseUtc(date)).getUTCDay();
}

/** Monday to Friday, and not a holiday. */
export function isWorkingDay(date: string, holidayDates: ReadonlySet<string>): boolean {
  const day = dayOfWeek(date);
  return day !== 0 && day !== 6 && !holidayDates.has(date);
}

export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function zonedAsUtc(time: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(time));
  const read = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  return Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour') % 24,
    read('minute'),
    read('second'),
  );
}

/** The calendar date of an instant in the given zone. */
export function dateInTimeZone(instant: Date, timeZone: string): string {
  return new Date(zonedAsUtc(instant.getTime(), timeZone)).toISOString().slice(0, 10);
}

/** The `HH:mm` wall-clock time of an instant in the given zone. */
export function timeInTimeZone(instant: Date, timeZone: string): string {
  return new Date(zonedAsUtc(instant.getTime(), timeZone)).toISOString().slice(11, 16);
}

/** Converts a wall-clock date and `HH:mm` time in the given zone to a UTC ISO timestamp. */
export function zonedDateTimeToIso(date: string, time: string, timeZone: string): string {
  const wall = Date.parse(`${date}T${time}:00.000Z`);
  const firstGuess = wall - (zonedAsUtc(wall, timeZone) - wall);
  const offset = zonedAsUtc(firstGuess, timeZone) - firstGuess;
  return new Date(wall - offset).toISOString();
}

/** The from/to rules of the calendar and attendance queries, for use with superRefine. */
export function checkDateRange(range: { from: string; to: string }, ctx: z.RefinementCtx): void {
  if (range.from > range.to) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'Must not be before from' });
  } else if (inclusiveDays(range.from, range.to) > MAX_RANGE_DAYS) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: `Range must be at most ${MAX_RANGE_DAYS} days`,
    });
  }
}
