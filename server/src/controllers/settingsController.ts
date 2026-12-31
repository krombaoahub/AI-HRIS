import { UpdateSettingsSchema } from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { SettingsService } from '../services/settingsService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createSettingsController(service: SettingsService) {
  return {
    get: asyncHandler((req, res) => {
      res.json({ data: service.get(authOf(req)) });
    }),

    update: asyncHandler(async (req, res) => {
      const dto = parseRequest(UpdateSettingsSchema, req.body, 'body');
      res.json({ data: await service.update(authOf(req), dto) });
    }),
  };
}
