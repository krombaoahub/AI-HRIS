import { Router } from 'express';
import type { createAvatarController } from '../controllers/avatarController';
import { jsonBody } from '../middleware/requireJson';
import type { Guards } from './guards';

export function avatarRoutes(
  controller: ReturnType<typeof createAvatarController>,
  { user }: Guards,
): Router {
  const router = Router();
  router.get('/employees/:id/avatar', user, controller.get);
  router.put('/profile/avatar', user, jsonBody, controller.upload);
  router.delete('/profile/avatar', user, controller.remove);
  return router;
}
