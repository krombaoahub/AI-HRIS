import { AVATAR_MAX_BASE64_LENGTH, AVATAR_SOURCE_MAX_BYTES } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AvatarImageError, prepareAvatar } from '@/lib/avatarImage';

const UNREADABLE = 'This picture could not be read. Choose another one.';
const PREFIX = 'data:image/jpeg;base64,';
const TOO_LONG = `${PREFIX}${'A'.repeat(AVATAR_MAX_BASE64_LENGTH + 4)}`;

const createObjectURL = vi.fn<[Blob], string>();
const revokeObjectURL = vi.fn<[string], void>();
const drawImage = vi.fn();
const fillRect = vi.fn();
const toDataURL = vi.fn<[string?, number?], string>();

/** What the stubbed Image reports once "decoded". */
let decoded = { width: 800, height: 600, fails: false };

class FakeImage {
  src = '';
  naturalWidth = 0;
  naturalHeight = 0;
  async decode() {
    if (decoded.fails) throw new Error('EncodingError');
    this.naturalWidth = decoded.width;
    this.naturalHeight = decoded.height;
  }
}

const context = { fillStyle: '', imageSmoothingQuality: 'low', drawImage, fillRect };

function file(type = 'image/png', size?: number) {
  const chosen = new File(['x'], 'picture', { type });
  if (size !== undefined) Object.defineProperty(chosen, 'size', { value: size });
  return chosen;
}

beforeEach(() => {
  decoded = { width: 800, height: 600, fails: false };
  createObjectURL.mockReset().mockReturnValue('blob:picture');
  revokeObjectURL.mockReset();
  drawImage.mockReset();
  fillRect.mockReset();
  toDataURL.mockReset().mockReturnValue(`${PREFIX}QUJD`);
  // jsdom has neither object URLs nor a canvas, and does not load images.
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
  vi.stubGlobal('Image', FakeImage);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURL);
});

afterEach(() => {
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('prepareAvatar', () => {
  it.each(['image/gif', 'image/svg+xml', 'image/heic', ''])(
    'refuses the type "%s" before decoding',
    async (type) => {
      await expect(prepareAvatar(file(type))).rejects.toThrow(
        'Choose a JPEG, PNG or WebP picture.',
      );
      expect(createObjectURL).not.toHaveBeenCalled();
    },
  );

  it('refuses a file over 10 MB before decoding', async () => {
    const promise = prepareAvatar(file('image/jpeg', AVATAR_SOURCE_MAX_BYTES + 1));
    await expect(promise).rejects.toThrow('Choose a picture of at most 10 MB.');
    await expect(promise).rejects.toBeInstanceOf(AvatarImageError);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ['landscape', 800, 600, [100, 0, 600, 600]],
    ['portrait', 600, 1000, [0, 200, 600, 600]],
  ])('takes the centred square of a %s picture', async (_, width, height, crop) => {
    decoded = { width, height, fails: false };
    await expect(prepareAvatar(file())).resolves.toBe('QUJD');
    expect(fillRect).toHaveBeenCalledWith(0, 0, 256, 256);
    expect(drawImage).toHaveBeenCalledWith(expect.any(FakeImage), ...crop, 0, 0, 256, 256);
    expect(fillRect.mock.invocationCallOrder[0]).toBeLessThan(
      drawImage.mock.invocationCallOrder[0],
    );
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.85);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:picture');
  });

  it('lowers the quality until the picture is small enough', async () => {
    toDataURL.mockReturnValueOnce(TOO_LONG).mockReturnValueOnce(TOO_LONG);
    await expect(prepareAvatar(file())).resolves.toBe('QUJD');
    expect(toDataURL.mock.calls.map((call) => call[1])).toEqual([0.85, 0.7, 0.5]);
  });

  it.each([
    ['cannot be decoded', () => (decoded.fails = true)],
    ['has no width', () => (decoded.width = 0)],
    ['stays too long', () => toDataURL.mockReturnValue(TOO_LONG)],
    ['is not encoded as JPEG', () => toDataURL.mockReturnValue('data:image/png;base64,QUJD')],
    [
      'gets no canvas context',
      () => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null),
    ],
  ])('reports a picture that %s and revokes the URL', async (_, arrange) => {
    arrange();
    await expect(prepareAvatar(file())).rejects.toThrow(UNREADABLE);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:picture');
  });
});
