import {
  dateInTimeZone,
  isRealDate,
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
