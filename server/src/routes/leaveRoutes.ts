import { Router } from 'express';
import type { createLeaveController } from '../controllers/leaveController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function leaveRoutes(
  controller: ReturnType<typeof createLeaveController>,
  { user }: Guards,
): Router {
  const router = Router();
  const decide = [...user, requirePermission('leave.decideTeam')];
  const adjust = [...user, requirePermission('leave.adjustBalances')];
  router.get('/leave-requests', user, controller.list);
  router.get('/leave-requests/:id', user, controller.get);
  router.post('/leave-requests', user, jsonBody, controller.create);
  router.post('/leave-requests/:id/decision', decide, jsonBody, controller.decide);
  router.post('/leave-requests/:id/cancel', user, jsonBody, controller.cancel);
  router.get('/leave-balances', user, controller.balances);
  router.post('/leave-balances/adjustments', adjust, jsonBody, controller.adjustBalance);
  return router;
}
