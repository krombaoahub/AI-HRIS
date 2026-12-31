import type { GeoPosition } from '@app/shared';

/** The message is meant for the user. */
export class GeolocationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeolocationError';
  }
}

const INSECURE =
  'Your browser shares your location only over a secure connection. Open this site with an https address, or ask your administrator.';
const UNSUPPORTED = 'This browser cannot share your location. Try another browser.';
const DENIED =
  'Location access is blocked. Allow it for this site in your browser and device settings, then try again.';
const UNAVAILABLE =
  'Your location could not be found. Turn on location services, Wi-Fi or GPS and try again.';
const TIMED_OUT =
  'Finding your location took too long. Move near a window or outside and try again.';

/** Keyed by GeolocationPositionError.code; any other code counts as unavailable. */
const MESSAGES: Partial<Record<number, string>> = { 1: DENIED, 3: TIMED_OUT };

const OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };

/** Asks the browser where the device is now. Rejects with a GeolocationError. */
export function currentPosition(): Promise<GeoPosition> {
  return new Promise((resolve, reject) => {
    if (window.isSecureContext === false) {
      reject(new GeolocationError(INSECURE));
      return;
    }
    if (!navigator.geolocation) {
      reject(new GeolocationError(UNSUPPORTED));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracy,
        }),
      (error) => reject(new GeolocationError(MESSAGES[error.code] ?? UNAVAILABLE)),
      OPTIONS,
    );
  });
}
