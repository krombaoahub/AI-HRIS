import { HolidayInputSchema, HolidayListQuerySchema, IdParamsSchema } from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { HolidayService } from '../services/holidayService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createHolidayController(service: HolidayService) {
  return {
    list: asyncHandler((req, res) => {
      const query = parseRequest(HolidayListQuerySchema, req.query, 'query');
      res.json({ data: service.list(authOf(req), query) });
    }),

    create: asyncHandler(async (req, res) => {
      const input = parseRequest(HolidayInputSchema, req.body, 'body');
      res.status(201).json({ data: await service.create(authOf(req), input) });
    }),

    update: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const input = parseRequest(HolidayInputSchema, req.body, 'body');
      res.json({ data: await service.update(authOf(req), id, input) });
    }),

    remove: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      await service.remove(authOf(req), id);
      res.status(204).end();
    }),
  };
}
