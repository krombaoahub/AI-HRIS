import {
  AVATAR_MAX_BASE64_LENGTH,
  AVATAR_MEDIA_TYPE,
  AVATAR_SIZE,
  AVATAR_SOURCE_MAX_BYTES,
  AVATAR_SOURCE_TYPES,
} from '@app/shared';

const WRONG_TYPE = 'Choose a JPEG, PNG or WebP picture.';
const TOO_LARGE = 'Choose a picture of at most 10 MB.';
const UNREADABLE = 'This picture could not be read. Choose another one.';

/** Tried in this order until the picture is small enough. */
const QUALITIES = [0.85, 0.7, 0.5];
const DATA_URL_PREFIX = `data:${AVATAR_MEDIA_TYPE};base64,`;

/** A chosen file that cannot be used. The message is shown to the user. */
export class AvatarImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarImageError';
  }
}

/** An `Image`, unlike raw data, follows the orientation stored by phone cameras. */
async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The largest centred square of the picture, on white because JPEG has no transparency. */
function cropSquare(image: HTMLImageElement): HTMLCanvasElement {
  const { naturalWidth: width, naturalHeight: height } = image;
  const side = Math.min(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const context = canvas.getContext('2d');
  if (side === 0 || context === null) throw new AvatarImageError(UNREADABLE);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image,
    (width - side) / 2,
    (height - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIZE,
    AVATAR_SIZE,
  );
  return canvas;
}

function encode(canvas: HTMLCanvasElement): string {
  for (const quality of QUALITIES) {
    const url = canvas.toDataURL(AVATAR_MEDIA_TYPE, quality);
    if (!url.startsWith(DATA_URL_PREFIX)) break;
    const base64 = url.slice(DATA_URL_PREFIX.length);
    if (base64.length <= AVATAR_MAX_BASE64_LENGTH) return base64;
  }
  throw new AvatarImageError(UNREADABLE);
}

/** Turns a chosen file into the base64 JPEG that `UpdateAvatarSchema` expects. */
export async function prepareAvatar(file: File): Promise<string> {
  if (!AVATAR_SOURCE_TYPES.includes(file.type)) throw new AvatarImageError(WRONG_TYPE);
  if (file.size > AVATAR_SOURCE_MAX_BYTES) throw new AvatarImageError(TOO_LARGE);
  try {
    return encode(cropSquare(await loadImage(file)));
  } catch {
    throw new AvatarImageError(UNREADABLE);
  }
}
