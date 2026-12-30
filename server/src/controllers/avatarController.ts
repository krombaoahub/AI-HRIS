import {
  AVATAR_MEDIA_TYPE,
  AvatarQuerySchema,
  IdParamsSchema,
  UpdateAvatarSchema,
} from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { AvatarService } from '../services/avatarService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createAvatarController(service: AvatarService) {
  return {
    get: asyncHandler(async (req, res) => {
      const { id } = parseRequest(IdParamsSchema, req.params, 'params');
      const { v } = parseRequest(AvatarQuerySchema, req.query, 'query');
      const jpeg = await service.picture(authOf(req), id, v);
      // `no-cache`: the browser may keep the bytes, but has to ask before every use.
      res.set({
        'Content-Type': AVATAR_MEDIA_TYPE,
        'Cache-Control': 'private, no-cache',
        ETag: `"${v}"`,
      });
      // Answers 304 without a body when `If-None-Match` has the tag.
      res.send(jpeg);
    }),

    upload: asyncHandler(async (req, res) => {
      const dto = parseRequest(UpdateAvatarSchema, req.body, 'body');
      res.json({ data: await service.upload(authOf(req), dto) });
    }),

    remove: asyncHandler(async (req, res) => {
      res.json({ data: await service.remove(authOf(req)) });
    }),
  };
}
