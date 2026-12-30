import {
  ChangePasswordSchema,
  EmptyObjectSchema,
  LoginSchema,
  UpdateProfileSchema,
} from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { AuthService } from '../services/authService';
import { asyncHandler } from '../utils/asyncHandler';
import { clearSessionCookie, readSessionToken, setSessionCookie } from '../utils/cookies';
import { parseRequest } from '../utils/parseRequest';

interface CookieSettings {
  sessionTtlMs: number;
  cookieSecure: boolean;
}

export function createAuthController(service: AuthService, settings: CookieSettings) {
  return {
    login: asyncHandler(async (req, res) => {
      const dto = parseRequest(LoginSchema, req.body, 'body');
      const { token, user } = await service.login(dto, req.ip ?? '', readSessionToken(req));
      setSessionCookie(res, token, settings.sessionTtlMs, settings.cookieSecure);
      res.json({ data: user });
    }),

    logout: asyncHandler(async (req, res) => {
      parseRequest(EmptyObjectSchema, req.body, 'body');
      await service.logout(readSessionToken(req));
      clearSessionCookie(res, settings.cookieSecure);
      res.status(204).end();
    }),

    me: asyncHandler((req, res) => {
      res.json({ data: service.currentUser(authOf(req)) });
    }),

    changePassword: asyncHandler(async (req, res) => {
      const dto = parseRequest(ChangePasswordSchema, req.body, 'body');
      await service.changePassword(authOf(req), dto);
      res.status(204).end();
    }),

    updateProfile: asyncHandler(async (req, res) => {
      const dto = parseRequest(UpdateProfileSchema, req.body, 'body');
      res.json({ data: await service.updateProfile(authOf(req), dto) });
    }),
  };
}
