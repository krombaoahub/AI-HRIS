import { Router } from 'express';
import type { createAnnouncementController } from '../controllers/announcementController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function announcementRoutes(
  controller: ReturnType<typeof createAnnouncementController>,
  { user }: Guards,
): Router {
  const router = Router();
  const manage = [...user, requirePermission('announcements.manageDepartment')];
  router.get('/announcements', user, controller.list);
  router.post('/announcements', manage, jsonBody, controller.create);
  router.put('/announcements/:id', manage, jsonBody, controller.update);
  router.delete('/announcements/:id', manage, controller.remove);
  return router;
}
