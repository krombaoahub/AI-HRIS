import { z } from 'zod';
import { IdSchema, REASON_MAX_LENGTH, requiredText } from './common';
import { checkDateRange, IsoDateSchema, IsoDateTimeSchema } from './dates';
import { ScopeSchema } from './permissions';
import { GeoPositionSchema } from './workLocations';

/** An entry still open after this long is stale: the person forgot to time out. */
export const STALE_AFTER_HOURS = 16;
/** Longest entry a manual correction may produce. */
export const MAX_ENTRY_HOURS = 24;

export const AttendanceEntrySchema = z
  .object({
    id: IdSchema,
    employeeId: IdSchema,
    employeeName: z.string(),
    /** Company-zone date of timeIn, also for shifts that end after midnight. */
    workDate: IsoDateSchema,
    timeIn: IsoDateTimeSchema,
    timeOut: IsoDateTimeSchema.nullable(),
    /** Whole minutes, rounded down. Null while open. */
    workedMinutes: z.number().int().min(0).nullable(),
    /** Open for more than STALE_AFTER_HOURS. */
    isStale: z.boolean(),
    /** Null unless the entry was created or changed by hr/admin. */
    correction: z
      .object({
        byName: z.string(),
        at: IsoDateTimeSchema,
        reason: z.string(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type AttendanceEntry = z.infer<typeof AttendanceEntrySchema>;

export const AttendanceStateSchema = z.enum(['not_started', 'working', 'finished']);
export type AttendanceState = z.infer<typeof AttendanceStateSchema>;

/** The viewer's own status. Also returned by time-in and time-out. */
export const AttendanceTodaySchema = z
  .object({
    date: IsoDateSchema,
    serverTime: IsoDateTimeSchema,
    state: AttendanceStateSchema,
    /** The open, non-stale entry. It may have started yesterday. */
    openEntry: AttendanceEntrySchema.nullable(),
    /** Entries whose workDate is today, oldest first. */
    entries: z.array(AttendanceEntrySchema),
    /** Sum of the closed entries above. */
    workedMinutes: z.number().int().min(0),
    /** The viewer's stale entries of any date, which HR needs to correct. */
    staleCount: z.number().int().min(0),
    /** Whether time in and time out need a position: at least one work location exists. */
    locationRequired: z.boolean(),
  })
  .strict();
export type AttendanceToday = z.infer<typeof AttendanceTodaySchema>;

/** Body of time-in and time-out. `position` is needed while `locationRequired` is true. */
export const TimeClockSchema = z.object({ position: GeoPositionSchema.optional() }).strict();
export type TimeClockDTO = z.infer<typeof TimeClockSchema>;

export const AttendanceListQuerySchema = z
  .object({
    scope: ScopeSchema.default('mine'),
    from: IsoDateSchema,
    to: IsoDateSchema,
    employeeId: IdSchema.optional(),
  })
  .strict()
  .superRefine(checkDateRange);
export type AttendanceListQuery = z.infer<typeof AttendanceListQuerySchema>;

/** For a day somebody forgot to time in at all. */
export const CreateAttendanceEntrySchema = z
  .object({
    employeeId: IdSchema,
    timeIn: IsoDateTimeSchema,
    timeOut: IsoDateTimeSchema,
    reason: requiredText('Reason', REASON_MAX_LENGTH),
  })
  .strict();
export type CreateAttendanceEntryDTO = z.infer<typeof CreateAttendanceEntrySchema>;

export const CorrectAttendanceEntrySchema = z
  .object({
    timeIn: IsoDateTimeSchema.optional(),
    timeOut: IsoDateTimeSchema.optional(),
    reason: requiredText('Reason', REASON_MAX_LENGTH),
  })
  .strict()
  .refine(
    (value) => value.timeIn !== undefined || value.timeOut !== undefined,
    'Time in or time out is required',
  );
export type CorrectAttendanceEntryDTO = z.infer<typeof CorrectAttendanceEntrySchema>;
