import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { Prisma } from "@prisma/client";

export const restaurantPlans = {
  BASIC: { tableLimit: 10, reports: false, advancedReports: false },
  STANDARD: { tableLimit: 50, reports: true, advancedReports: false },
  PREMIUM: { tableLimit: 200, reports: true, advancedReports: true },
} as const;
export type RestaurantPlan = keyof typeof restaurantPlans;
export const restaurantPlanKey = "RESTAURANT_PLAN";

export function resolveRestaurantPlan(limits: unknown): RestaurantPlan | null {
  const tier = limits && typeof limits === "object" && "tier" in limits ? limits.tier : null;
  return typeof tier === "string" && Object.hasOwn(restaurantPlans, tier) ? tier as RestaurantPlan : null;
}

export async function getRestaurantPlan(organizationId: string, db: Pick<Prisma.TransactionClient, "entitlement"> = prisma) {
  const entitlement = await db.entitlement.findFirst({ where: { organizationId, key: restaurantPlanKey, deletedAt: null, enabled: true, service: { code: "TABLE_ORDERING" } }, select: { limits: true } });
  const tier = resolveRestaurantPlan(entitlement?.limits);
  return tier ? { tier, ...restaurantPlans[tier] } : { tier: null, tableLimit: null, reports: false, advancedReports: false };
}

export async function setRestaurantPlan(organizationId: string, tier: RestaurantPlan, actorId: string) {
  const service = await prisma.service.findFirst({ where: { code: "TABLE_ORDERING", archivedAt: null }, select: { id: true } });
  if (!service || !await prisma.organization.findFirst({ where: { id: organizationId, deletedAt: null }, select: { id: true } })) throw new AppError(404, "Organization or restaurant service not found.", "RESTAURANT_PLAN_NOT_FOUND");
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId}::uuid FOR UPDATE`;
    const tables = await tx.restaurantTable.count({ where: { organizationId, deletedAt: null } });
    if (tables > restaurantPlans[tier].tableLimit) throw new AppError(409, "This organization has more tables than the selected plan allows. Existing tables were not changed.", "RESTAURANT_PLAN_TABLE_LIMIT");
    await tx.entitlement.upsert({ where: { organizationId_serviceId_key: { organizationId, serviceId: service.id, key: restaurantPlanKey } }, update: { limits: { tier }, enabled: true, deletedAt: null, updatedById: actorId }, create: { organizationId, serviceId: service.id, key: restaurantPlanKey, limits: { tier }, createdById: actorId, updatedById: actorId } });
    await tx.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: actorId, serviceCode: "TABLE_ORDERING", actionCode: "RESTAURANT_PLAN_ASSIGNED", sourceType: "SERVICE", sourceId: service.id, summary: `Restaurant plan set to ${tier}.`, metadata: { tier } } });
  });
}
