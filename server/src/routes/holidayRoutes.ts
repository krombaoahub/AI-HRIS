import { Router } from 'express';
import type { createHolidayController } from '../controllers/holidayController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function holidayRoutes(
  controller: ReturnType<typeof createHolidayController>,
  { user }: Guards,
): Router {
  const router = Router();
  const manage = [...user, requirePermission('holidays.manage')];
  router.get('/holidays', user, controller.list);
  router.post('/holidays', manage, jsonBody, controller.create);
  router.put('/holidays/:id', manage, jsonBody, controller.update);
  router.delete('/holidays/:id', manage, controller.remove);
  return router;
}
