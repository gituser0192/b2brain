import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "../src/shared/errors/app-error.js";
import { normalizeRestaurantImage, RestaurantImageStorage, type RestaurantImageStorageConfig } from "../src/modules/restaurant-ordering/restaurant-image-storage.js";

const config: RestaurantImageStorageConfig = {
  bucket: "restaurant-menu-images",
  endpoint: "https://storage.example.test",
  region: "ap-southeast-1",
  accessKeyId: "test-access-key",
  secretAccessKey: "test-secret-key",
};

async function pngFixture() {
  return sharp({ create: { width: 1800, height: 1000, channels: 3, background: "orange" } }).png().toBuffer();
}

describe("restaurant dish image storage", () => {
  it("normalizes supported images to bounded WebP without carrying source metadata", async () => {
    const normalized = await normalizeRestaurantImage(await pngFixture());
    const metadata = await sharp(normalized).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBeLessThanOrEqual(1600);
    expect(metadata.height).toBeLessThanOrEqual(1600);
    expect(metadata.exif).toBeUndefined();
  });

  it("rejects SVG and non-image payloads", async () => {
    await expect(normalizeRestaurantImage(Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"/>"))).rejects.toMatchObject({ code: "UNSUPPORTED_RESTAURANT_IMAGE" });
    await expect(normalizeRestaurantImage(Buffer.from("not an image"))).rejects.toMatchObject({ code: "INVALID_RESTAURANT_IMAGE" });
  });

  it("stores under a tenant-scoped key and blocks cross-tenant cleanup", async () => {
    const send = vi.fn().mockResolvedValue({});
    const client = { send } as unknown as S3Client;
    const storage = new RestaurantImageStorage(config, client);
    const stored = await storage.upload("org-1", "dish-1", await pngFixture());
    expect(stored.url).toMatch(/^https:\/\/storage\.example\.test\/restaurant-menu-images\/restaurants\/org-1\/menu\/dish-1\/.+\.webp$/);
    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(PutObjectCommand);
    expect((send.mock.calls[0]?.[0] as PutObjectCommand).input.ContentType).toBe("image/webp");
    await storage.delete("org-2", "dish-1", stored.key);
    expect(send).toHaveBeenCalledTimes(1);
    await storage.delete("org-1", "dish-1", stored.key);
    expect(send.mock.calls[1]?.[0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it("fails closed when storage credentials or bucket are not configured", async () => {
    const error = await new RestaurantImageStorage(null).upload("org-1", "dish-1", await pngFixture()).catch(reason => reason as AppError);
    expect(error).toMatchObject({ statusCode: 503, code: "RESTAURANT_IMAGE_STORAGE_UNAVAILABLE" });
  });
});
