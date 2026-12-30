import { useState } from 'react';
import type { z } from 'zod';

export type FieldErrors = Partial<Record<string, string>>;

/** The first message of each field, keyed by the first path segment ("form" for the whole). */
export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  error.issues.forEach((issue) => {
    const field = issue.path.length > 0 ? String(issue.path[0]) : 'form';
    if (errors[field] === undefined) errors[field] = issue.message;
  });
  return errors;
}

export function useForm<V extends object>(initial: V) {
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});

  function set<K extends keyof V>(field: K, value: V[K]) {
    setValues((previous) => ({ ...previous, [field]: value }));
  }

  /** Returns the parsed body, or null after showing the field errors. */
  function validate<S extends z.ZodTypeAny>(schema: S, body: unknown = values): z.output<S> | null {
    const result = schema.safeParse(body);
    setErrors(result.success ? {} : fieldErrorsOf(result.error));
    return result.success ? result.data : null;
  }

  return { values, errors, set, setValues, setErrors, validate };
}
