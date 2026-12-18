import { Router } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { requireActiveContext, requireAuth, requirePlatformAdmin } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { assignOrganizationPlan, createServicePlan, inviteOrganization, platformOverview, recordSubscriptionPayment, removeOrganization, revokeOrganizationInvitation, setOrganizationAccess, setOrganizationService, updateServicePlan } from "./platform.controller.js";
import { createPlatformInvitationSchema, organizationAccessSchema, organizationPlanAssignmentSchema, organizationServiceAssignmentSchema, servicePlanSchema, subscriptionPaymentSchema } from "./platform.validation.js";
import { restaurantPlanSchema } from "./platform.validation.js";
import { assignRestaurantPlan } from "./platform.controller.js";
import { z } from "zod";
import { AppError } from "../../shared/errors/app-error.js";
import { success } from "../../shared/responses/api-response.js";
import { platformPromotionSchema, type PlatformPromotionInput } from "./platform-promotion.validation.js";
import { listPlatformPromotions, savePlatformPromotion, setPromotionImage } from "./platform-promotions.js";
import { restaurantImageUploadSchema } from "../restaurant-ordering/table-ordering.validation.js";
import { prisma } from "../../database/prisma.js";

export const platformRouter = Router();
const promotionImageLimit = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false });
const promotionImageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 },
  fileFilter: (_req, file, cb) => cb(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) }).single("image");
platformRouter.use(requireAuth, requireActiveContext, requirePlatformAdmin);
platformRouter.post("/promotions/:id/image", promotionImageLimit, promotionImageUpload, async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new AppError(404, "Campaign not found.", "PLATFORM_PROMOTION_NOT_FOUND");
  if (!restaurantImageUploadSchema.safeParse(request.body).success || !request.file) throw new AppError(400, "Choose a JPEG, PNG or WebP image and confirm usage rights.", "CAMPAIGN_IMAGE_REQUIRED");
  response.json(success(await setPromotionImage(id.data, request.file.buffer)));
});
platformRouter.delete("/promotions/:id/image", async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new AppError(404, "Campaign not found.", "PLATFORM_PROMOTION_NOT_FOUND");
  response.json(success(await setPromotionImage(id.data)));
});
platformRouter.get("/promotion-locations", async (_request, response) => response.json(success(await prisma.organization.findMany({
  where: { status: "ACTIVE", deletedAt: null, restaurantCountry: { not: null } },
  select: { restaurantCountry: true, restaurantState: true, restaurantCity: true, restaurantArea: true }, distinct: ["restaurantCountry", "restaurantState", "restaurantCity", "restaurantArea"]
}))));
platformRouter.get("/promotion-destinations", async (_request, response) => response.json(success(await prisma.organization.findMany({
  where: { status: "ACTIVE" }, select: { id: true, name: true, allowPlatformRestaurantAds: true }, orderBy: { name: "asc" }
}))));
platformRouter.put("/promotion-destinations/:id", validateBody(z.object({ enabled: z.boolean() })), async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new AppError(404, "Organization not found.", "ORGANIZATION_NOT_FOUND");
  const result = await prisma.organization.updateMany({ where: { id: id.data, status: "ACTIVE" }, data: { allowPlatformRestaurantAds: request.body.enabled } });
  if (!result.count) throw new AppError(404, "Organization not found.", "ORGANIZATION_NOT_FOUND");
  response.json(success({ enabled: request.body.enabled }));
});
// Platform campaigns are separate from organization-owned restaurant offers.
platformRouter.get("/promotions", async (_request, response) => response.json(success(await listPlatformPromotions())));
platformRouter.post("/promotions", validateBody(platformPromotionSchema), async (request, response) => {
  response.status(201).json(success(await savePlatformPromotion(request.auth!.userId, request.body as PlatformPromotionInput)));
});
platformRouter.put("/promotions/:id", validateBody(platformPromotionSchema), async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new AppError(404, "Campaign not found.", "PLATFORM_PROMOTION_NOT_FOUND");
  response.json(success(await savePlatformPromotion(request.auth!.userId, request.body as PlatformPromotionInput, id.data)));
});
platformRouter.get("/overview", platformOverview);
platformRouter.post("/plans", validateBody(servicePlanSchema), createServicePlan);
platformRouter.put("/plans/:id", validateBody(servicePlanSchema), updateServicePlan);
platformRouter.post("/invitations", validateBody(createPlatformInvitationSchema), inviteOrganization);
platformRouter.delete("/invitations/:id", revokeOrganizationInvitation);
platformRouter.patch("/organizations/:organizationId/access", validateBody(organizationAccessSchema), setOrganizationAccess);
platformRouter.delete("/organizations/:organizationId", removeOrganization);
platformRouter.put("/organizations/:organizationId/services/:serviceId", validateBody(organizationServiceAssignmentSchema), setOrganizationService);
platformRouter.put("/organizations/:organizationId/plan", validateBody(organizationPlanAssignmentSchema), assignOrganizationPlan);
platformRouter.put("/organizations/:organizationId/restaurant-plan", validateBody(restaurantPlanSchema), assignRestaurantPlan);
platformRouter.post("/organizations/:organizationId/subscription-payments", validateBody(subscriptionPaymentSchema), recordSubscriptionPayment);
