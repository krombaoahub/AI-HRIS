import { z } from 'zod';
import { BODY_MAX_LENGTH, IdSchema, requiredText, TITLE_MAX_LENGTH } from './common';
import { IsoDateSchema, IsoDateTimeSchema } from './dates';
import { can, RoleSchema, type Role } from './permissions';

function hasNoDuplicates(values: string[]): boolean {
  return new Set(values).size === values.length;
}

export const AudienceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('everyone') }).strict(),
  z
    .object({
      type: z.literal('departments'),
      departmentIds: z
        .array(IdSchema)
        .min(1, 'Choose at least one department')
        .refine(hasNoDuplicates, 'Departments must not repeat'),
    })
    .strict(),
  z
    .object({
      type: z.literal('roles'),
      roles: z
        .array(RoleSchema)
        .min(1, 'Choose at least one role')
        .refine(hasNoDuplicates, 'Roles must not repeat'),
    })
    .strict(),
]);
export type Audience = z.infer<typeof AudienceSchema>;

export const AnnouncementSchema = z
  .object({
    id: IdSchema,
    title: z.string(),
    body: z.string(),
    audience: AudienceSchema,
    /** Both null, or both set. Only dated announcements appear on the calendar. */
    startDate: IsoDateSchema.nullable(),
    endDate: IsoDateSchema.nullable(),
    authorId: IdSchema,
    authorName: z.string(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
    /** Computed for the viewer: may edit and delete. */
    canManage: z.boolean(),
  })
  .strict();
export type Announcement = z.infer<typeof AnnouncementSchema>;

/** Body of POST and PUT. */
export const AnnouncementInputSchema = z
  .object({
    title: requiredText('Title', TITLE_MAX_LENGTH),
    body: requiredText('Message', BODY_MAX_LENGTH),
    audience: AudienceSchema,
    startDate: IsoDateSchema.nullable(),
    endDate: IsoDateSchema.nullable(),
  })
  .strict()
  .refine((value) => (value.startDate === null) === (value.endDate === null), {
    path: ['endDate'],
    message: 'Set both dates or neither',
  })
  .refine(
    (value) =>
      value.startDate === null || value.endDate === null || value.startDate <= value.endDate,
    { path: ['endDate'], message: 'End date must not be before start date' },
  );
export type AnnouncementInput = z.infer<typeof AnnouncementInputSchema>;

interface AudienceMember {
  role: Role;
  departmentId: string | null;
}

export function isAddressedTo(audience: Audience, person: AudienceMember): boolean {
  switch (audience.type) {
    case 'everyone':
      return true;
    case 'departments':
      return person.departmentId !== null && audience.departmentIds.includes(person.departmentId);
    case 'roles':
      return audience.roles.includes(person.role);
  }
}

/** hr and admin: any audience. Managers: exactly their own department. Employees: none. */
export function canUseAudience(actor: AudienceMember, audience: Audience): boolean {
  if (can(actor.role, 'announcements.manageAll')) return true;
  return (
    can(actor.role, 'announcements.manageDepartment') &&
    audience.type === 'departments' &&
    audience.departmentIds.length === 1 &&
    audience.departmentIds[0] === actor.departmentId
  );
}
