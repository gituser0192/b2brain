import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ groupBy: vi.fn(), findMany: vi.fn() }));
vi.mock("../src/database/prisma.js", () => ({ prisma: { restaurantOrder: mocks } }));
import { restaurantRevenueDays, restaurantRevenueDetails, restaurantRevenueSummary } from "../src/modules/restaurant-ordering/restaurant-revenue.js";

describe("restaurant revenue", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.groupBy.mockResolvedValue([]); mocks.findMany.mockResolvedValue([]); });

  it("uses the restaurant timezone for today, including across DST", () => {
    const days = restaurantRevenueDays(new Date("2026-03-08T16:00:00Z"), "America/New_York");
    expect(days.today).toBe("2026-03-08");
    expect(days.start.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(days.end.toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect(days.days).toHaveLength(30);
  });

  it("scopes paid and outstanding queries to the organization and excludes cancelled orders", async () => {
    mocks.groupBy.mockResolvedValueOnce([{ currency: "INR", _count: { _all: 3 } }])
      .mockResolvedValueOnce([{ currency: "INR", _count: { _all: 2 }, _sum: { total: 450 } }])
      .mockResolvedValueOnce([{ currency: "INR", _count: { _all: 1 }, _sum: { total: 100 } }]);
    const summary = await restaurantRevenueSummary("org-a", "Asia/Kolkata", new Date("2026-12-18T20:00:00Z"));
    expect(summary).toEqual([{ currency: "INR", ordersToday: 3, paidToday: 2, revenueToday: 450, unpaidOrders: 1, outstanding: 100 }]);
    for (const [query] of mocks.groupBy.mock.calls) {
      expect(query.where.organizationId).toBe("org-a");
      expect(query.where.status.in).not.toContain("CANCELLED");
    }
    expect(mocks.groupBy.mock.calls[1]![0].where.paidAt.gte.toISOString()).toBe("2026-12-18T18:30:00.000Z");
    expect(mocks.groupBy.mock.calls[2]![0].where.paidAt).toBeNull();
  });

  it("builds separate currency series from paid orders and ranks dishes", async () => {
    mocks.findMany.mockResolvedValue([{ paidAt: new Date("2026-12-18T10:00:00Z"), currency: "INR", total: 300,
      items: [{ nameSnapshot: "Paneer", quantity: 2, lineTotal: 200 }, { nameSnapshot: "Rice", quantity: 1, lineTotal: 100 }] }]);
    const result = await restaurantRevenueDetails("org-a", "Asia/Kolkata", new Date("2026-12-18T12:00:00Z"));
    expect(result.series[0]?.daily.at(-1)).toMatchObject({ date: "2026-12-18", revenue: 300, orders: 1 });
    expect(result.series[0]?.monthly.at(-1)).toMatchObject({ month: "2026-12", revenue: 300 });
    expect(result.series[0]?.dishes[0]).toEqual({ name: "Paneer", quantity: 2, revenue: 200 });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: "org-a", paidAt: expect.any(Object) }) }));
  });
});
