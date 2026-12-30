import { Router } from 'express';
import type { createAttendanceController } from '../controllers/attendanceController';
import { jsonBody } from '../middleware/requireJson';
import { requirePermission } from '../middleware/requirePermission';
import type { Guards } from './guards';

export function attendanceRoutes(
  controller: ReturnType<typeof createAttendanceController>,
  { user }: Guards,
): Router {
  const router = Router();
  const correct = [...user, requirePermission('attendance.correct')];
  router.get('/attendance/today', user, controller.today);
  router.post('/attendance/time-in', user, jsonBody, controller.timeIn);
  router.post('/attendance/time-out', user, jsonBody, controller.timeOut);
  router.get('/attendance', user, controller.list);
  router.post('/attendance', correct, jsonBody, controller.create);
  router.patch('/attendance/:id', correct, jsonBody, controller.correct);
  return router;
}
