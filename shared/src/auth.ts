import { z } from 'zod';
import { IsoDateSchema } from './dates';
import { FullEmployeeSchema, PASSWORD_MAX_LENGTH, PasswordSchema } from './employees';

const ExistingPasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(PASSWORD_MAX_LENGTH, 'Password is too long');

/**
 * `identifier` is an email address or a username. Its format is not checked:
 * anything that matches no account is answered with INVALID_CREDENTIALS.
 */
export const LoginSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Email or username is required')
      .max(254, 'Email or username is too long'),
    password: ExistingPasswordSchema,
  })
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

/** Returned by login, GET /auth/me, PATCH /profile, and PUT and DELETE /profile/avatar. */
export const CurrentUserSchema = z
  .object({
    user: FullEmployeeSchema,
    mustChangePassword: z.boolean(),
    /** The effective zone of `Settings`; all attendance times are displayed and entered in it. */
    companyTimeZone: z.string(),
    /** Today in the company time zone. */
    today: IsoDateSchema,
  })
  .strict();
export type CurrentUser = z.infer<typeof CurrentUserSchema>;
