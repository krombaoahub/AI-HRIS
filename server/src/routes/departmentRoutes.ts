import { Router } from 'express';
import type { createDepartmentController } from '../controllers/departmentController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function departmentRoutes(
  controller: ReturnType<typeof createDepartmentController>,
  { user }: Guards,
): Router {
  const router = Router();
  const manage = [...user, requirePermission('departments.manage')];
  router.get('/departments', user, controller.list);
  router.post('/departments', manage, jsonBody, controller.create);
  router.put('/departments/:id', manage, jsonBody, controller.update);
  router.delete('/departments/:id', manage, controller.remove);
  return router;
}
