import { describe, expect, it } from "vitest";
import { restaurantBrandingSchema } from "../src/modules/restaurant-ordering/table-ordering.validation.js";

describe("restaurant branding validation", () => {
  it("accepts a hex color and trims the tagline", () => {
    expect(restaurantBrandingSchema.parse({ restaurantBrandColor: "#123ABC", restaurantTagline: "  Fresh daily  " }))
      .toEqual({ restaurantBrandColor: "#123ABC", restaurantTagline: "Fresh daily" });
  });
  it("allows clearing branding and rejects unsafe or unexpected fields", () => {
    expect(restaurantBrandingSchema.safeParse({ restaurantBrandColor: null, restaurantTagline: null }).success).toBe(true);
    expect(restaurantBrandingSchema.safeParse({ restaurantBrandColor: "url(example)", restaurantTagline: null }).success).toBe(false);
    expect(restaurantBrandingSchema.safeParse({ restaurantBrandColor: "#123456", restaurantTagline: "x".repeat(141) }).success).toBe(false);
    expect(restaurantBrandingSchema.safeParse({ restaurantBrandColor: "#123456", restaurantTagline: null, restaurantLogoUrl: "https://example.com" }).success).toBe(false);
  });
});
