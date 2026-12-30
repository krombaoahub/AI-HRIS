import { z } from 'zod';
import { IdSchema, NAME_MAX_LENGTH, requiredText, YearQuerySchema } from './common';
import { IsoDateSchema } from './dates';

export const HolidaySchema = z
  .object({ id: IdSchema, date: IsoDateSchema, name: z.string() })
  .strict();
export type Holiday = z.infer<typeof HolidaySchema>;

/** Body of POST and PUT. */
export const HolidayInputSchema = z
  .object({ date: IsoDateSchema, name: requiredText('Name', NAME_MAX_LENGTH) })
  .strict();
export type HolidayInput = z.infer<typeof HolidayInputSchema>;

/** Without `year`, all holidays are returned. */
export const HolidayListQuerySchema = z.object({ year: YearQuerySchema.optional() }).strict();
export type HolidayListQuery = z.infer<typeof HolidayListQuerySchema>;
