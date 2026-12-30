import { Router } from 'express';
import type { createOverviewController } from '../controllers/overviewController';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function overviewRoutes(
  controller: ReturnType<typeof createOverviewController>,
  { user }: Guards,
): Router {
  const router = Router();
  router.get('/calendar', user, controller.calendar);
  router.get('/dashboard', user, controller.dashboard);
  router.get('/audit-log', user, requirePermission('audit.view'), controller.auditLog);
  return router;
}
