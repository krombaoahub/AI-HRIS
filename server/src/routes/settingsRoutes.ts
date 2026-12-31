import { Router } from 'express';
import type { createSettingsController } from '../controllers/settingsController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function settingsRoutes(
  controller: ReturnType<typeof createSettingsController>,
  { user }: Guards,
): Router {
  const router = Router();
  const manage = [...user, requirePermission('settings.manage')];
  router.get('/settings', manage, controller.get);
  router.put('/settings', manage, jsonBody, controller.update);
  return router;
}
