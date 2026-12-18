import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ find: vi.fn(), count: vi.fn(), create: vi.fn(), query: vi.fn(), transaction: vi.fn() }));
vi.mock("../src/database/prisma.js", () => ({ prisma: { $transaction: mocks.transaction } }));

import { resolveRestaurantPlan } from "../src/modules/restaurant-ordering/restaurant-plans.js";
import { TableOrderingService } from "../src/modules/restaurant-ordering/table-ordering.service.js";

describe("restaurant plan limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation((run: (tx: unknown) => unknown) => run({
      $queryRaw: mocks.query,
      entitlement: { findFirst: mocks.find },
      restaurantTable: { count: mocks.count, create: mocks.create },
    }));
  });

  it("does not assign a tier to existing or invalid records", () => {
    expect(resolveRestaurantPlan(null)).toBeNull();
    expect(resolveRestaurantPlan({ tier: "toString" })).toBeNull();
    expect(resolveRestaurantPlan({ tier: "PREMIUM" })).toBe("PREMIUM");
  });

  it("blocks an eleventh Basic table", async () => {
    mocks.find.mockResolvedValue({ limits: { tier: "BASIC" } });
    mocks.count.mockResolvedValue(10);
    await expect(new TableOrderingService().createTable("org", "user", { label: "Table 11" }))
      .rejects.toMatchObject({ code: "RESTAURANT_TABLE_LIMIT" });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("allows Standard to add a table below its limit", async () => {
    mocks.find.mockResolvedValue({ limits: { tier: "STANDARD" } });
    mocks.count.mockResolvedValue(10);
    mocks.create.mockResolvedValue({ id: "table" });
    await expect(new TableOrderingService().createTable("org", "user", { label: "Table 11" })).resolves.toEqual({ id: "table" });
  });
});
