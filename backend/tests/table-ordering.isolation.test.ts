import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  duplicateOrder: vi.fn(),
  session: vi.fn(),
  publicOrder: vi.fn(),
}));

vi.mock("../src/database/prisma.js", () => ({
  prisma: {
    $transaction: mocks.transaction,
    restaurantOrder: { findFirst: mocks.publicOrder },
  },
}));

import { TableOrderingService } from "../src/modules/restaurant-ordering/table-ordering.service.js";

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

describe("restaurant table order isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.duplicateOrder.mockResolvedValue(null);
    mocks.session.mockResolvedValue(null);
    mocks.publicOrder.mockResolvedValue(null);
    mocks.transaction.mockImplementation((run: (transaction: unknown) => unknown) => Promise.resolve(run({
      restaurantOrder: { findFirst: mocks.duplicateOrder },
      restaurantTableSession: { findFirst: mocks.session },
    })));
  });

  it("requires the scanned table QR when submitting an order", async () => {
    const qrToken = "B".repeat(43);
    const sessionToken = "S".repeat(43);

    await expect(new TableOrderingService().createOrder(qrToken, {
      sessionToken,
      customerName: "Test Customer",
      customerPhone: "+919876543210",
      items: [{ menuItemId: "00000000-0000-4000-8000-000000000001", quantity: 1 }],
    })).rejects.toMatchObject({ code: "RESTAURANT_TABLE_SESSION_INVALID" });

    expect(mocks.session).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tokenHash: tokenHash(sessionToken),
        table: expect.objectContaining({ qrToken }),
      }),
    }));
  });

  it("requires both the table QR and scan session to view order status", async () => {
    const qrToken = "B".repeat(43);
    const sessionToken = "S".repeat(43);

    await expect(new TableOrderingService().publicOrderStatus(qrToken, "TBL-20261218-A1B2C3D4", sessionToken))
      .rejects.toMatchObject({ statusCode: 404, code: "RESTAURANT_ORDER_NOT_FOUND" });

    expect(mocks.publicOrder).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        orderNumber: "TBL-20261218-A1B2C3D4",
        session: { tokenHash: tokenHash(sessionToken), table: { qrToken } },
      },
    }));
  });
});
