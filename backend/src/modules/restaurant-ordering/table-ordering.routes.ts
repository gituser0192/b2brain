import { Router, type RequestHandler } from "express";
import { geofenceSettingsSchema, type GeofenceSettings } from "./restaurant-geofence.js";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { AppError } from "../../shared/errors/app-error.js";
import { success } from "../../shared/responses/api-response.js";
import { requireActiveContext, requireAuth, requireEnabledService, requireOrganizationOwner, requirePermission } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { restaurantImageUploadSchema, restaurantKitchenStatusSchema, restaurantMenuItemSchema, restaurantOrderNumberSchema, restaurantOrderSchema, restaurantPaymentStatusSchema, restaurantQrTokenSchema, restaurantTableSchema, restaurantTableSessionTokenSchema, restaurantTableUpdateSchema, type RestaurantKitchenStatusInput, type RestaurantMenuItemInput, type RestaurantOrderInput, type RestaurantPaymentStatusInput, type RestaurantTableInput, type RestaurantTableUpdateInput } from "./table-ordering.validation.js";
import { restaurantImageStorage } from "./restaurant-image-storage.js";
import { TableOrderingService } from "./table-ordering.service.js";
import { getRestaurantPlan } from "./restaurant-plans.js";
import { changeRestaurantLogo, getRestaurantBranding, saveRestaurantBranding } from "./restaurant-branding.js";
import { restaurantBrandingSchema } from "./table-ordering.validation.js";
import { restaurantRevenueDetails, restaurantRevenueSummary } from "./restaurant-revenue.js";
import { prisma } from "../../database/prisma.js";
import { z } from "zod";
import { restaurantCustomerHistory, restaurantCustomerOrders } from "./restaurant-customer-history.js";
import { listRestaurantOffers, saveRestaurantOffer } from "./restaurant-offers.js";
import { restaurantLocationSchema, restaurantOfferSchema, type RestaurantOfferInput } from "./table-ordering.validation.js";
import { staffRestaurantOrderSchema, type StaffRestaurantOrderInput } from "./table-ordering.validation.js";

const service = new TableOrderingService();
const menuImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 },
  fileFilter: (_request, file, callback) => callback(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)),
});
const menuImageUploadLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many image uploads. Try again shortly.", code: "RATE_LIMITED" } });
const parseMenuImage: RequestHandler = (request, response, next) => menuImageUpload.single("image")(request, response, error => {
  if (error instanceof multer.MulterError) return next(new AppError(error.code === "LIMIT_FILE_SIZE" ? 413 : 400, error.code === "LIMIT_FILE_SIZE" ? "Dish images must be 5 MB or smaller." : "Choose one dish image to upload.", error.code === "LIMIT_FILE_SIZE" ? "RESTAURANT_IMAGE_TOO_LARGE" : "INVALID_RESTAURANT_IMAGE_UPLOAD"));
  if (error) return next(error);
  next();
});
function auth(request: Parameters<RequestHandler>[0]) {
  if (!request.auth) throw new AppError(401, "Authentication is required.", "UNAUTHENTICATED");
  return request.auth;
}
function qrToken(request: Parameters<RequestHandler>[0]) {
  const value = String(request.params.qrToken ?? "");
  if (!restaurantQrTokenSchema.safeParse(value).success) throw new AppError(404, "This table QR code is unavailable.", "RESTAURANT_TABLE_UNAVAILABLE");
  return value;
}
function kitchenOrderForRole<T extends { paidAt: Date | null; customerName?: string | null; customerPhone?: string | null }>(order: T, isOwner: boolean, canManage: boolean) {
  return { ...order, paidAt: isOwner ? order.paidAt : undefined, customerName: canManage ? order.customerName : undefined, customerPhone: canManage ? order.customerPhone : undefined };
}

export const tableOrderingRouter = Router();
tableOrderingRouter.use(requireAuth, requireActiveContext, requireEnabledService("TABLE_ORDERING"));
tableOrderingRouter.get("/plan", requirePermission("ORDER_VIEW"), async (request, response) => response.json(success(await getRestaurantPlan(auth(request).organizationId))));

tableOrderingRouter.get("/branding", requireOrganizationOwner, requirePermission("ORDER_VIEW"), async (request, response) =>
  response.json(success(await getRestaurantBranding(auth(request).organizationId))));
tableOrderingRouter.put("/branding", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), validateBody(restaurantBrandingSchema), async (request, response) => {
  const context = auth(request);
  response.json(success(await saveRestaurantBranding(context.organizationId, context.userId, request.body as z.infer<typeof restaurantBrandingSchema>), "Restaurant branding saved."));
});
tableOrderingRouter.post("/branding/logo", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), menuImageUploadLimiter, parseMenuImage, async (request, response) => {
  if (!restaurantImageUploadSchema.safeParse(request.body).success) throw new AppError(400, "Confirm you have permission to use this logo.", "RESTAURANT_IMAGE_RIGHTS_CONFIRMATION_REQUIRED");
  if (!request.file) throw new AppError(400, "Choose a JPEG, PNG, or WebP logo.", "RESTAURANT_IMAGE_REQUIRED");
  const context = auth(request);
  response.json(success(await changeRestaurantLogo(context.organizationId, context.userId, request.file.buffer), "Restaurant logo saved."));
});
tableOrderingRouter.delete("/branding/logo", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), async (request, response) => {
  const context = auth(request);
  response.json(success(await changeRestaurantLogo(context.organizationId, context.userId, null), "Restaurant logo removed."));
});

tableOrderingRouter.get("/location", requireOrganizationOwner, requirePermission("ORDER_VIEW"), async (request, response) => {
  response.json(success(await prisma.organization.findUniqueOrThrow({ where: { id: auth(request).organizationId },
    select: { restaurantCountry: true, restaurantState: true, restaurantCity: true, restaurantArea: true } })));
});

const geoSelect = { restaurantGeoEnabled: true, restaurantLatitude: true, restaurantLongitude: true, restaurantRadiusMeters: true } as const;
tableOrderingRouter.get("/geofence", requireOrganizationOwner, requirePermission("ORDER_VIEW"), async (request, response) => {
  const settings = await prisma.organization.findUniqueOrThrow({ where: { id: auth(request).organizationId }, select: geoSelect });
  response.json(success({ ...settings, restaurantGeoEnabled: true }));
});
tableOrderingRouter.put("/geofence", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), validateBody(geofenceSettingsSchema), async (request, response) => {
  const context = auth(request);
  const settings = await prisma.$transaction(async tx => {
    const updated = await tx.organization.update({ where: { id: context.organizationId }, data: request.body as GeofenceSettings, select: geoSelect });
    await tx.auditEvent.create({ data: { organizationId: context.organizationId, actorType: "USER", actorUserId: context.userId, serviceCode: "TABLE_ORDERING", actionCode: "RESTAURANT_GEOFENCE_UPDATED", sourceType: "ORGANIZATION", sourceId: context.organizationId, summary: "Restaurant location verification settings updated." } });
    return updated;
  });
  response.json(success(settings));
});
tableOrderingRouter.put("/location", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), validateBody(restaurantLocationSchema), async (request, response) => {
  const context = auth(request);
  const location = await prisma.organization.update({ where: { id: context.organizationId }, data: request.body as z.infer<typeof restaurantLocationSchema>,
    select: { restaurantCountry: true, restaurantState: true, restaurantCity: true, restaurantArea: true } });
  response.json(success(location));
});

tableOrderingRouter.get("/offers", requireOrganizationOwner, requirePermission("ORDER_VIEW"), async (request, response) => response.json(success(await listRestaurantOffers(auth(request).organizationId))));
tableOrderingRouter.post("/offers", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), validateBody(restaurantOfferSchema), async (request, response) => {
  const context = auth(request);
  response.status(201).json(success(await saveRestaurantOffer(context.organizationId, context.userId, request.body as RestaurantOfferInput)));
});
tableOrderingRouter.put("/offers/:id", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), validateBody(restaurantOfferSchema), async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new AppError(404, "Offer not found.", "RESTAURANT_OFFER_NOT_FOUND");
  const context = auth(request);
  response.json(success(await saveRestaurantOffer(context.organizationId, context.userId, request.body as RestaurantOfferInput, id.data)));
});
tableOrderingRouter.get("/report", requirePermission("ORDER_VIEW"), async (request, response) => response.json(success(await service.orderReport(auth(request).organizationId))));

const historyQuery = z.object({ search: z.string().trim().max(100).default(""), page: z.coerce.number().int().min(1).max(10000).default(1) }).strict();
const requirePremiumCustomerHistory: RequestHandler = async (request, _response, next) => {
  if ((await getRestaurantPlan(auth(request).organizationId)).tier !== "PREMIUM") {
    throw new AppError(403, "Customer history requires the Premium restaurant plan.", "RESTAURANT_PLAN_REQUIRED");
  }
  next();
};

tableOrderingRouter.post("/customers/search", requireOrganizationOwner, requirePermission("ORDER_VIEW"), requirePremiumCustomerHistory, async (request, response) => {
  const query = historyQuery.safeParse(request.body);
  if (!query.success) throw new AppError(400, "Invalid customer history search.", "INVALID_CUSTOMER_HISTORY_QUERY");
  response.json(success(await restaurantCustomerHistory(auth(request).organizationId, query.data.search, query.data.page)));
});
tableOrderingRouter.get("/customers/:orderId", requireOrganizationOwner, requirePermission("ORDER_VIEW"), requirePremiumCustomerHistory, async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.orderId);
  if (!id.success) throw new AppError(404, "Customer history not found.", "RESTAURANT_CUSTOMER_NOT_FOUND");
  response.json(success(await restaurantCustomerOrders(auth(request).organizationId, id.data)));
});
async function premiumRevenueTimezone(organizationId: string) {
  if ((await getRestaurantPlan(organizationId)).tier !== "PREMIUM") throw new AppError(403, "Restaurant revenue analytics require Premium.", "RESTAURANT_PLAN_REQUIRED");
  const organization = await prisma.organization.findFirstOrThrow({ where: { id: organizationId, deletedAt: null }, select: { timezone: true } });
  return organization.timezone;
}
tableOrderingRouter.get("/revenue/summary", requireOrganizationOwner, requirePermission("ORDER_VIEW"), async (request, response) => {
  const { organizationId } = auth(request);
  response.json(success(await restaurantRevenueSummary(organizationId, await premiumRevenueTimezone(organizationId))));
});
tableOrderingRouter.get("/revenue", requireOrganizationOwner, requirePermission("ORDER_VIEW"), async (request, response) => {
  const { organizationId } = auth(request);
  response.json(success(await restaurantRevenueDetails(organizationId, await premiumRevenueTimezone(organizationId))));
});
tableOrderingRouter.get("/image-storage", requirePermission("CATALOGUE_MANAGE"), (_request, response) => response.json(success({ configured: restaurantImageStorage.isConfigured })));
const requireMenuOrOrderView: RequestHandler = (request, _response, next) => {
  const permissions = auth(request).permissions;
  if (!permissions.includes("CATALOGUE_VIEW") && !permissions.includes("ORDER_VIEW")) return next(new AppError(403, "You do not have permission to view dishes.", "FORBIDDEN"));
  next();
};
tableOrderingRouter.get("/menu", requireMenuOrOrderView, async (request, response) => response.json(success(await service.listMenu(auth(request).organizationId))));
tableOrderingRouter.post("/menu", requirePermission("CATALOGUE_MANAGE"), validateBody(restaurantMenuItemSchema), async (request, response) => {
  const context = auth(request);
  response.status(201).json(success(await service.createMenuItem(context.organizationId, context.userId, request.body as RestaurantMenuItemInput), "Menu item created."));
});
tableOrderingRouter.put("/menu/:id", requirePermission("CATALOGUE_MANAGE"), validateBody(restaurantMenuItemSchema), async (request, response) => {
  const context = auth(request);
  response.json(success(await service.updateMenuItem(context.organizationId, context.userId, String(request.params.id), request.body as RestaurantMenuItemInput), "Menu item updated."));
});
tableOrderingRouter.post("/menu/:id/image", menuImageUploadLimiter, requirePermission("CATALOGUE_MANAGE"), parseMenuImage, async (request, response) => {
  const context = auth(request);
  if (!restaurantImageUploadSchema.safeParse(request.body).success) throw new AppError(400, "Confirm that you own or have permission to use this photo.", "RESTAURANT_IMAGE_RIGHTS_CONFIRMATION_REQUIRED");
  if (!request.file) throw new AppError(400, "Choose a JPEG, PNG, or WebP dish image.", "RESTAURANT_IMAGE_REQUIRED");
  response.json(success(await service.uploadMenuImage(context.organizationId, context.userId, String(request.params.id), request.file.buffer), "Dish image uploaded."));
});
tableOrderingRouter.delete("/menu/:id", requirePermission("CATALOGUE_MANAGE"), async (request, response) => {
  const context = auth(request);
  await service.archiveMenuItem(context.organizationId, context.userId, String(request.params.id));
  response.json(success({}, "Menu item archived."));
});
tableOrderingRouter.get("/tables", requirePermission("ORDER_VIEW"), async (request, response) => response.json(success(await service.listTables(auth(request).organizationId))));
tableOrderingRouter.post("/tables", requirePermission("ORDER_MANAGE"), validateBody(restaurantTableSchema), async (request, response) => {
  const context = auth(request);
  response.status(201).json(success(await service.createTable(context.organizationId, context.userId, request.body as RestaurantTableInput), "Table created. Save its QR code for printing."));
});
tableOrderingRouter.put("/tables/:id", requirePermission("ORDER_MANAGE"), validateBody(restaurantTableUpdateSchema), async (request, response) => {
  const context = auth(request);
  response.json(success(await service.updateTable(context.organizationId, context.userId, String(request.params.id), request.body as RestaurantTableUpdateInput), "Table updated."));
});
tableOrderingRouter.get("/orders", requirePermission("ORDER_VIEW"), async (request, response) => {
  const context = auth(request);
  const orders = await service.listKitchenOrders(context.organizationId);
  const canManage = context.permissions.includes("ORDER_MANAGE") && context.serviceAccessMode !== "READ_ONLY";
  response.json(success(orders.map(order => kitchenOrderForRole(order, context.roleCode === "ORGANIZATION_OWNER", canManage))));
});

tableOrderingRouter.get("/staff-order-access", requirePermission("ORDER_VIEW"), (request, response) => {
  response.json(success({ canCreate: auth(request).serviceAccessMode === "READ_WRITE" }));
});

tableOrderingRouter.post("/orders", requirePermission("ORDER_VIEW"), validateBody(staffRestaurantOrderSchema), async (request, response) => {
  const context = auth(request);
  if (context.serviceAccessMode !== "READ_WRITE") throw new AppError(403, "This service is assigned as read only.", "MEMBER_SERVICE_READ_ONLY");
  const order = await service.createStaffOrder(context.organizationId, context.userId, request.body as StaffRestaurantOrderInput);
  response.status(201).json(success(order, "Order sent to the kitchen."));
});
tableOrderingRouter.patch("/orders/:id/payment-status", requireOrganizationOwner, requirePermission("ORDER_MANAGE"), validateBody(restaurantPaymentStatusSchema), async (request, response) => {
  const context = auth(request);
  response.json(success(await service.updatePaymentStatus(context.organizationId, context.userId, String(request.params.id), request.body as RestaurantPaymentStatusInput), "Payment status updated."));
});
tableOrderingRouter.patch("/orders/:id/status", requirePermission("ORDER_MANAGE"), validateBody(restaurantKitchenStatusSchema), async (request, response) => {
  const context = auth(request);
  const order = await service.updateKitchenStatus(context.organizationId, context.userId, String(request.params.id), request.body as RestaurantKitchenStatusInput);
  response.json(success(kitchenOrderForRole(order, context.roleCode === "ORGANIZATION_OWNER", true), "Kitchen order status updated."));
});

export const publicTableOrderingRouter = Router();
const sessionLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many table scans. Please try again shortly.", code: "RATE_LIMITED" } });
const activityLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false });
const orderLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many order attempts. Please wait before trying again.", code: "RATE_LIMITED" } });
const orderStatusLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many order status checks. Try again shortly.", code: "RATE_LIMITED" } });
publicTableOrderingRouter.get("/tables/:qrToken/menu", async (request, response) => response.json(success(await service.publicMenu(qrToken(request)))));
publicTableOrderingRouter.post("/tables/:qrToken/sessions", sessionLimiter, async (request, response) => response.status(201).json(success(await service.openTableSession(qrToken(request), request.body?.location), "A fresh table session was started.")));
publicTableOrderingRouter.post("/tables/:qrToken/sessions/activity", activityLimiter, async (request, response) => {
  const token = restaurantTableSessionTokenSchema.safeParse(request.get("x-table-session-token"));
  if (!token.success) throw new AppError(401, "Scan the table QR again to order.", "RESTAURANT_TABLE_SESSION_INVALID");
  response.json(success(await service.touchTableSession(qrToken(request), token.data)));
});
publicTableOrderingRouter.post("/tables/:qrToken/orders", orderLimiter, validateBody(restaurantOrderSchema), async (request, response) => response.status(201).json(success(await service.createOrder(qrToken(request), request.body as RestaurantOrderInput), "Order sent to the restaurant. Payment is due at the restaurant.")));
publicTableOrderingRouter.get("/tables/:qrToken/orders/:orderNumber", orderStatusLimiter, async (request, response) => {
  const token = qrToken(request);
  const orderNumber = restaurantOrderNumberSchema.safeParse(request.params.orderNumber);
  const sessionToken = restaurantTableSessionTokenSchema.safeParse(request.get("x-table-session-token"));
  if (!orderNumber.success || !sessionToken.success) throw new AppError(404, "This order could not be found for this table.", "RESTAURANT_ORDER_NOT_FOUND");
  response.json(success(await service.publicOrderStatus(token, orderNumber.data, sessionToken.data)));
});
