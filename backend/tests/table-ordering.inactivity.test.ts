import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn() }));
vi.mock("../src/database/prisma.js", () => ({
  prisma: { restaurantTableSession: { findFirst: mocks.find, updateMany: mocks.update } },
}));
import { TableOrderingService } from "../src/modules/restaurant-ordering/table-ordering.service.js";

describe("table session inactivity", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
    vi.resetAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it("rejects expired sessions without extending them", async () => {
    mocks.find.mockResolvedValue(null);
    await expect(new TableOrderingService().touchTableSession("table", "session"))
      .rejects.toMatchObject({ code: "RESTAURANT_TABLE_SESSION_INVALID" });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ expiresAt: { gt: new Date() }, table: expect.objectContaining({ qrToken: "table" }) }),
    }));
  });

  it("extends activity by five minutes without exceeding the hard limit", async () => {
    mocks.find.mockResolvedValue({ id: "id", createdAt: new Date(Date.now() - 60_000) });
    mocks.update.mockResolvedValue({ count: 1 });
    const service = new TableOrderingService();
    expect((await service.touchTableSession("table", "session")).expiresAt.getTime()).toBe(Date.now() + 300_000);
    mocks.find.mockResolvedValue({ id: "id", createdAt: new Date(Date.now() - 7_100_000) });
    expect((await service.touchTableSession("table", "session")).expiresAt.getTime()).toBe(Date.now() + 100_000);
  });
});
