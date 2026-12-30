import { z } from 'zod';
import { IdSchema, NAME_MAX_LENGTH, requiredText } from './common';
import { IsoDateSchema, IsoDateTimeSchema } from './dates';
import { PositionSchema } from './departments';
import { RoleSchema, type Role } from './permissions';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .email('Must be a valid email address');

export const USERNAME_MIN_LENGTH = 2;
export const USERNAME_MAX_LENGTH = 30;

/** Never contains "@", so a username cannot be mistaken for an email address. */
export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Username is required')
  .min(USERNAME_MIN_LENGTH, `Username must be at least ${USERNAME_MIN_LENGTH} characters`)
  .max(USERNAME_MAX_LENGTH, `Username must be at most ${USERNAME_MAX_LENGTH} characters`)
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    'Username may contain only letters, digits and . _ - and must start with a letter or digit',
  );

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`);

/** Empty string means no phone number. */
export const PhoneSchema = z
  .string()
  .trim()
  .max(30, 'Phone must be at most 30 characters')
  .regex(/^[0-9+().\- ]*$/, 'Phone may contain only digits, spaces and + ( ) - .');

export const EmployeeStatusSchema = z.enum(['active', 'inactive']);
export type EmployeeStatus = z.infer<typeof EmployeeStatusSchema>;

const directoryFields = {
  id: IdSchema,
  name: z.string(),
  email: z.string(),
  position: z.string(),
  departmentId: IdSchema.nullable(),
  departmentName: z.string().nullable(),
  managerId: IdSchema.nullable(),
  managerName: z.string().nullable(),
  /** Changes with every new profile picture; null without one. Used as `v` in the picture's URL. */
  avatarVersion: IdSchema.nullable(),
};

/** What every signed-in user may see of an active colleague. */
export const BasicEmployeeSchema = z
  .object({ access: z.literal('basic'), ...directoryFields })
  .strict();
export type BasicEmployee = z.infer<typeof BasicEmployeeSchema>;

/** Returned for yourself, your direct reports (manager role), and everyone (hr, admin). */
export const FullEmployeeSchema = z
  .object({
    access: z.literal('full'),
    ...directoryFields,
    /** A login identifier, so it is not part of the basic record. */
    username: z.string(),
    role: RoleSchema,
    status: EmployeeStatusSchema,
    hireDate: IsoDateSchema,
    phone: z.string(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .strict();
export type FullEmployee = z.infer<typeof FullEmployeeSchema>;

export const EmployeeSchema = z.discriminatedUnion('access', [
  BasicEmployeeSchema,
  FullEmployeeSchema,
]);
export type Employee = z.infer<typeof EmployeeSchema>;

const DEPARTMENT_REQUIRED = 'Department is required';

/** `managerId` must also satisfy `managerRule`, which needs the other employees. */
const writableFields = z
  .object({
    name: requiredText('Name', NAME_MAX_LENGTH),
    email: EmailSchema,
    username: UsernameSchema,
    role: RoleSchema,
    /** One of the department's positions, with the same spelling. */
    position: PositionSchema,
    /** Older records may have none, but nobody can be moved out of every department. */
    departmentId: z
      .string({ required_error: DEPARTMENT_REQUIRED, invalid_type_error: DEPARTMENT_REQUIRED })
      .min(1, DEPARTMENT_REQUIRED)
      .uuid('Must be a valid id'),
    managerId: IdSchema.nullable(),
    hireDate: IsoDateSchema,
    phone: PhoneSchema,
  })
  .strict();

export const CreateEmployeeSchema = writableFields
  .extend({ temporaryPassword: PasswordSchema })
  .strict();
export type CreateEmployeeDTO = z.infer<typeof CreateEmployeeSchema>;

export const UpdateEmployeeSchema = writableFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export type UpdateEmployeeDTO = z.infer<typeof UpdateEmployeeSchema>;

/** The part of an employee that decides who manages a department. */
export interface ManagerCandidate {
  id: string;
  role: Role;
  status: EmployeeStatus;
  departmentId: string | null;
}

/** Where a person's manager comes from. */
export type ManagerRule =
  /** Anyone who can have reports, or nobody. */
  | { kind: 'free' }
  /** Always the department's only manager. */
  | { kind: 'fixed'; managerId: string }
  /** One of the department's managers, in the order of `people`. */
  | { kind: 'choice'; managerIds: string[] };

/**
 * Only the role `employee` follows the department: otherwise two managers of one
 * department would have to report to each other. `id` is null for a new person.
 * `people` is the whole company; anyone who is not an active manager of the
 * department is ignored.
 */
export function managerRule(
  person: { id: string | null; role: Role; departmentId: string | null },
  people: readonly ManagerCandidate[],
): ManagerRule {
  if (person.role !== 'employee' || person.departmentId === null) return { kind: 'free' };
  const managerIds = people
    .filter(
      (item) =>
        item.departmentId === person.departmentId &&
        item.role === 'manager' &&
        item.status === 'active' &&
        item.id !== person.id,
    )
    .map((item) => item.id);
  if (managerIds.length === 0) return { kind: 'free' };
  return managerIds.length === 1
    ? { kind: 'fixed', managerId: managerIds[0] }
    : { kind: 'choice', managerIds };
}

export const ResetPasswordSchema = z.object({ temporaryPassword: PasswordSchema }).strict();
export type ResetPasswordDTO = z.infer<typeof ResetPasswordSchema>;

/** Employees may change this themselves, besides their password and profile picture. */
export const UpdateProfileSchema = z.object({ phone: PhoneSchema }).strict();
export type UpdateProfileDTO = z.infer<typeof UpdateProfileSchema>;

export const EmployeeListQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(100).optional(),
    departmentId: IdSchema.optional(),
    status: z.enum(['active', 'inactive', 'all']).default('active'),
  })
  .strict();
export type EmployeeListQuery = z.infer<typeof EmployeeListQuerySchema>;
