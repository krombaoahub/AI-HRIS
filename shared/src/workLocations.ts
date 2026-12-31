import { z } from 'zod';
import { IdSchema, NAME_MAX_LENGTH, requiredText } from './common';

export const MIN_LOCATION_RADIUS_METERS = 50;
export const MAX_LOCATION_RADIUS_METERS = 5000;
/** A position less certain than this is refused rather than judged. */
export const MAX_POSITION_ACCURACY_METERS = 200;

function requiredNumber(label: string) {
  return z.number({
    required_error: `${label} is required`,
    invalid_type_error: `${label} must be a number`,
  });
}

export const LatitudeSchema = requiredNumber('Latitude')
  .min(-90, 'Latitude must be between -90 and 90')
  .max(90, 'Latitude must be between -90 and 90');

export const LongitudeSchema = requiredNumber('Longitude')
  .min(-180, 'Longitude must be between -180 and 180')
  .max(180, 'Longitude must be between -180 and 180');

const RADIUS_RANGE = `Radius must be between ${MIN_LOCATION_RADIUS_METERS} and ${MAX_LOCATION_RADIUS_METERS} meters`;

export const LocationRadiusSchema = requiredNumber('Radius')
  .int('Radius must be a whole number of meters')
  .min(MIN_LOCATION_RADIUS_METERS, RADIUS_RANGE)
  .max(MAX_LOCATION_RADIUS_METERS, RADIUS_RANGE);

/** An area where people may time in and out. Only for `locations.manage`. */
export const WorkLocationSchema = z
  .object({
    id: IdSchema,
    name: z.string(),
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    radiusMeters: LocationRadiusSchema,
  })
  .strict();
export type WorkLocation = z.infer<typeof WorkLocationSchema>;

/** Body of POST and PUT. */
export const WorkLocationInputSchema = z
  .object({
    name: requiredText('Name', NAME_MAX_LENGTH),
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    radiusMeters: LocationRadiusSchema,
  })
  .strict();
export type WorkLocationInput = z.infer<typeof WorkLocationInputSchema>;

/** Where a device says it is. Used for one check, never stored or logged. */
export const GeoPositionSchema = z
  .object({
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    accuracyMeters: requiredNumber('Accuracy')
      .finite('Accuracy must be a number')
      .min(0, 'Accuracy must not be negative'),
  })
  .strict();
export type GeoPosition = z.infer<typeof GeoPositionSchema>;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

/** Great-circle distance (haversine). */
export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const sinLatitude = Math.sin(radians(b.latitude - a.latitude) / 2);
  const sinLongitude = Math.sin(radians(b.longitude - a.longitude) / 2);
  const h =
    sinLatitude * sinLatitude +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * sinLongitude * sinLongitude;
  // Rounding can push h just above 1 for opposite points.
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** Whether a position lies in at least one area. The edge counts as inside. */
export function isInsideWorkLocation(
  position: Coordinates,
  locations: readonly (Coordinates & { radiusMeters: number })[],
): boolean {
  return locations.some((location) => distanceMeters(position, location) <= location.radiusMeters);
}
