import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ current: vi.fn(), updated: vi.fn(), update: vi.fn(), audit: vi.fn(), transaction: vi.fn() }));

vi.mock("../src/database/prisma.js", () => ({
  prisma: {
    restaurantOrder: { findFirst: mocks.current, findFirstOrThrow: mocks.updated },
    $transaction: mocks.transaction,
  },
}));

import { TableOrderingService } from "../src/modules/restaurant-ordering/table-ordering.service.js";

describe("restaurant kitchen cancellation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation((run: (transaction: unknown) => unknown) => Promise.resolve(run({
      restaurantOrder: { updateMany: mocks.update, findFirst: mocks.current },
      auditEvent: { create: mocks.audit },
    })));
  });

  it("cancels a confirmed order and records the audit event", async () => {
    mocks.current.mockResolvedValue({ status: "CONFIRMED", orderNumber: "TBL-20261218-A1B2C3D4" });
    mocks.update.mockResolvedValue({ count: 1 });
    mocks.audit.mockResolvedValue({});
    mocks.updated.mockResolvedValue({ id: "order-1", status: "CANCELLED" });

    const result = await new TableOrderingService().updateKitchenStatus("org-1", "user-1", "order-1", { status: "CANCELLED" });

    expect(result.status).toBe("CANCELLED");
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "order-1", organizationId: "org-1", status: "CONFIRMED", paidAt: null }, data: { status: "CANCELLED" } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      actorUserId: "user-1",
      actionCode: "KITCHEN_ORDER_CANCELLED",
      sourceId: "order-1",
      metadata: { from: "CONFIRMED", to: "CANCELLED" },
    }) }));
  });

  it("does not cancel an order after preparation has started", async () => {
    mocks.current.mockResolvedValue({ status: "PREPARING", orderNumber: "TBL-20261218-A1B2C3D4" });

    await expect(new TableOrderingService().updateKitchenStatus("org-1", "user-1", "order-1", { status: "CANCELLED" }))
      .rejects.toMatchObject({ statusCode: 409, code: "RESTAURANT_ORDER_INVALID_TRANSITION" });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("rejects a stale cancellation if the order changes before the update", async () => {
    mocks.current.mockResolvedValue({ status: "CONFIRMED", orderNumber: "TBL-20261218-A1B2C3D4" });
    mocks.update.mockResolvedValue({ count: 0 });

    await expect(new TableOrderingService().updateKitchenStatus("org-1", "user-1", "order-1", { status: "CANCELLED" }))
      .rejects.toMatchObject({ statusCode: 409, code: "RESTAURANT_ORDER_CONFLICT" });
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});

describe("restaurant payment status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation((run: (transaction: unknown) => unknown) => Promise.resolve(run({
      restaurantOrder: { findFirst: mocks.current, updateMany: mocks.update },
      auditEvent: { create: mocks.audit },
    })));
  });

  it("marks an order paid within its organization and audits the change", async () => {
    mocks.current.mockResolvedValue({ status: "SERVED", paidAt: null, orderNumber: "TBL-20261218-A1B2C3D4" });
    mocks.update.mockResolvedValue({ count: 1 });
    const result = await new TableOrderingService().updatePaymentStatus("org-1", "user-1", "order-1", { status: "PAID" });
    expect(result.paidAt).toBeInstanceOf(Date);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "order-1", organizationId: "org-1", status: "SERVED", paidAt: null }, data: { paidAt: result.paidAt } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ actionCode: "TABLE_ORDER_PAYMENT_STATUS_UPDATED", actorUserId: "user-1" }) }));
  });

  it("rejects cancelled orders and ignores repeated status updates", async () => {
    mocks.current.mockResolvedValueOnce({ status: "CANCELLED", paidAt: null });
    await expect(new TableOrderingService().updatePaymentStatus("org-1", "user-1", "order-1", { status: "PAID" })).rejects.toMatchObject({ statusCode: 409 });
    mocks.current.mockResolvedValueOnce({ status: "CONFIRMED", paidAt: null });
    await expect(new TableOrderingService().updatePaymentStatus("org-1", "user-1", "order-1", { status: "UNPAID" })).resolves.toEqual({ id: "order-1", paidAt: null });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("can correct a paid status to unpaid", async () => {
    const paidAt = new Date("2026-12-18T12:00:00Z");
    mocks.current.mockResolvedValue({ status: "CONFIRMED", paidAt, orderNumber: "TBL-20261218-A1B2C3D4" });
    mocks.update.mockResolvedValue({ count: 1 });
    await expect(new TableOrderingService().updatePaymentStatus("org-1", "user-1", "order-1", { status: "UNPAID" })).resolves.toEqual({ id: "order-1", paidAt: null });
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "order-1", organizationId: "org-1", status: "CONFIRMED", paidAt }, data: { paidAt: null } });
  });
});
