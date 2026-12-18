import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { RestaurantOfferInput } from "../restaurant-ordering/table-ordering.validation.js";
import type { PlatformPromotionInput } from "./platform-promotion.validation.js";
import { uploadPromotionImage, deletePromotionImage } from "./platform-image-storage.js";

export interface RestaurantLocation { restaurantCountry: string | null; restaurantState: string | null; restaurantCity: string | null; restaurantArea: string | null }

export function listPlatformPromotions() {
  return prisma.platformPromotion.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
}

export function activePlatformPromotions(now = new Date(), location?: RestaurantLocation, allowGlobal = true) {
  if (!allowGlobal && !location?.restaurantCountry) return Promise.resolve([]);
  const equal = (value: string) => ({ equals: value, mode: "insensitive" as const });
  // A target matches only when every specified part matches the restaurant.
  const targeted = location?.restaurantCountry ? {
    targetCountry: equal(location.restaurantCountry),
    AND: [
      { OR: [{ targetState: null }, ...(location.restaurantState ? [{ targetState: equal(location.restaurantState) }] : [])] },
      { OR: [{ targetCity: null }, ...(location.restaurantCity ? [{ targetCity: equal(location.restaurantCity) }] : [])] },
      { OR: [{ targetArea: null }, ...(location.restaurantArea ? [{ targetArea: equal(location.restaurantArea) }] : [])] },
    ],
  } : null;
  return prisma.platformPromotion.findMany({ where: { isActive: true,
    OR: [...(allowGlobal ? [{ targetCountry: null }] : []), ...(targeted ? [targeted] : [])],
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
    select: { id: true, title: true, sponsor: true, description: true, linkUrl: true, imageUrl: true }, orderBy: { createdAt: "desc" }, take: 5 });
}

export async function setPromotionImage(id: string, image?: Buffer) {
  const current = await prisma.platformPromotion.findUnique({ where: { id }, select: { imageKey: true } });
  if (!current) throw new AppError(404, "Campaign not found.", "PLATFORM_PROMOTION_NOT_FOUND");
  const stored = image ? await uploadPromotionImage(id, image) : null;
  try {
    const result = await prisma.platformPromotion.update({ where: { id }, data: { imageKey: stored?.key ?? null, imageUrl: stored?.url ?? null } });
    if (current.imageKey) await deletePromotionImage(id, current.imageKey);
    return result;
  } catch (error) {
    if (stored) await deletePromotionImage(id, stored.key);
    throw error;
  }
}

export async function savePlatformPromotion(userId: string, input: RestaurantOfferInput & Partial<Pick<PlatformPromotionInput, "targetCountry" | "targetState" | "targetCity" | "targetArea">>, id?: string) {
  const data = { ...input, targetCountry: input.targetCountry ?? null, targetState: input.targetState ?? null, targetCity: input.targetCity ?? null, targetArea: input.targetArea ?? null, startsAt: input.startsAt ? new Date(input.startsAt) : null, endsAt: input.endsAt ? new Date(input.endsAt) : null, updatedById: userId };
  if (!id) return prisma.platformPromotion.create({ data: { ...data, createdById: userId } });
  const result = await prisma.platformPromotion.updateMany({ where: { id }, data });
  if (result.count !== 1) throw new AppError(404, "Campaign not found.", "PLATFORM_PROMOTION_NOT_FOUND");
  return prisma.platformPromotion.findUniqueOrThrow({ where: { id } });
}
