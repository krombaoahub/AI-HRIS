import type { ApiError } from '@app/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, TooManyAttemptsError } from '../utils/appError';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError('ROUTE_NOT_FOUND'));
};

function property(error: unknown, name: 'type' | 'status'): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as Record<string, unknown>)[name];
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const type = property(error, 'type');
  if (type === 'entity.parse.failed') return new AppError('INVALID_JSON');
  if (type === 'entity.too.large') return new AppError('PAYLOAD_TOO_LARGE');
  const status = property(error, 'status');
  if (status === 415) return new AppError('UNSUPPORTED_MEDIA_TYPE');
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError('BAD_REQUEST');
  }
  // Only the stack: errors can carry request data in other properties.
  console.error(error instanceof Error ? error.stack : String(error));
  return new AppError('INTERNAL_ERROR');
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message, details } = toAppError(error);
  if (error instanceof TooManyAttemptsError) {
    res.set('Retry-After', String(error.retryAfterSeconds));
  }
  const body: ApiError = { status, code, message, details };
  res.status(status).json(body);
};
