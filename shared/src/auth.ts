import { z } from 'zod';
import { IsoDateSchema } from './dates';
import {
  EmailSchema,
  FullEmployeeSchema,
  PASSWORD_MAX_LENGTH,
  PasswordSchema,
} from './employees';

const ExistingPasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(PASSWORD_MAX_LENGTH, 'Password is too long');

export const LoginSchema = z
  .object({ email: EmailSchema, password: ExistingPasswordSchema })
  .strict();
export type LoginDTO = z.infer<typeof LoginSchema>;

export const ChangePasswordSchema = z
  .object({ currentPassword: ExistingPasswordSchema, newPassword: PasswordSchema })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different',
  });
export type ChangePasswordDTO = z.infer<typeof ChangePasswordSchema>;

/** Returned by login, GET /auth/me and PATCH /profile. */
export const CurrentUserSchema = z
  .object({
    user: FullEmployeeSchema,
    mustChangePassword: z.boolean(),
    /** IANA name; all attendance times are displayed and entered in this zone. */
    companyTimeZone: z.string(),
    /** Today in the company time zone. */
    today: IsoDateSchema,
  })
  .strict();
export type CurrentUser = z.infer<typeof CurrentUserSchema>;
