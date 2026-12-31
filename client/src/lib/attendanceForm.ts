import {
  addDays,
  dateInTimeZone,
  isRealDate,
  MAX_ENTRY_HOURS,
  timeInTimeZone,
  zonedDateTimeToIso,
  type AttendanceEntry,
} from '@app/shared';

export interface EntryValues {
  employeeId: string;
  dateIn: string;
  timeIn: string;
  dateOut: string;
  timeOut: string;
  reason: string;
}

/** The form's starting values, in the company time zone. */
export function entryValues(entry: AttendanceEntry | null, timeZone: string): EntryValues {
  const date = (value: string) => dateInTimeZone(new Date(value), timeZone);
  const time = (value: string) => timeInTimeZone(new Date(value), timeZone);
  return {
    employeeId: entry?.employeeId ?? '',
    dateIn: entry ? date(entry.timeIn) : '',
    timeIn: entry ? time(entry.timeIn) : '',
    dateOut: entry?.timeOut ? date(entry.timeOut) : '',
    timeOut: entry?.timeOut ? time(entry.timeOut) : '',
    reason: '',
  };
}

const isTime = (value: string) => /^\d{2}:\d{2}/.test(value);

/**
 * Converts both ends to timestamps. With `initial`, an unchanged end is left out.
 * A missing half of a needed end is reported under its own field.
 */
export function entryTimes(values: EntryValues, timeZone: string, initial?: EntryValues) {
  const errors: Partial<Record<string, string>> = {};
  const times: { timeIn?: string; timeOut?: string } = {};
  const ends = [
    ['timeIn', 'dateIn', 'timeIn'],
    ['timeOut', 'dateOut', 'timeOut'],
  ] as const;

  ends.forEach(([key, dateField, timeField]) => {
    const date = values[dateField];
    const time = values[timeField];
    if (initial && date === initial[dateField] && time === initial[timeField]) return;
    if (!isRealDate(date)) errors[dateField] = 'Date is required';
    if (!isTime(time)) errors[timeField] = 'Time is required';
    if (isRealDate(date) && isTime(time)) {
      times[key] = zonedDateTimeToIso(date, time.slice(0, 5), timeZone);
    }
  });

  return { times, errors };
}

/** The first date on which the time out follows the time in: overnight, the next day. */
export function suggestedDateOut({ dateIn, timeIn, timeOut }: EntryValues): string {
  if (!isRealDate(dateIn) || !isTime(timeIn) || !isTime(timeOut)) return '';
  return timeOut > timeIn ? dateIn : addDays(dateIn, 1);
}

/**
 * Says which rule the changed times break. An unchanged end is taken from `entry`.
 * Whether a time is in the future is left to the server, whose clock decides.
 */
export function entryTimeErrors(
  times: { timeIn?: string; timeOut?: string },
  values: EntryValues,
  entry: AttendanceEntry | null,
): Partial<Record<string, string>> {
  const timeIn = times.timeIn ?? entry?.timeIn;
  const timeOut = times.timeOut ?? entry?.timeOut;
  const changed = times.timeIn !== undefined || times.timeOut !== undefined;
  if (!changed || !timeIn || !timeOut) return {};
  const length = Date.parse(timeOut) - Date.parse(timeIn);
  if (length <= 0) {
    return values.dateIn === values.dateOut
      ? { timeOut: 'Time out must be after time in. For a night shift, choose the next day' }
      : { dateOut: 'Date out is before date in' };
  }
  if (length > MAX_ENTRY_HOURS * 3_600_000) {
    return {
      dateOut: `Time out is more than ${MAX_ENTRY_HOURS} hours after time in. Check the date`,
    };
  }
  return {};
}
