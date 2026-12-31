import {
  EmailSchema,
  isValidTimeZone,
  NAME_MAX_LENGTH,
  PasswordSchema,
  requiredText,
  UsernameSchema,
} from '@app/shared';
import path from 'path';
import { z } from 'zod';

function integer(min: number, max: number) {
  return z
    .string()
    .regex(/^\d+$/, 'Must be a whole number')
    .transform(Number)
    .refine((value) => value >= min && value <= max, `Must be from ${min} to ${max}`);
}

const EnvSchema = z.object({
  PORT: integer(1, 65535).default('4100'),
  HOST: z.string().min(1).default('127.0.0.1'),
  DATA_FILE: z.string().min(1).default('data/hris.json'),
  COMPANY_TIMEZONE: z
    .string()
    .refine(isValidTimeZone, 'Must be an IANA time zone name')
    .optional(),
  SESSION_TTL_HOURS: integer(1, 168).default('12'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  BOOTSTRAP_ADMIN_NAME: requiredText('Name', NAME_MAX_LENGTH).optional(),
  BOOTSTRAP_ADMIN_EMAIL: EmailSchema.optional(),
  BOOTSTRAP_ADMIN_PASSWORD: PasswordSchema.optional(),
  BOOTSTRAP_ADMIN_USERNAME: UsernameSchema.default('admin'),
});

export interface BootstrapAdmin {
  name: string;
  email: string;
  username: string;
  password: string;
}

export interface Config {
  port: number;
  host: string;
  dataFile: string;
  /** `COMPANY_TIMEZONE`, or else the server's own zone. A choice in Settings wins over it. */
  defaultTimeZone: string;
  sessionTtlMs: number;
  cookieSecure: boolean;
  bootstrapAdmin: BootstrapAdmin | undefined;
}

/** Throws with the names of the bad variables, never their values. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) =>
        issue.code === 'invalid_enum_value'
          ? `${issue.path.join('.')}: must be one of ${issue.options.join(', ')}`
          : `${issue.path.join('.')}: ${issue.message}`,
      )
      .join('; ');
    throw new Error(`Invalid configuration. ${problems}`);
  }
  const values = result.data;
  const {
    BOOTSTRAP_ADMIN_NAME: name,
    BOOTSTRAP_ADMIN_EMAIL: email,
    BOOTSTRAP_ADMIN_PASSWORD: password,
  } = values;
  const given = [name, email, password].filter((value) => value !== undefined).length;
  if (given !== 0 && given !== 3) {
    throw new Error(
      'Invalid configuration. Set all of BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD, or none',
    );
  }
  return {
    port: values.PORT,
    host: values.HOST,
    dataFile: path.resolve(process.cwd(), values.DATA_FILE),
    defaultTimeZone:
      values.COMPANY_TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    sessionTtlMs: values.SESSION_TTL_HOURS * 3_600_000,
    cookieSecure: values.COOKIE_SECURE,
    bootstrapAdmin:
      name && email && password
        ? { name, email, username: values.BOOTSTRAP_ADMIN_USERNAME, password }
        : undefined,
  };
}
