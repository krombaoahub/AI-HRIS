import { Router } from 'express';
import type { createAuthController } from '../controllers/authController';
import { jsonBody } from '../middleware/requireJson';
import type { Guards } from './guards';

export function authRoutes(
  controller: ReturnType<typeof createAuthController>,
  { session, user }: Guards,
): Router {
  const router = Router();
  router.post('/auth/login', jsonBody, controller.login);
  router.post('/auth/logout', jsonBody, controller.logout);
  router.get('/auth/me', session, controller.me);
  router.post('/auth/change-password', session, jsonBody, controller.changePassword);
  router.patch('/profile', user, jsonBody, controller.updateProfile);
  return router;
}
