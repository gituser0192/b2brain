import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { env } from "../../config/env.js";
import { restaurantImageStorage, normalizeRestaurantImage } from "../restaurant-ordering/restaurant-image-storage.js";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const keyPattern = new RegExp(`^(${uuid})/(${uuid})\\.webp$`, "i");
export function localPromotionImagesEnabled() {
  const url = new URL(env.DATABASE_URL);
  return env.NODE_ENV === "development" && url.hostname === "127.0.0.1" && url.port === "55434" && url.pathname === "/sathos_desktop_dev" && !restaurantImageStorage.isConfigured;
}
export function localPromotionImagePath(key: string) {
  if (!localPromotionImagesEnabled() || !keyPattern.test(key)) return null;
  return join(homedir(), ".sathos", "development", "promotion-images", ...key.split("/"));
}
export async function uploadPromotionImage(id: string, image: Buffer) {
  if (!localPromotionImagesEnabled()) return restaurantImageStorage.uploadPromotion(id, image);
  const name = `${randomUUID()}.webp`;
  const relative = `${id}/${name}`;
  const path = localPromotionImagePath(relative);
  if (!path) throw new Error("Invalid campaign image path.");
  const body = await normalizeRestaurantImage(image);
  await mkdir(join(homedir(), ".sathos", "development", "promotion-images", id), { recursive: true });
  await writeFile(path, body, { flag: "wx" });
  return { key: `local:${relative}`, url: `http://localhost:${env.PORT}/api/v1/public/platform-promotion-images/${relative}` };
}
export async function deletePromotionImage(id: string, key: string) {
  if (!key.startsWith("local:")) return restaurantImageStorage.deletePromotion(id, key);
  const relative = key.slice(6);
  const path = localPromotionImagePath(relative);
  if (path && relative.startsWith(`${id}/`)) await unlink(path).catch(() => undefined);
}
