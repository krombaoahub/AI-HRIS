import { z } from 'zod';
import { IdSchema } from './common';
import { checkDateRange, IsoDateSchema } from './dates';
import { DayPartSchema, LeaveTypeSchema } from './leave';
import { ScopeSchema } from './permissions';

/** `scope` defaults to defaultCalendarScope(role) on the server. */
export const CalendarQuerySchema = z
  .object({ from: IsoDateSchema, to: IsoDateSchema, scope: ScopeSchema.optional() })
  .strict()
  .superRefine(checkDateRange);
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;

const dates = { startDate: IsoDateSchema, endDate: IsoDateSchema };

/** Leave the viewer may see in detail. */
export const CalendarLeaveSchema = z
  .object({
    kind: z.literal('leave'),
    ...dates,
    requestId: IdSchema,
    employeeId: IdSchema,
    employeeName: z.string(),
    departmentName: z.string().nullable(),
    type: LeaveTypeSchema,
    status: z.enum(['pending', 'approved']),
    dayPart: DayPartSchema,
    days: z.number(),
    reason: z.string(),
  })
  .strict();
export type CalendarLeave = z.infer<typeof CalendarLeaveSchema>;

/** A colleague's approved leave, redacted: no type, reason, status or request id. */
export const CalendarAbsenceSchema = z
  .object({
    kind: z.literal('absence'),
    ...dates,
    employeeId: IdSchema,
    employeeName: z.string(),
    dayPart: DayPartSchema,
  })
  .strict();
export type CalendarAbsence = z.infer<typeof CalendarAbsenceSchema>;

export const CalendarAnnouncementSchema = z
  .object({
    kind: z.literal('announcement'),
    ...dates,
    announcementId: IdSchema,
    title: z.string(),
    body: z.string(),
  })
  .strict();
export type CalendarAnnouncement = z.infer<typeof CalendarAnnouncementSchema>;

/** startDate equals endDate. */
export const CalendarHolidaySchema = z
  .object({ kind: z.literal('holiday'), ...dates, holidayId: IdSchema, name: z.string() })
  .strict();
export type CalendarHoliday = z.infer<typeof CalendarHolidaySchema>;

export const CalendarItemSchema = z.discriminatedUnion('kind', [
  CalendarHolidaySchema,
  CalendarAnnouncementSchema,
  CalendarLeaveSchema,
  CalendarAbsenceSchema,
]);
export type CalendarItem = z.infer<typeof CalendarItemSchema>;

export const CalendarSchema = z
  .object({
    from: IsoDateSchema,
    to: IsoDateSchema,
    scope: ScopeSchema,
    items: z.array(CalendarItemSchema),
  })
  .strict();
export type Calendar = z.infer<typeof CalendarSchema>;
