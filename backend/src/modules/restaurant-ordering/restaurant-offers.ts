import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { RestaurantOfferInput } from "./table-ordering.validation.js";

const dataFor = (input: RestaurantOfferInput) => ({ ...input,
  startsAt: input.startsAt ? new Date(input.startsAt) : null, endsAt: input.endsAt ? new Date(input.endsAt) : null });

export function listRestaurantOffers(organizationId: string) {
  return prisma.restaurantOffer.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 100 });
}

export function publicRestaurantOffers(organizationId: string, now = new Date()) {
  return prisma.restaurantOffer.findMany({ where: { organizationId, isActive: true,
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
    select: { id: true, title: true, sponsor: true, description: true, linkUrl: true }, orderBy: { createdAt: "desc" }, take: 5 });
}

export async function saveRestaurantOffer(organizationId: string, userId: string, input: RestaurantOfferInput, id?: string) {
  return prisma.$transaction(async tx => {
    if (id) {
      const changed = await tx.restaurantOffer.updateMany({ where: { id, organizationId }, data: dataFor(input) });
      if (changed.count !== 1) throw new AppError(404, "Offer not found.", "RESTAURANT_OFFER_NOT_FOUND");
    }
    const offer = id ? await tx.restaurantOffer.findFirstOrThrow({ where: { id, organizationId } })
      : await tx.restaurantOffer.create({ data: { organizationId, ...dataFor(input) } });
    await tx.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: userId, serviceCode: "TABLE_ORDERING",
      actionCode: id ? "RESTAURANT_OFFER_UPDATED" : "RESTAURANT_OFFER_CREATED", sourceType: "RESTAURANT_OFFER", sourceId: offer.id,
      summary: `Restaurant offer ${id ? "updated" : "created"}.`, metadata: { active: offer.isActive } } });
    return offer;
  });
}
