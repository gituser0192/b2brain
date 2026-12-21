import { z } from "zod";
import { AppError } from "../../shared/errors/app-error.js";

export const coordinatesSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().positive().max(10000),
}).strict();
export const geofenceSettingsSchema = z.object({
  restaurantGeoEnabled: z.literal(true),
  restaurantLatitude: z.number().finite().min(-90).max(90).nullable(),
  restaurantLongitude: z.number().finite().min(-180).max(180).nullable(),
  restaurantRadiusMeters: z.number().int().min(50).max(100),
}).strict().refine(v => v.restaurantLatitude !== null && v.restaurantLongitude !== null, "Save the restaurant coordinates to accept orders.");

export type GeofenceSettings = z.infer<typeof geofenceSettingsSchema>;
export type Coordinates = z.infer<typeof coordinatesSchema>;
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = (n: number) => n * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function verifyGeofence(settings: Omit<GeofenceSettings, "restaurantGeoEnabled"> & { restaurantGeoEnabled: boolean }, position: unknown) {
  // Legacy opt-out flags must never bypass mandatory verification.
  if (settings.restaurantLatitude === null || settings.restaurantLongitude === null) throw new AppError(503, "Restaurant location verification is not configured. Ask staff for help.", "RESTAURANT_GEO_UNCONFIGURED");
  const parsed = coordinatesSchema.safeParse(position);
  if (!parsed.success) throw new AppError(403, "Allow location access to order from this restaurant.", "RESTAURANT_LOCATION_REQUIRED");
  const radius = Math.min(settings.restaurantRadiusMeters, 100);
  if (parsed.data.accuracy > radius) throw new AppError(403, "Location accuracy is too low. Try again or ask restaurant staff.", "RESTAURANT_LOCATION_INACCURATE");
  const distance = distanceMeters(parsed.data, { latitude: settings.restaurantLatitude, longitude: settings.restaurantLongitude });
  if (distance > radius) throw new AppError(403, "Please order from inside the restaurant.", "RESTAURANT_OUTSIDE_LOCATION");
}
