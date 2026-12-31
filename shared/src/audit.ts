import { z } from 'zod';
import { IdSchema } from './common';
import { IsoDateTimeSchema } from './dates';

export const AuditActionSchema = z.enum([
  'auth.login',
  'auth.password_changed',
  'employee.created',
  'employee.updated',
  'employee.role_changed',
  'employee.deactivated',
  'employee.reactivated',
  'employee.password_reset',
  'department.created',
  'department.updated',
  'department.deleted',
  'leave.approved',
  'leave.rejected',
  'leave.cancelled',
  'leave.balance_adjusted',
  'attendance.created',
  'attendance.corrected',
  'holiday.created',
  'holiday.updated',
  'holiday.deleted',
  'workLocation.created',
  'workLocation.updated',
  'workLocation.deleted',
  'announcement.created',
  'announcement.updated',
  'announcement.deleted',
  'settings.updated',
]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

export const AuditEntrySchema = z
  .object({
    id: IdSchema,
    at: IsoDateTimeSchema,
    actorId: IdSchema,
    actorName: z.string(),
    action: AuditActionSchema,
    /** Id of the affected record. For `settings.updated`, which has none, the actor. */
    targetId: IdSchema,
    /** Readable text. Never contains passwords, tokens, leave reasons or decision notes. */
    summary: z.string(),
  })
  .strict();
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const AUDIT_PAGE_SIZE = 50;

export const AuditListQuerySchema = z
  .object({
    action: AuditActionSchema.optional(),
    /** 1-based, AUDIT_PAGE_SIZE entries each. */
    page: z
      .string()
      .regex(/^[1-9]\d{0,5}$/, 'Must be a positive whole number')
      .transform(Number)
      .optional(),
  })
  .strict();
export type AuditListQuery = z.infer<typeof AuditListQuerySchema>;

/** The whole response body: the only list with `total`. */
export const AuditPageSchema = z
  .object({ data: z.array(AuditEntrySchema), total: z.number().int().min(0) })
  .strict();
export type AuditPage = z.infer<typeof AuditPageSchema>;
