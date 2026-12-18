import { describe, expect, it } from "vitest";
import { isAllowedRestaurantImageEndpoint } from "../src/config/env.js";

describe("restaurant image storage endpoint safety", () => {
  it("allows loopback HTTP only in development", () => {
    expect(isAllowedRestaurantImageEndpoint("http://127.0.0.1:9000", "development")).toBe(true);
    expect(isAllowedRestaurantImageEndpoint("http://localhost:9000/", "development")).toBe(true);
    expect(isAllowedRestaurantImageEndpoint("http://127.0.0.1:9000", "production")).toBe(false);
    expect(isAllowedRestaurantImageEndpoint("http://127.0.0.1:9000", "test")).toBe(false);
  });

  it("requires HTTPS for non-local endpoints and rejects endpoint credentials or paths", () => {
    expect(isAllowedRestaurantImageEndpoint("https://objects.example.test", "production")).toBe(true);
    expect(isAllowedRestaurantImageEndpoint("http://objects.example.test", "development")).toBe(false);
    expect(isAllowedRestaurantImageEndpoint("https://user:secret@objects.example.test", "production")).toBe(false);
    expect(isAllowedRestaurantImageEndpoint("https://objects.example.test/storage", "production")).toBe(false);
  });
});
