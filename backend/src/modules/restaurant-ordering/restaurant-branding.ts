import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/app-error.js";
import { restaurantImageStorage } from "./restaurant-image-storage.js";
import type { z } from "zod";
import type { restaurantBrandingSchema } from "./table-ordering.validation.js";

const publicFields = { restaurantBrandColor: true, restaurantTagline: true, restaurantLogoUrl: true } as const;

export async function getRestaurantBranding(organizationId: string) {
  const branding = await prisma.organization.findFirstOrThrow({ where: { id: organizationId, deletedAt: null }, select: publicFields });
  return { ...branding, logoUploadConfigured: restaurantImageStorage.isConfigured };
}

export async function saveRestaurantBranding(organizationId: string, userId: string, data: z.infer<typeof restaurantBrandingSchema>) {
  return prisma.$transaction(async tx => {
    const result = await tx.organization.update({ where: { id: organizationId }, data, select: publicFields });
    await tx.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: userId, serviceCode: "TABLE_ORDERING", actionCode: "RESTAURANT_BRANDING_UPDATED", sourceType: "SERVICE", summary: "Restaurant branding updated." } });
    return result;
  });
}

export async function changeRestaurantLogo(organizationId: string, userId: string, source: Buffer | null) {
  const current = await prisma.organization.findFirstOrThrow({ where: { id: organizationId, deletedAt: null }, select: { restaurantLogoKey: true } });
  const stored = source ? await restaurantImageStorage.uploadBrandLogo(organizationId, source) : null;
  try {
    await prisma.$transaction(async tx => {
      const updated = await tx.organization.updateMany({ where: { id: organizationId, deletedAt: null, restaurantLogoKey: current.restaurantLogoKey },
        data: { restaurantLogoUrl: stored?.url ?? null, restaurantLogoKey: stored?.key ?? null } });
      if (updated.count !== 1) throw new AppError(409, "The logo changed. Refresh and try again.", "RESTAURANT_LOGO_CONFLICT");
      await tx.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: userId, serviceCode: "TABLE_ORDERING", actionCode: "RESTAURANT_LOGO_UPDATED", sourceType: "SERVICE", summary: "Restaurant logo updated." } });
    });
  } catch (error) {
    if (stored) await restaurantImageStorage.deleteBrandLogo(organizationId, stored.key);
    throw error;
  }
  if (current.restaurantLogoKey) await restaurantImageStorage.deleteBrandLogo(organizationId, current.restaurantLogoKey);
  return { restaurantLogoUrl: stored?.url ?? null };
}
