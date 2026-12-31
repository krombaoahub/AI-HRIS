import { z } from 'zod';
import { isValidTimeZone } from './dates';

export const TIME_ZONE_MAX_LENGTH = 64;

/**
 * Only the letter case is corrected. Aliases stay as chosen: runtimes disagree on
 * the main name (Asia/Calcutta or Asia/Kolkata), so replacing them could store a
 * name that the admin's list does not have.
 */
function withUsualLetterCase(name: string): string {
  const resolved = new Intl.DateTimeFormat('en-US', { timeZone: name }).resolvedOptions().timeZone;
  return resolved.toLowerCase() === name.toLowerCase() ? resolved : name;
}

/** A name the running Node or browser knows. Offsets such as +08:00 are refused everywhere. */
export const TimeZoneSchema = z
  .string()
  .trim()
  .min(1, 'Time zone is required')
  .max(TIME_ZONE_MAX_LENGTH, `Time zone must be at most ${TIME_ZONE_MAX_LENGTH} characters`)
  .refine(
    (name) => /^[a-z]/i.test(name) && isValidTimeZone(name),
    'Must be a known time zone name such as Asia/Manila',
  )
  .transform(withUsualLetterCase);

/** Body of PUT /settings. `null` goes back to the server default. */
export const UpdateSettingsSchema = z
  .object({ companyTimeZone: TimeZoneSchema.nullable() })
  .strict();
export type UpdateSettingsDTO = z.infer<typeof UpdateSettingsSchema>;

export const SettingsSchema = z
  .object({
    /** The admin's choice as stored; `null` when there is none. */
    companyTimeZone: z.string().nullable(),
    /** COMPANY_TIMEZONE, or else the server's own zone. */
    defaultTimeZone: z.string(),
    /** The zone in use: the choice, or the default if there is none or the server does not know it. */
    effectiveTimeZone: z.string(),
  })
  .strict();
export type Settings = z.infer<typeof SettingsSchema>;
