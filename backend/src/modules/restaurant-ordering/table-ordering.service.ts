import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/app-error.js";
import { restaurantImageStorage as imageStorage } from "./restaurant-image-storage.js";
import { getRestaurantPlan } from "./restaurant-plans.js";
import { publicRestaurantOffers } from "./restaurant-offers.js";
import { activePlatformPromotions } from "../platform/platform-promotions.js";
import { verifyGeofence } from "./restaurant-geofence.js";
import type { RestaurantKitchenStatusInput, RestaurantMenuItemInput, RestaurantOrderInput, RestaurantPaymentStatusInput, RestaurantTableInput, RestaurantTableUpdateInput, StaffRestaurantOrderInput } from "./table-ordering.validation.js";

const sessionIdleMs = 5 * 60 * 1000;
const sessionLifetimeMs = 2 * 60 * 60 * 1000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const menuItemData = (input: RestaurantMenuItemInput) => ({
  name: input.name,
  description: input.description ?? null,
  preparationDescription: input.preparationDescription ?? null,
  ingredients: input.ingredients ?? null,
  category: input.category ?? null,
  price: new Prisma.Decimal(input.price),
  currency: input.currency,
  isAvailable: input.isAvailable,
  sortOrder: input.sortOrder,
});

export class TableOrderingService {
  listMenu(organizationId: string) {
    return prisma.restaurantMenuItem.findMany({ where: { organizationId, deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  }

  createMenuItem(organizationId: string, userId: string, input: RestaurantMenuItemInput) {
    return prisma.restaurantMenuItem.create({ data: { ...menuItemData(input), imageUrl: null, organizationId, createdById: userId, updatedById: userId } });
  }

  async updateMenuItem(organizationId: string, userId: string, id: string, input: RestaurantMenuItemInput) {
    const result = await prisma.restaurantMenuItem.updateMany({ where: { id, organizationId, deletedAt: null }, data: { ...menuItemData(input), updatedById: userId } });
    if (result.count !== 1) throw new AppError(404, "Menu item was not found.", "RESTAURANT_MENU_ITEM_NOT_FOUND");
    return prisma.restaurantMenuItem.findFirstOrThrow({ where: { id, organizationId, deletedAt: null } });
  }

  async uploadMenuImage(organizationId: string, userId: string, id: string, buffer: Buffer) {
    const current = await prisma.restaurantMenuItem.findFirst({ where: { id, organizationId, deletedAt: null }, select: { imageKey: true } });
    if (!current) throw new AppError(404, "Menu item was not found.", "RESTAURANT_MENU_ITEM_NOT_FOUND");
    const stored = await imageStorage.upload(organizationId, id, buffer);
    try {
      const updated = await prisma.restaurantMenuItem.updateMany({ where: { id, organizationId, deletedAt: null }, data: { imageUrl: stored.url, imageKey: stored.key, updatedById: userId } });
      if (updated.count !== 1) throw new AppError(404, "Menu item was not found.", "RESTAURANT_MENU_ITEM_NOT_FOUND");
    } catch (error) {
      await imageStorage.delete(organizationId, id, stored.key);
      throw error;
    }
    if (current.imageKey) await imageStorage.delete(organizationId, id, current.imageKey);
    return { imageUrl: stored.url };
  }

  async archiveMenuItem(organizationId: string, userId: string, id: string) {
    if ((await prisma.restaurantMenuItem.updateMany({ where: { id, organizationId, deletedAt: null }, data: { deletedAt: new Date(), updatedById: userId } })).count !== 1) throw new AppError(404, "Menu item was not found.", "RESTAURANT_MENU_ITEM_NOT_FOUND");
  }

  async createTable(organizationId: string, userId: string, input: RestaurantTableInput) {
    return prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId}::uuid FOR UPDATE`;
      const plan = await getRestaurantPlan(organizationId, tx);
      const count = await tx.restaurantTable.count({ where: { organizationId, deletedAt: null } });
      if (plan.tableLimit !== null && count >= plan.tableLimit) throw new AppError(403, `Your ${plan.tier} plan allows ${plan.tableLimit} tables. Upgrade to add more.`, "RESTAURANT_TABLE_LIMIT");
      return tx.restaurantTable.create({ data: { organizationId, label: input.label, qrToken: randomBytes(32).toString("base64url"), createdById: userId, updatedById: userId } });
    });
  }

  async orderReport(organizationId: string) {
    const plan = await getRestaurantPlan(organizationId);
    if (!plan.reports) throw new AppError(403, "Order reports require Standard or Premium.", "RESTAURANT_PLAN_REQUIRED");
    const where = { organizationId, status: { in: ["CONFIRMED", "PREPARING", "READY", "SERVED"] as const } };
    const totals = await prisma.restaurantOrder.groupBy({ by: ["currency"], where: { ...where, status: { in: [...where.status.in] } }, _count: { _all: true }, _sum: { total: true } });
    const dishes = plan.advancedReports ? await prisma.restaurantOrderItem.groupBy({ by: ["nameSnapshot"], where: { organizationId, order: { status: { in: [...where.status.in] } } }, _sum: { quantity: true } }) : [];
    return { totals, dishes };
  }

  listTables(organizationId: string) {
    return prisma.restaurantTable.findMany({ where: { organizationId, deletedAt: null }, orderBy: [{ label: "asc" }] });
  }

  async updateTable(organizationId: string, userId: string, id: string, input: RestaurantTableUpdateInput) {
    if ((await prisma.restaurantTable.updateMany({ where: { id, organizationId, deletedAt: null }, data: { ...input, updatedById: userId } })).count !== 1) throw new AppError(404, "Table was not found.", "RESTAURANT_TABLE_NOT_FOUND");
    return prisma.restaurantTable.findFirstOrThrow({ where: { id, organizationId, deletedAt: null } });
  }

  async publicMenu(qrToken: string) {
    const table = await this.findPublicTable(qrToken);
    const [organization, items, offers] = await Promise.all([
      prisma.organization.findUniqueOrThrow({ where: { id: table.organizationId }, select: { name: true, currency: true, allowPlatformRestaurantAds: true, restaurantCountry: true, restaurantState: true, restaurantCity: true, restaurantArea: true, restaurantBrandColor: true, restaurantTagline: true, restaurantLogoUrl: true, restaurantLatitude: true, restaurantLongitude: true } }),
      prisma.restaurantMenuItem.findMany({
        where: { organizationId: table.organizationId, deletedAt: null, isAvailable: true },
        select: { id: true, name: true, description: true, preparationDescription: true, ingredients: true, imageUrl: true, category: true, price: true, currency: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      publicRestaurantOffers(table.organizationId),
    ]);
    const promotions = await activePlatformPromotions(new Date(), organization, organization.allowPlatformRestaurantAds);
    return { restaurant: { name: organization.name, currency: organization.currency, brandColor: organization.restaurantBrandColor, tagline: organization.restaurantTagline, logoUrl: organization.restaurantLogoUrl, locationRequired: true, locationConfigured: organization.restaurantLatitude !== null && organization.restaurantLongitude !== null }, table: { label: table.label }, items, offers, promotions };
  }

  async openTableSession(qrToken: string, location?: unknown) {
    const table = await this.findPublicTable(qrToken);
    const settings = await prisma.organization.findUniqueOrThrow({ where: { id: table.organizationId }, select: { restaurantGeoEnabled: true, restaurantLatitude: true, restaurantLongitude: true, restaurantRadiusMeters: true } });
    verifyGeofence(settings, location);
    const sessionToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + sessionIdleMs);
    await prisma.$transaction(async transaction => {
      await transaction.restaurantTableSession.updateMany({
        where: { organizationId: table.organizationId, tableId: table.id, closedAt: null },
        data: { closedAt: new Date() },
      });
      await transaction.restaurantTableSession.create({
        data: { organizationId: table.organizationId, tableId: table.id, tokenHash: hash(sessionToken), expiresAt },
      });
    });
    return { sessionToken, expiresAt };
  }

  async verifyTableSession(sessionToken: string) {
    const session = await prisma.restaurantTableSession.findFirst({ where: { tokenHash: hash(sessionToken), closedAt: null, expiresAt: { gt: new Date() }, table: { isActive: true, deletedAt: null } }, select: { id: true, organizationId: true, tableId: true, expiresAt: true } });
    if (!session) throw new AppError(401, "Scan the table QR code again to start a new order.", "RESTAURANT_TABLE_SESSION_INVALID");
    return session;
  }

  async touchTableSession(qrToken: string, sessionToken: string) {
    const now = new Date();
    const session = await prisma.restaurantTableSession.findFirst({
      where: {
        tokenHash: hash(sessionToken), closedAt: null, expiresAt: { gt: now },
        table: { qrToken, isActive: true, deletedAt: null, organization: {
          status: "ACTIVE", deletedAt: null,
          organizationServices: { some: { status: "ENABLED", deletedAt: null, service: { code: "TABLE_ORDERING", status: "ACTIVE", archivedAt: null } } },
        } },
      }, select: { id: true, createdAt: true },
    });
    if (!session) throw new AppError(401, "Session expired. Scan the table QR again to order.", "RESTAURANT_TABLE_SESSION_INVALID");
    const expiresAt = new Date(Math.min(now.getTime() + sessionIdleMs, session.createdAt.getTime() + sessionLifetimeMs));
    const updated = await prisma.restaurantTableSession.updateMany({
      where: { id: session.id, closedAt: null, expiresAt: { gt: now }, createdAt: { gt: new Date(now.getTime() - sessionLifetimeMs) } },
      data: { expiresAt },
    });
    if (updated.count !== 1) throw new AppError(401, "Session expired. Scan the table QR again to order.", "RESTAURANT_TABLE_SESSION_INVALID");
    return { expiresAt };
  }

  async createOrder(qrToken: string, input: RestaurantOrderInput) {
    const requestHash = hash(input.sessionToken);
    try {
      return await prisma.$transaction(async transaction => {
        const duplicate = await transaction.restaurantOrder.findFirst({
          where: { session: { tokenHash: requestHash, table: { qrToken } } },
          select: { id: true, orderNumber: true, status: true, currency: true, total: true, paidAt: true, table: { select: { label: true } }, items: { select: { nameSnapshot: true, quantity: true, unitPrice: true, lineTotal: true } } },
        });
        if (duplicate) return { ...duplicate, duplicate: true };

        const session = await transaction.restaurantTableSession.findFirst({
          where: {
            tokenHash: requestHash,
            closedAt: null,
            expiresAt: { gt: new Date() },
            createdAt: { gt: new Date(Date.now() - sessionLifetimeMs) },
            table: {
              qrToken,
              isActive: true,
              deletedAt: null,
              organization: {
                status: "ACTIVE",
                deletedAt: null,
                organizationServices: { some: { status: "ENABLED", deletedAt: null, service: { code: "TABLE_ORDERING", status: "ACTIVE", archivedAt: null } } },
              },
            },
          },
          select: { id: true, organizationId: true, tableId: true },
        });
        if (!session) throw new AppError(401, "Scan the table QR code again to start a new order.", "RESTAURANT_TABLE_SESSION_INVALID");
        const settings = await transaction.organization.findUniqueOrThrow({ where: { id: session.organizationId }, select: { restaurantGeoEnabled: true, restaurantLatitude: true, restaurantLongitude: true, restaurantRadiusMeters: true } });
        verifyGeofence(settings, input.location);

        const itemIds = input.items.map(item => item.menuItemId);
        const menuItems = await transaction.restaurantMenuItem.findMany({ where: { id: { in: itemIds }, organizationId: session.organizationId, isAvailable: true, deletedAt: null } });
        if (menuItems.length !== itemIds.length) throw new AppError(400, "One or more dishes are no longer available.", "RESTAURANT_MENU_ITEM_UNAVAILABLE");
        const byId = new Map(menuItems.map(item => [item.id, item]));
        const currency = menuItems[0]?.currency;
        if (!currency || menuItems.some(item => item.currency !== currency)) throw new AppError(409, "Menu items must use the same currency to place this order.", "RESTAURANT_ORDER_CURRENCY_MISMATCH");
        const items = input.items.map(line => {
          const item = byId.get(line.menuItemId)!;
          const lineTotal = item.price.mul(line.quantity).toDecimalPlaces(2);
          return { nameSnapshot: item.name, description: item.description, quantity: line.quantity, unitPrice: item.price, lineTotal };
        });
        const total = items.reduce((sum, item) => sum.add(item.lineTotal), new Prisma.Decimal(0));
        const orderNumber = `TBL-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
        const closed = await transaction.restaurantTableSession.updateMany({ where: { id: session.id, closedAt: null, expiresAt: { gt: new Date() } }, data: { closedAt: new Date() } });
        if (closed.count !== 1) throw new AppError(409, "This table scan has already been used. Scan again to start a new order.", "RESTAURANT_TABLE_SESSION_USED");
        const order = await transaction.restaurantOrder.create({
          data: { organizationId: session.organizationId, tableId: session.tableId, sessionId: session.id, orderNumber, customerName: input.customerName, customerPhone: input.customerPhone, status: "CONFIRMED", currency, subtotal: total, total, items: { create: items } },
          select: { id: true, orderNumber: true, status: true, currency: true, total: true, paidAt: true, table: { select: { label: true } }, items: { select: { nameSnapshot: true, quantity: true, unitPrice: true, lineTotal: true } } },
        });
        await transaction.auditEvent.create({ data: { organizationId: session.organizationId, actorType: "SYSTEM", serviceCode: "TABLE_ORDERING", actionCode: "TABLE_ORDER_RECEIVED_UNPAID", sourceType: "RESTAURANT_ORDER", sourceId: order.id, summary: `Table order ${orderNumber} was received; payment is due at the restaurant.`, metadata: { tableId: session.tableId, itemCount: items.length, currency, total: total.toString(), paymentCollected: false } } });
        return { ...order, duplicate: false };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError(409, "This table scan has already been used. Scan again to start a new order.", "RESTAURANT_TABLE_SESSION_USED");
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        throw new AppError(409, "This table order changed at the same time. Scan again before retrying.", "RESTAURANT_TABLE_SESSION_CONFLICT");
      }
      throw error;
    }
  }

  async createStaffOrder(organizationId: string, userId: string, input: StaffRestaurantOrderInput) {
    // A separate, closed session satisfies the order relation without creating
    // a public QR session or invalidating a guest's active scan.
    const tokenHash = hash(`staff:${organizationId}:${input.requestId}`);
    const existing = () => prisma.restaurantOrder.findFirst({ where: { organizationId, session: { tokenHash } } });
    const prior = await existing();
    if (prior) return prior;
    try {
      return await prisma.$transaction(async tx => {
        const table = await tx.restaurantTable.findFirst({ where: { id: input.tableId, organizationId, isActive: true, deletedAt: null } });
        if (!table) throw new AppError(404, "Active table not found.", "RESTAURANT_TABLE_UNAVAILABLE");
        const menu = await tx.restaurantMenuItem.findMany({ where: { organizationId, id: { in: input.items.map(item => item.menuItemId) }, isAvailable: true, deletedAt: null } });
        if (menu.length !== input.items.length) throw new AppError(400, "One or more dishes are no longer available.", "RESTAURANT_MENU_ITEM_UNAVAILABLE");
        const currency = menu[0]?.currency;
        if (!currency || menu.some(item => item.currency !== currency)) throw new AppError(409, "Menu items must use the same currency.", "RESTAURANT_ORDER_CURRENCY_MISMATCH");
        const items = input.items.map(line => {
          const item = menu.find(dish => dish.id === line.menuItemId)!;
          return { nameSnapshot: item.name, description: item.description, quantity: line.quantity, unitPrice: item.price, lineTotal: item.price.mul(line.quantity).toDecimalPlaces(2) };
        });
        const total = items.reduce((sum, item) => sum.add(item.lineTotal), new Prisma.Decimal(0));
        const now = new Date();
        const session = await tx.restaurantTableSession.create({ data: { organizationId, tableId: table.id, tokenHash, expiresAt: now, closedAt: now } });
        const orderNumber = `TBL-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
        const order = await tx.restaurantOrder.create({ data: { organizationId, tableId: table.id, sessionId: session.id, orderNumber, customerName: input.customerName, customerPhone: input.customerPhone, status: "CONFIRMED", currency, subtotal: total, total, items: { create: items } } });
        await tx.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: userId, serviceCode: "TABLE_ORDERING", actionCode: "STAFF_TABLE_ORDER_CREATED", sourceType: "RESTAURANT_ORDER", sourceId: order.id, summary: `Staff created table order ${orderNumber}.`, metadata: { tableId: table.id, currency, total: total.toString() } } });
        return order;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const duplicate = await existing();
        if (duplicate) return duplicate;
      }
      throw error;
    }
  }

  async publicOrderStatus(qrToken: string, orderNumber: string, sessionToken: string) {
    const order = await prisma.restaurantOrder.findFirst({
      where: { orderNumber, session: { tokenHash: hash(sessionToken), table: { qrToken } } },
      select: { orderNumber: true, status: true, currency: true, total: true, paidAt: true, table: { select: { label: true } } },
    });
    if (!order) throw new AppError(404, "This order could not be found for this table.", "RESTAURANT_ORDER_NOT_FOUND");
    return order;
  }

  listKitchenOrders(organizationId: string) {
    return prisma.restaurantOrder.findMany({
      where: { organizationId },
      include: { table: { select: { label: true } }, items: { select: { nameSnapshot: true, quantity: true, unitPrice: true, lineTotal: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }

  async updatePaymentStatus(organizationId: string, userId: string, id: string, input: RestaurantPaymentStatusInput) {
    return prisma.$transaction(async transaction => {
      const current = await transaction.restaurantOrder.findFirst({ where: { id, organizationId }, select: { status: true, paidAt: true, orderNumber: true } });
      if (!current) throw new AppError(404, "Restaurant order was not found.", "RESTAURANT_ORDER_NOT_FOUND");
      if (current.status === "CANCELLED" || current.status === "AWAITING_PAYMENT") throw new AppError(409, "Payment status cannot be changed for this order.", "RESTAURANT_ORDER_PAYMENT_STATUS_INVALID");
      const paid = input.status === "PAID";
      if (Boolean(current.paidAt) === paid) return { id, paidAt: current.paidAt };
      const paidAt = paid ? new Date() : null;
      const update = await transaction.restaurantOrder.updateMany({ where: { id, organizationId, status: current.status, paidAt: current.paidAt }, data: { paidAt } });
      if (update.count !== 1) throw new AppError(409, "The order changed. Refresh and try again.", "RESTAURANT_ORDER_CONFLICT");
      await transaction.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: userId, serviceCode: "TABLE_ORDERING", actionCode: "TABLE_ORDER_PAYMENT_STATUS_UPDATED", sourceType: "RESTAURANT_ORDER", sourceId: id, summary: `Table order ${current.orderNumber} marked ${input.status}.`, metadata: { from: current.paidAt ? "PAID" : "UNPAID", to: input.status, previousPaidAt: current.paidAt?.toISOString() ?? null } } });
      return { id, paidAt };
    });
  }

  async updateKitchenStatus(organizationId: string, userId: string, id: string, input: RestaurantKitchenStatusInput) {
    const current = await prisma.restaurantOrder.findFirst({ where: { id, organizationId }, select: { status: true, orderNumber: true } });
    if (!current) throw new AppError(404, "Restaurant order was not found.", "RESTAURANT_ORDER_NOT_FOUND");
    const next = input.status;
    const allowed = (current.status === "CONFIRMED" && (next === "PREPARING" || next === "CANCELLED")) || (current.status === "PREPARING" && next === "READY") || (current.status === "READY" && next === "SERVED");
    if (!allowed) throw new AppError(409, current.status === "AWAITING_PAYMENT" ? "Payment must be verified before the kitchen can prepare this order." : "This kitchen status change is not allowed.", current.status === "AWAITING_PAYMENT" ? "RESTAURANT_ORDER_PAYMENT_REQUIRED" : "RESTAURANT_ORDER_INVALID_TRANSITION");
    await prisma.$transaction(async transaction => {
      const update = await transaction.restaurantOrder.updateMany({ where: { id, organizationId, status: current.status, ...(next === "CANCELLED" ? { paidAt: null } : {}) }, data: { status: next } });
      if (update.count !== 1) throw new AppError(409, "The order changed while you were updating it. Refresh and try again.", "RESTAURANT_ORDER_CONFLICT");
      await transaction.auditEvent.create({ data: { organizationId, actorType: "USER", actorUserId: userId, serviceCode: "TABLE_ORDERING", actionCode: `KITCHEN_ORDER_${next}`, sourceType: "RESTAURANT_ORDER", sourceId: id, summary: `Table order ${current.orderNumber} moved to ${next}.`, metadata: { from: current.status, to: next } } });
    });
    return prisma.restaurantOrder.findFirstOrThrow({ where: { id, organizationId }, include: { table: { select: { label: true } }, items: true } });
  }

  private async findPublicTable(qrToken: string) {
    const table = await prisma.restaurantTable.findFirst({
      where: {
        qrToken,
        isActive: true,
        deletedAt: null,
        organization: {
          status: "ACTIVE",
          deletedAt: null,
          organizationServices: { some: { status: "ENABLED", deletedAt: null, service: { code: "TABLE_ORDERING", status: "ACTIVE", archivedAt: null } } },
        },
      },
      select: { id: true, organizationId: true, label: true },
    });
    if (!table) throw new AppError(404, "This table QR code is unavailable.", "RESTAURANT_TABLE_UNAVAILABLE");
    return table;
  }
}
