import express, { type RequestHandler } from 'express';
import { AppError } from '../utils/appError';

/**
 * Part of the CSRF defence: a cross-origin page cannot send this content type
 * without a preflight. `req.is` is not used because it ignores bodyless requests.
 */
const requireJson: RequestHandler = (req, _res, next) => {
  const mediaType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  next(mediaType === 'application/json' ? undefined : new AppError('UNSUPPORTED_MEDIA_TYPE'));
};

export const jsonBody: RequestHandler[] = [requireJson, express.json({ limit: '100kb' })];
