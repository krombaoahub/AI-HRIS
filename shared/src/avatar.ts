import { z } from 'zod';
import { IdSchema } from './common';

/** Width and height, in pixels, of the picture the client sends. */
export const AVATAR_SIZE = 256;

/** The only format that is sent, stored and served. */
export const AVATAR_MEDIA_TYPE = 'image/jpeg';

/** Largest decoded picture. As base64 in JSON it stays below the 100 kB body limit. */
export const AVATAR_MAX_BYTES = 72 * 1024;

/** Length of AVATAR_MAX_BYTES as base64. */
export const AVATAR_MAX_BASE64_LENGTH = Math.ceil(AVATAR_MAX_BYTES / 3) * 4;

/** What a user may choose. Checked by the client, which converts it to AVATAR_MEDIA_TYPE. */
export const AVATAR_SOURCE_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const AVATAR_SOURCE_MAX_BYTES = 10 * 1024 * 1024;

/** Standard alphabet, padded, unused bits zero: every picture has exactly one spelling. */
const BASE64_PATTERN = /^[A-Za-z0-9+/]*(?:[AQgw]==|[AEIMQUYcgkosw048]=)?$/;

/**
 * `image` is a JPEG as plain base64, without a `data:` prefix. That the bytes
 * are a JPEG is checked by the server after decoding (INVALID_IMAGE).
 */
export const UpdateAvatarSchema = z
  .object({
    image: z
      .string()
      .min(1, 'Picture is required')
      .max(AVATAR_MAX_BASE64_LENGTH, 'Picture is too large')
      .refine(
        (value) => value.length % 4 === 0 && BASE64_PATTERN.test(value),
        'Picture must be base64 data',
      ),
  })
  .strict();
export type UpdateAvatarDTO = z.infer<typeof UpdateAvatarSchema>;

/** Query of GET /employees/:id/avatar: the `avatarVersion` of the employee. */
export const AvatarQuerySchema = z.object({ v: IdSchema }).strict();
export type AvatarQuery = z.infer<typeof AvatarQuerySchema>;
