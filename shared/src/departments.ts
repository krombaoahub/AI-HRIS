import { z } from 'zod';
import { IdSchema, NAME_MAX_LENGTH, requiredText } from './common';

export const DepartmentSchema = z
  .object({
    id: IdSchema,
    name: z.string(),
    /** Everyone assigned to it, including deactivated employees. */
    employeeCount: z.number().int().min(0),
  })
  .strict();
export type Department = z.infer<typeof DepartmentSchema>;

/** Body of POST and PUT. */
export const DepartmentInputSchema = z
  .object({ name: requiredText('Name', NAME_MAX_LENGTH) })
  .strict();
export type DepartmentInput = z.infer<typeof DepartmentInputSchema>;
