import { z } from 'zod';
import { AnnouncementSchema } from './announcements';
import { AttendanceTodaySchema } from './attendance';
import { IdSchema } from './common';
import { IsoDateSchema } from './dates';
import { HolidaySchema } from './holidays';
import { DayPartSchema, LeaveBalanceSummarySchema } from './leave';

/** Never contains the leave type or reason, for any role. */
export const OutTodaySchema = z
  .object({ employeeId: IdSchema, employeeName: z.string(), dayPart: DayPartSchema })
  .strict();
export type OutToday = z.infer<typeof OutTodaySchema>;

export const HeadcountSchema = z
  .object({
    active: z.number().int().min(0),
    onLeaveToday: z.number().int().min(0),
    timedInNow: z.number().int().min(0),
  })
  .strict();
export type Headcount = z.infer<typeof HeadcountSchema>;

export const DashboardSchema = z
  .object({
    today: IsoDateSchema,
    attendance: AttendanceTodaySchema,
    leaveBalances: LeaveBalanceSummarySchema,
    myPendingRequests: z.number().int().min(0),
    /** Requests the viewer can decide now. Null for employees. */
    pendingApprovals: z.number().int().min(0).nullable(),
    outToday: z.array(OutTodaySchema),
    /** The next three, today included. */
    upcomingHolidays: z.array(HolidaySchema).max(3),
    /** The five newest visible ones that have not ended. */
    announcements: z.array(AnnouncementSchema).max(5),
    /** Null unless the viewer has company.view. */
    headcount: HeadcountSchema.nullable(),
  })
  .strict();
export type Dashboard = z.infer<typeof DashboardSchema>;
