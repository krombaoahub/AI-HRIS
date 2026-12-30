import { Router } from 'express';
import type { createEmployeeController } from '../controllers/employeeController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function employeeRoutes(
  controller: ReturnType<typeof createEmployeeController>,
  { user }: Guards,
): Router {
  const router = Router();
  const manage = [...user, requirePermission('employees.manage')];
  router.get('/employees', user, controller.list);
  router.get('/employees/:id', user, controller.get);
  router.post('/employees', manage, jsonBody, controller.create);
  router.patch('/employees/:id', manage, jsonBody, controller.update);
  router.post('/employees/:id/deactivate', manage, jsonBody, controller.deactivate);
  router.post('/employees/:id/reactivate', manage, jsonBody, controller.reactivate);
  router.post('/employees/:id/reset-password', manage, jsonBody, controller.resetPassword);
  return router;
}
