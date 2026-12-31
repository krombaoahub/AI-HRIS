import { Router } from 'express';
import type { createWorkLocationController } from '../controllers/workLocationController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function workLocationRoutes(
  controller: ReturnType<typeof createWorkLocationController>,
  { user }: Guards,
): Router {
  const router = Router();
  const manage = [...user, requirePermission('locations.manage')];
  router.get('/work-locations', manage, controller.list);
  router.post('/work-locations', manage, jsonBody, controller.create);
  router.put('/work-locations/:id', manage, jsonBody, controller.update);
  router.delete('/work-locations/:id', manage, controller.remove);
  return router;
}
