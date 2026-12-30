import { z } from 'zod';
import {
  IdSchema,
  REASON_MAX_LENGTH,
  requiredText,
  YearQuerySchema,
  YearSchema,
} from './common';
import { eachDate, IsoDateSchema, IsoDateTimeSchema, isWorkingDay, rangesOverlap } from './dates';
import { ScopeSchema } from './permissions';

export const LeaveTypeSchema = z.enum(['vacation', 'sick', 'emergency', 'unpaid']);
export type LeaveType = z.infer<typeof LeaveTypeSchema>;

/** Types with a yearly balance. Unpaid leave has none and is never limited. */
export const BalanceLeaveTypeSchema = z.enum(['vacation', 'sick', 'emergency']);
export type BalanceLeaveType = z.infer<typeof BalanceLeaveTypeSchema>;

export function hasBalance(type: LeaveType): type is BalanceLeaveType {
  return type !== 'unpaid';
}

/** Days per calendar year for every employee. No proration and no carry-over. */
export const YEARLY_ENTITLEMENT: Readonly<Record<BalanceLeaveType, number>> = {
  vacation: 15,
  sick: 10,
  emergency: 5,
};

export const MAX_BACKDATE_DAYS = 30;

export const LeaveStatusSchema = z.enum(['pending', 'approved', 'rejected', 'cancelled']);
export type LeaveStatus = z.infer<typeof LeaveStatusSchema>;

export const DayPartSchema = z.enum(['full', 'am', 'pm']);
export type DayPart = z.infer<typeof DayPartSchema>;

export const LeaveRequestSchema = z
  .object({
    id: IdSchema,
    employeeId: IdSchema,
    employeeName: z.string(),
    departmentName: z.string().nullable(),
    type: LeaveTypeSchema,
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    dayPart: DayPartSchema,
    /** Working days charged, in steps of 0.5. */
    days: z.number().min(0.5),
    reason: z.string(),
    status: LeaveStatusSchema,
    decidedByName: z.string().nullable(),
    decidedAt: IsoDateTimeSchema.nullable(),
    decisionNote: z.string(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
    /** Computed for the viewer. The UI shows its buttons from these. */
    canDecide: z.boolean(),
    canCancel: z.boolean(),
  })
  .strict();
export type LeaveRequest = z.infer<typeof LeaveRequestSchema>;

export const CreateLeaveRequestSchema = z
  .object({
    type: LeaveTypeSchema,
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    dayPart: DayPartSchema,
    reason: requiredText('Reason', REASON_MAX_LENGTH),
  })
  .strict()
  .refine((value) => value.startDate <= value.endDate, {
    path: ['endDate'],
    message: 'End date must not be before start date',
  })
  .refine((value) => value.startDate.slice(0, 4) === value.endDate.slice(0, 4), {
    path: ['endDate'],
    message: 'A request must stay within one calendar year. File one request per year',
  })
  .refine((value) => value.dayPart === 'full' || value.startDate === value.endDate, {
    path: ['dayPart'],
    message: 'A half day must start and end on the same date',
  });
export type CreateLeaveRequestDTO = z.infer<typeof CreateLeaveRequestSchema>;

export const DecideLeaveRequestSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    /** Required when rejecting; send "" when approving without a note. */
    note: z.string().trim().max(REASON_MAX_LENGTH, `Note must be at most ${REASON_MAX_LENGTH} characters`),
  })
  .strict()
  .refine((value) => value.decision === 'approve' || value.note.length > 0, {
    path: ['note'],
    message: 'A note is required when rejecting',
  });
export type DecideLeaveRequestDTO = z.infer<typeof DecideLeaveRequestSchema>;

export const LeaveListQuerySchema = z
  .object({
    scope: ScopeSchema.default('mine'),
    status: LeaveStatusSchema.optional(),
    employeeId: IdSchema.optional(),
    year: YearQuerySchema.optional(),
  })
  .strict();
export type LeaveListQuery = z.infer<typeof LeaveListQuerySchema>;

export const LeaveBalanceSchema = z
  .object({
    type: BalanceLeaveTypeSchema,
    entitled: z.number(),
    adjusted: z.number(),
    used: z.number(),
    pending: z.number(),
    /** entitled + adjusted - used - pending */
    available: z.number(),
  })
  .strict();
export type LeaveBalance = z.infer<typeof LeaveBalanceSchema>;

export const LeaveBalanceSummarySchema = z
  .object({
    employeeId: IdSchema,
    employeeName: z.string(),
    year: YearSchema,
    /** Always vacation, sick, emergency, in that order. */
    balances: z.array(LeaveBalanceSchema).length(3),
  })
  .strict();
export type LeaveBalanceSummary = z.infer<typeof LeaveBalanceSummarySchema>;

/** Defaults: the viewer, and the current year in the company time zone. */
export const LeaveBalanceQuerySchema = z
  .object({ employeeId: IdSchema.optional(), year: YearQuerySchema.optional() })
  .strict();
export type LeaveBalanceQuery = z.infer<typeof LeaveBalanceQuerySchema>;

export const AdjustLeaveBalanceSchema = z
  .object({
    employeeId: IdSchema,
    year: YearSchema,
    type: BalanceLeaveTypeSchema,
    /** Added to the balance; negative removes days. */
    days: z
      .number()
      .min(-365)
      .max(365)
      .multipleOf(0.5, 'Must be in steps of 0.5')
      .refine((value) => value !== 0, 'Must not be zero'),
    reason: requiredText('Reason', REASON_MAX_LENGTH),
  })
  .strict();
export type AdjustLeaveBalanceDTO = z.infer<typeof AdjustLeaveBalanceSchema>;

interface LeaveDates {
  startDate: string;
  endDate: string;
  dayPart: DayPart;
}

/** Working days in the request: 0 when it only covers weekends and holidays. */
export function countLeaveDays(leave: LeaveDates, holidayDates: ReadonlySet<string>): number {
  const days = eachDate(leave.startDate, leave.endDate).filter((date) =>
    isWorkingDay(date, holidayDates),
  ).length;
  return leave.dayPart === 'full' ? days : days * 0.5;
}

/** A morning and an afternoon half day on the same date do not conflict. */
export function leaveConflicts(a: LeaveDates, b: LeaveDates): boolean {
  if (!rangesOverlap(a, b)) return false;
  return a.dayPart === 'full' || b.dayPart === 'full' || a.dayPart === b.dayPart;
}
