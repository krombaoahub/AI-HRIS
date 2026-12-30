import { formatValidationMessage, toErrorDetails, type RequestLocation } from '@app/shared';
import type { z } from 'zod';
import { AppError } from './appError';

export function parseRequest<S extends z.ZodTypeAny>(
  schema: S,
  value: unknown,
  location: RequestLocation,
): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new AppError(
    'VALIDATION_ERROR',
    formatValidationMessage(result.error, location),
    toErrorDetails(result.error, location),
  );
}
