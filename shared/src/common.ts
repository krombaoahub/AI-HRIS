import { z } from 'zod';

export const IdSchema = z.string().uuid('Must be a valid id');

/** `:id` route parameter, used by every /:id endpoint. */
export const IdParamsSchema = z.object({ id: IdSchema }).strict();
export type IdParams = z.infer<typeof IdParamsSchema>;

/** Query of endpoints that take none, and body of action endpoints (`{}`). */
export const EmptyObjectSchema = z.object({}).strict();

/** Every successful body except 204, paged lists and profile pictures is `{ data }`. */
export function envelope<T extends z.ZodTypeAny>(data: T) {
  return z.object({ data }).strict();
}

/** Year in a query string, for example `?year=2027`. */
export const YearQuerySchema = z
  .string()
  .regex(/^\d{4}$/, 'Must be a four-digit year')
  .transform(Number)
  .refine((year) => year >= 2000 && year <= 2100, 'Year is out of range');

export const YearSchema = z.number().int().min(2000).max(2100);

export function requiredText(label: string, max: number) {
  return z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);
}

export const REASON_MAX_LENGTH = 500;
export const NAME_MAX_LENGTH = 80;
export const TITLE_MAX_LENGTH = 120;
export const BODY_MAX_LENGTH = 2000;
