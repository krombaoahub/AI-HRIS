import { AnnouncementInputSchema, IdParamsSchema } from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { AnnouncementService } from '../services/announcementService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createAnnouncementController(service: AnnouncementService) {
  return {
    list: asyncHandler((req, res) => {
      res.json({ data: service.list(authOf(req)) });
    }),

    create: asyncHandler(async (req, res) => {
      const input = parseRequest(AnnouncementInputSchema, req.body, 'body');
      res.status(201).json({ data: await service.create(authOf(req), input) });
    }),

    update: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const input = parseRequest(AnnouncementInputSchema, req.body, 'body');
      res.json({ data: await service.update(authOf(req), id, input) });
    }),

    remove: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      await service.remove(authOf(req), id);
      res.status(204).end();
    }),
  };
}
