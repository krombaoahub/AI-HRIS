import { ApiErrorSchema, envelope, type ErrorCode, type ErrorDetail } from '@app/shared';
import type { z } from 'zod';

export const UNEXPECTED_MESSAGE =
  'The server could not be reached or returned an unexpected response.';

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: ErrorCode | null,
    readonly details: ErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export type Query = Record<string, string | number | undefined>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: object;
  query?: Query;
}

type ErrorListener = (error: ApiRequestError) => void;

const listeners = new Set<ErrorListener>();

/** Lets the auth layer react to errors such as an ended session. */
export function onApiError(listener: ErrorListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function fail(error: ApiRequestError): never {
  listeners.forEach((listener) => listener(error));
  throw error;
}

function unexpected(status: number | null): never {
  return fail(new ApiRequestError(UNEXPECTED_MESSAGE, status, null, []));
}

/** Address of an API path, also for what is not fetched here, such as the source of an image. */
export function buildUrl(path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([name, value]) => {
    if (value !== undefined && value !== '') params.append(name, String(value));
  });
  const search = params.toString();
  return `/api/v1${path}${search ? `?${search}` : ''}`;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    const payload: unknown = await response.json();
    return payload;
  } catch {
    return unexpected(response.status);
  }
}

async function send(path: string, { method = 'GET', body, query }: RequestOptions) {
  const init: RequestInit = { method, credentials: 'same-origin' };
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body ?? {});
  }
  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), init);
  } catch {
    return unexpected(null);
  }
  if (response.ok) return response;

  const parsed = ApiErrorSchema.safeParse(await readJson(response));
  if (!parsed.success) return unexpected(response.status);
  const { message, status, code, details } = parsed.data;
  return fail(new ApiRequestError(message, status, code, details));
}

/** A request whose whole 2xx body matches `schema`. */
export async function requestBody<S extends z.ZodTypeAny>(
  schema: S,
  path: string,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const response = await send(path, options);
  const parsed = schema.safeParse(await readJson(response));
  if (!parsed.success) return unexpected(response.status);
  return parsed.data;
}

/** A request answered with `{ data }`. */
export async function request<S extends z.ZodTypeAny>(
  schema: S,
  path: string,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const body = await requestBody(envelope(schema), path, options);
  return body.data;
}

/** An endpoint documented as 204. Any other success status is a failure. */
export async function requestNoContent(path: string, options: RequestOptions): Promise<void> {
  const response = await send(path, options);
  if (response.status !== 204) unexpected(response.status);
}
