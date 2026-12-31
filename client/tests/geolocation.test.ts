import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentPosition, GeolocationError } from '@/lib/geolocation';

const UNAVAILABLE =
  'Your location could not be found. Turn on location services, Wi-Fi or GPS and try again.';

type GetPosition = (
  success: (position: { coords: Record<string, number>; timestamp: number }) => void,
  error: (error: { code: number }) => void,
  options: PositionOptions,
) => void;

// jsdom has neither of these two, so each test defines what it needs.
function define(target: object, name: string, value: unknown) {
  Object.defineProperty(target, name, { configurable: true, value });
}

function browser(implementation: GetPosition) {
  const getCurrentPosition = vi.fn(implementation);
  define(navigator, 'geolocation', { getCurrentPosition });
  return getCurrentPosition;
}

async function messageOf(promise: Promise<unknown>) {
  const reason: unknown = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  expect(reason).toBeInstanceOf(GeolocationError);
  return (reason as GeolocationError).message;
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation');
  Reflect.deleteProperty(window, 'isSecureContext');
});

describe('currentPosition', () => {
  it('asks for a fresh, accurate position and returns only three values', async () => {
    const getCurrentPosition = browser((success) =>
      success({
        coords: {
          latitude: 14.5547,
          longitude: 121.0244,
          accuracy: 18.5,
          altitude: 12,
          heading: 90,
          speed: 1,
        },
        timestamp: 1,
      }),
    );
    await expect(currentPosition()).resolves.toStrictEqual({
      latitude: 14.5547,
      longitude: 121.0244,
      accuracyMeters: 18.5,
    });
    expect(getCurrentPosition.mock.calls[0][2]).toEqual({
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000,
    });
  });

  it('checks for a secure connection first', async () => {
    define(window, 'isSecureContext', false);
    const getCurrentPosition = browser(() => undefined);
    await expect(messageOf(currentPosition())).resolves.toBe(
      'Your browser shares your location only over a secure connection. Open this site with an https address, or ask your administrator.',
    );
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('says that the browser cannot share a location', async () => {
    await expect(messageOf(currentPosition())).resolves.toBe(
      'This browser cannot share your location. Try another browser.',
    );
  });

  it.each([
    [
      1,
      'Location access is blocked. Allow it for this site in your browser and device settings, then try again.',
    ],
    [2, UNAVAILABLE],
    [3, 'Finding your location took too long. Move near a window or outside and try again.'],
    [99, UNAVAILABLE],
  ])('explains error code %i', async (code, message) => {
    browser((_success, error) => error({ code }));
    await expect(messageOf(currentPosition())).resolves.toBe(message);
  });
});
