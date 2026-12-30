import { z } from 'zod';
import { IdSchema, NAME_MAX_LENGTH, requiredText } from './common';

export const DepartmentSchema = z
  .object({
    id: IdSchema,
    name: z.string(),
    /** Sorted ignoring case. */
    positions: z.array(z.string()),
    /** Everyone assigned to it, including deactivated employees. */
    employeeCount: z.number().int().min(0),
  })
  .strict();
export type Department = z.infer<typeof DepartmentSchema>;

export const MAX_DEPARTMENT_POSITIONS = 50;

/** One job title, in a department's list and on an employee. */
export const PositionSchema = requiredText('Position', NAME_MAX_LENGTH);

/** Reports a duplicate at the later of the two entries. */
export const PositionsSchema = z
  .array(PositionSchema)
  .max(
    MAX_DEPARTMENT_POSITIONS,
    `A department can have at most ${MAX_DEPARTMENT_POSITIONS} positions`,
  )
  .superRefine((positions, ctx) => {
    const seen = new Set<string>();
    positions.forEach((position, index) => {
      const key = position.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index],
          message: 'This position is already in the list',
        });
      }
      seen.add(key);
    });
  });

/** Body of POST and PUT. */
export const DepartmentInputSchema = z
  .object({ name: requiredText('Name', NAME_MAX_LENGTH), positions: PositionsSchema })
  .strict();
export type DepartmentInput = z.infer<typeof DepartmentInputSchema>;
