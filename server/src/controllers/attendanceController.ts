import {
  AttendanceListQuerySchema,
  CorrectAttendanceEntrySchema,
  CreateAttendanceEntrySchema,
  IdParamsSchema,
  TimeClockSchema,
} from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { AttendanceService } from '../services/attendanceService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createAttendanceController(service: AttendanceService) {
  return {
    today: asyncHandler((req, res) => {
      res.json({ data: service.today(authOf(req)) });
    }),

    timeIn: asyncHandler(async (req, res) => {
      const dto = parseRequest(TimeClockSchema, req.body, 'body');
      res.json({ data: await service.timeIn(authOf(req), dto) });
    }),

    timeOut: asyncHandler(async (req, res) => {
      const dto = parseRequest(TimeClockSchema, req.body, 'body');
      res.json({ data: await service.timeOut(authOf(req), dto) });
    }),

    list: asyncHandler((req, res) => {
      const query = parseRequest(AttendanceListQuerySchema, req.query, 'query');
      res.json({ data: service.list(authOf(req), query) });
    }),

    create: asyncHandler(async (req, res) => {
      const dto = parseRequest(CreateAttendanceEntrySchema, req.body, 'body');
      res.status(201).json({ data: await service.create(authOf(req), dto) });
    }),

    correct: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const dto = parseRequest(CorrectAttendanceEntrySchema, req.body, 'body');
      res.json({ data: await service.correct(authOf(req), id, dto) });
    }),
  };
}
