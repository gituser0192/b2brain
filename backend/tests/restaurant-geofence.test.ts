import { describe, expect, it } from "vitest";
import { distanceMeters, geofenceSettingsSchema, verifyGeofence } from "../src/modules/restaurant-ordering/restaurant-geofence.js";

const settings = { restaurantGeoEnabled: true, restaurantLatitude: 28.61, restaurantLongitude: 77.21, restaurantRadiusMeters: 100 };
describe("restaurant geofence", () => {
  it("checks distance in metres", () => {
    expect(distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 0.001, longitude: 0 })).toBeCloseTo(111.2, 0);
  });
  it("allows a nearby accurate position and rejects missing, distant or inaccurate positions", () => {
    expect(() => verifyGeofence(settings, { latitude: 28.61, longitude: 77.21, accuracy: 20 })).not.toThrow();
    expect(() => verifyGeofence(settings, undefined)).toThrow();
    expect(() => verifyGeofence(settings, { latitude: 28.62, longitude: 77.21, accuracy: 20 })).toThrow();
    expect(() => verifyGeofence(settings, { latitude: 28.61, longitude: 77.21, accuracy: 500 })).toThrow();
  });
  it("enforces verification even when a legacy setting is disabled", () => {
    expect(() => verifyGeofence({ ...settings, restaurantGeoEnabled: false }, undefined)).toThrow();
    expect(() => verifyGeofence({ ...settings, restaurantGeoEnabled: false }, { latitude: 28.62, longitude: 77.21, accuracy: 20 })).toThrow();
    expect(geofenceSettingsSchema.safeParse({ ...settings, restaurantGeoEnabled: false }).success).toBe(false);
    expect(geofenceSettingsSchema.safeParse({ ...settings, restaurantLatitude: null }).success).toBe(false);
  });
  it.each([50, 100])("enforces the configured %i metre boundary", radius => {
    const config = { ...settings, restaurantLatitude: 0, restaurantLongitude: 0, restaurantRadiusMeters: radius };
    const latitudeAt = (metres: number) => metres / 6371000 * 180 / Math.PI;
    expect(geofenceSettingsSchema.safeParse(config).success).toBe(true);
    expect(() => verifyGeofence(config, { latitude: latitudeAt(radius - 1), longitude: 0, accuracy: radius })).not.toThrow();
    expect(() => verifyGeofence(config, { latitude: latitudeAt(radius + 1), longitude: 0, accuracy: 10 })).toThrow();
    expect(() => verifyGeofence(config, { latitude: 0, longitude: 0, accuracy: radius + 1 })).toThrow();
    expect(geofenceSettingsSchema.safeParse({ ...config, restaurantRadiusMeters: 49 }).success).toBe(false);
    expect(geofenceSettingsSchema.safeParse({ ...config, restaurantRadiusMeters: 101 }).success).toBe(false);
  });
  it("caps previously saved larger radii at 100 metres", () => {
    expect(() => verifyGeofence({ ...settings, restaurantRadiusMeters: 1000 }, { latitude: 28.612, longitude: 77.21, accuracy: 10 })).toThrow();
  });
});
