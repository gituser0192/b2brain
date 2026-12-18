import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";

const maxImagePixels = 25_000_000;
const maxDimension = 1600;

export interface RestaurantImageStorageConfig {
  bucket: string;
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function configuredStorage(): RestaurantImageStorageConfig | null {
  const { RESTAURANT_IMAGE_BUCKET: bucket, RESTAURANT_IMAGE_S3_ENDPOINT: endpoint, RESTAURANT_IMAGE_S3_REGION: region, RESTAURANT_IMAGE_S3_ACCESS_KEY_ID: accessKeyId, RESTAURANT_IMAGE_S3_SECRET_ACCESS_KEY: secretAccessKey } = env;
  return bucket && endpoint && region && accessKeyId && secretAccessKey ? { bucket, endpoint: endpoint.replace(/\/$/, ""), region, accessKeyId, secretAccessKey } : null;
}

export async function normalizeRestaurantImage(buffer: Buffer): Promise<Buffer> {
  try {
    if (/^(?:\uFEFF)?\s*(?:<\?xml[^>]*>\s*)?<svg(?:\s|>)/i.test(buffer.subarray(0, 1024).toString("utf8"))) {
      throw new AppError(415, "Choose a JPEG, PNG, or WebP image; SVG files are not accepted.", "UNSUPPORTED_RESTAURANT_IMAGE");
    }
    const metadata = await sharp(buffer, { limitInputPixels: maxImagePixels, failOn: "error" }).metadata();
    if (!(metadata.format === "jpeg" || metadata.format === "png" || metadata.format === "webp")) {
      throw new AppError(415, "Choose a JPEG, PNG, or WebP image.", "UNSUPPORTED_RESTAURANT_IMAGE");
    }
    return await sharp(buffer, { limitInputPixels: maxImagePixels, failOn: "error" })
      .rotate()
      .resize({ width: maxDimension, height: maxDimension, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "The image is invalid, too large to process, or damaged.", "INVALID_RESTAURANT_IMAGE");
  }
}

export class RestaurantImageStorage {
  private readonly config: RestaurantImageStorageConfig | null;
  private client: S3Client | null = null;

  constructor(config = configuredStorage(), client?: S3Client) {
    this.config = config;
    this.client = client ?? null;
  }

  get isConfigured() { return this.config !== null; }

  async uploadBrandLogo(organizationId: string, source: Buffer) {
    const config = this.requireConfig();
    const body = await normalizeRestaurantImage(source);
    const key = `restaurants/${organizationId}/branding/${randomUUID()}.webp`;
    try {
      await this.getClient(config).send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: body, ContentType: "image/webp", CacheControl: "public, max-age=31536000, immutable" }));
    } catch { throw new AppError(502, "The restaurant logo could not be stored.", "RESTAURANT_IMAGE_STORAGE_FAILED"); }
    return { key, url: `${config.endpoint}/${config.bucket}/${key}` };
  }

  async deleteBrandLogo(organizationId: string, key: string) {
    const config = this.requireConfig();
    if (!key.startsWith(`restaurants/${organizationId}/branding/`)) return;
    try { await this.getClient(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key })); } catch { /* Best-effort cleanup. */ }
  }

  async uploadPromotion(id: string, source: Buffer) {
    const config = this.requireConfig();
    const body = await normalizeRestaurantImage(source);
    const key = `platform/promotions/${id}/${randomUUID()}.webp`;
    try {
      await this.getClient(config).send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: body, ContentType: "image/webp", CacheControl: "public, max-age=31536000, immutable" }));
    } catch { throw new AppError(502, "Campaign image could not be stored.", "CAMPAIGN_IMAGE_STORAGE_FAILED"); }
    return { key, url: `${config.endpoint}/${config.bucket}/${key}` };
  }

  async deletePromotion(id: string, key: string) {
    const config = this.requireConfig();
    if (!key.startsWith(`platform/promotions/${id}/`)) return;
    try { await this.getClient(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key })); } catch { /* Orphan cleanup can be retried separately. */ }
  }

  async upload(organizationId: string, menuItemId: string, source: Buffer) {
    const config = this.requireConfig();
    const body = await normalizeRestaurantImage(source);
    const key = `restaurants/${organizationId}/menu/${menuItemId}/${randomUUID()}.webp`;
    try {
      await this.getClient(config).send(new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: body,
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable",
      }));
    } catch {
      throw new AppError(502, "The dish image could not be stored. Please try again.", "RESTAURANT_IMAGE_STORAGE_FAILED");
    }
    return { key, url: `${config.endpoint}/${config.bucket}/${key}` };
  }

  async delete(organizationId: string, menuItemId: string, key: string) {
    const config = this.requireConfig();
    if (!key.startsWith(`restaurants/${organizationId}/menu/${menuItemId}/`)) return;
    try {
      await this.getClient(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
    } catch {
      // A failed cleanup leaves only an unused public image; the menu keeps its new image.
    }
  }

  private requireConfig() {
    if (!this.config) throw new AppError(503, "Dish image uploads are not configured for this environment yet.", "RESTAURANT_IMAGE_STORAGE_UNAVAILABLE");
    return this.config;
  }

  private getClient(config: RestaurantImageStorageConfig) {
    this.client ??= new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: true,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
    return this.client;
  }
}

export const restaurantImageStorage = new RestaurantImageStorage();
