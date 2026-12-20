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
});
