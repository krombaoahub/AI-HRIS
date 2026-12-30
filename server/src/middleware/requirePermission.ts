import { can, type Permission } from '@app/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/appError';
import { roleOf } from './requireAuth';

/** Early rejection before the body is read. Services check again inside `mutate`. */
export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    next(can(roleOf(req), permission) ? undefined : new AppError('FORBIDDEN'));
  };
}
