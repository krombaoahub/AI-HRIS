import type { Request, RequestHandler } from 'express';
import type { AuthService, SessionState } from '../services/authService';
import type { AuthContext } from '../services/context';
import { AppError } from '../utils/appError';
import { readSessionToken } from '../utils/cookies';

const sessions = new WeakMap<Request, SessionState>();

function sessionOf(req: Request): SessionState {
  const session = sessions.get(req);
  if (!session) throw new AppError('UNAUTHENTICATED');
  return session;
}

export function authOf(req: Request): AuthContext {
  return sessionOf(req).auth;
}

export function createRequireAuth(authService: AuthService): RequestHandler {
  return (req, _res, next) => {
    const token = readSessionToken(req);
    const session = token ? authService.findSession(token) : undefined;
    if (!session) {
      next(new AppError('UNAUTHENTICATED'));
      return;
    }
    sessions.set(req, session);
    next();
  };
}

/** For every route outside /auth: the temporary password must have been replaced. */
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  next(sessionOf(req).mustChangePassword ? new AppError('PASSWORD_CHANGE_REQUIRED') : undefined);
};

export function roleOf(req: Request): SessionState['role'] {
  return sessionOf(req).role;
}
