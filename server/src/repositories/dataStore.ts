import {
  AudienceSchema,
  AuditActionSchema,
  BalanceLeaveTypeSchema,
  DayPartSchema,
  EmployeeStatusSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  LeaveStatusSchema,
  LeaveTypeSchema,
  RoleSchema,
  IdSchema,
  LatitudeSchema,
  LocationRadiusSchema,
  LongitudeSchema,
  UsernameSchema,
} from '@app/shared';
import { z } from 'zod';
import type { AvatarStore } from './avatarStore';

/*
 * Stored records. These are server-only: they hold password and token hashes
 * and never leave the service layer unmapped.
 */

const id = z.string().min(1);

const EmployeeRecordSchema = z
  .object({
    id,
    name: z.string(),
    email: z.string(),
    username: UsernameSchema,
    passwordHash: z.string(),
    mustChangePassword: z.boolean(),
    role: RoleSchema,
    status: EmployeeStatusSchema,
    position: z.string(),
    departmentId: id.nullable(),
    managerId: id.nullable(),
    hireDate: IsoDateSchema,
    phone: z.string(),
    avatarVersion: IdSchema.nullable(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .strict();

const SessionRecordSchema = z
  .object({
    tokenHash: z.string(),
    employeeId: id,
    createdAt: IsoDateTimeSchema,
    expiresAt: IsoDateTimeSchema,
  })
  .strict();

const DepartmentRecordSchema = z
  .object({ id, name: z.string(), positions: z.array(z.string()) })
  .strict();

const LeaveRequestRecordSchema = z
  .object({
    id,
    employeeId: id,
    type: LeaveTypeSchema,
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    dayPart: DayPartSchema,
    days: z.number(),
    reason: z.string(),
    status: LeaveStatusSchema,
    decidedById: id.nullable(),
    decidedAt: IsoDateTimeSchema.nullable(),
    decisionNote: z.string(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .strict();

const LeaveAdjustmentRecordSchema = z
  .object({
    id,
    employeeId: id,
    year: z.number().int(),
    type: BalanceLeaveTypeSchema,
    days: z.number(),
    reason: z.string(),
    byId: id,
    at: IsoDateTimeSchema,
  })
  .strict();

const AttendanceRecordSchema = z
  .object({
    id,
    employeeId: id,
    workDate: IsoDateSchema,
    timeIn: IsoDateTimeSchema,
    timeOut: IsoDateTimeSchema.nullable(),
    correction: z
      .object({ byId: id, at: IsoDateTimeSchema, reason: z.string() })
      .strict()
      .nullable(),
  })
  .strict();

const HolidayRecordSchema = z.object({ id, date: IsoDateSchema, name: z.string() }).strict();

const WorkLocationRecordSchema = z
  .object({
    id,
    name: z.string(),
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    radiusMeters: LocationRadiusSchema,
  })
  .strict();

const AnnouncementRecordSchema = z
  .object({
    id,
    title: z.string(),
    body: z.string(),
    audience: AudienceSchema,
    startDate: IsoDateSchema.nullable(),
    endDate: IsoDateSchema.nullable(),
    authorId: id,
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .strict();

const AuditRecordSchema = z
  .object({
    id,
    at: IsoDateTimeSchema,
    actorId: id,
    actorName: z.string(),
    action: AuditActionSchema,
    targetId: id,
    summary: z.string(),
  })
  .strict();

/** The zone name is not checked: an unknown one falls back to the default, it is not a bad file. */
const SettingsRecordSchema = z.object({ companyTimeZone: z.string().nullable() }).strict();

export const DatabaseSchema = z
  .object({
    version: z.literal(6),
    settings: SettingsRecordSchema,
    employees: z.array(EmployeeRecordSchema),
    sessions: z.array(SessionRecordSchema),
    departments: z.array(DepartmentRecordSchema),
    leaveRequests: z.array(LeaveRequestRecordSchema),
    leaveAdjustments: z.array(LeaveAdjustmentRecordSchema),
    attendance: z.array(AttendanceRecordSchema),
    holidays: z.array(HolidayRecordSchema),
    workLocations: z.array(WorkLocationRecordSchema),
    announcements: z.array(AnnouncementRecordSchema),
    auditLog: z.array(AuditRecordSchema),
  })
  .strict();

/* Older formats, read only to upgrade them. */

/** Before work locations. */
export const DatabaseV5Schema = DatabaseSchema.omit({ workLocations: true }).extend({
  version: z.literal(5),
});

/** Before settings. */
export const DatabaseV4Schema = DatabaseV5Schema.omit({ settings: true }).extend({
  version: z.literal(4),
});

/** Before department positions. */
export const DatabaseV3Schema = DatabaseV4Schema.extend({
  version: z.literal(3),
  departments: z.array(DepartmentRecordSchema.omit({ positions: true })),
});

/** Before profile pictures. */
export const DatabaseV2Schema = DatabaseV3Schema.extend({
  version: z.literal(2),
  employees: z.array(EmployeeRecordSchema.omit({ avatarVersion: true })),
});

/** Before usernames. */
export const DatabaseV1Schema = DatabaseV3Schema.extend({
  version: z.literal(1),
  employees: z.array(EmployeeRecordSchema.omit({ avatarVersion: true, username: true })),
});

export type Database = z.infer<typeof DatabaseSchema>;
export type DatabaseV1 = z.infer<typeof DatabaseV1Schema>;
export type DatabaseV2 = z.infer<typeof DatabaseV2Schema>;
export type DatabaseV3 = z.infer<typeof DatabaseV3Schema>;
export type DatabaseV4 = z.infer<typeof DatabaseV4Schema>;
export type DatabaseV5 = z.infer<typeof DatabaseV5Schema>;
export type EmployeeRecord = z.infer<typeof EmployeeRecordSchema>;
export type SessionRecord = z.infer<typeof SessionRecordSchema>;
export type DepartmentRecord = z.infer<typeof DepartmentRecordSchema>;
export type LeaveRequestRecord = z.infer<typeof LeaveRequestRecordSchema>;
export type AttendanceRecord = z.infer<typeof AttendanceRecordSchema>;
export type HolidayRecord = z.infer<typeof HolidayRecordSchema>;
export type WorkLocationRecord = z.infer<typeof WorkLocationRecordSchema>;
export type AnnouncementRecord = z.infer<typeof AnnouncementRecordSchema>;
export type AuditRecord = z.infer<typeof AuditRecordSchema>;

export interface DataStore {
  /** Current state. Callers must not modify it. */
  read(): Readonly<Database>;
  /** Serialized and atomic: if `change` throws or saving fails, nothing changes. */
  mutate<T>(change: (draft: Database) => T): Promise<T>;
  /** Profile pictures; the database holds only their versions. */
  readonly avatars: AvatarStore;
}

export function emptyDatabase(): Database {
  return {
    version: 6,
    settings: { companyTimeZone: null },
    employees: [],
    sessions: [],
    departments: [],
    leaveRequests: [],
    leaveAdjustments: [],
    attendance: [],
    holidays: [],
    workLocations: [],
    announcements: [],
    auditLog: [],
  };
}
