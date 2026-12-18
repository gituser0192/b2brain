import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ find: vi.fn(), create: vi.fn(), update: vi.fn(), one: vi.fn() }));
vi.mock("../src/database/prisma.js", () => ({ prisma: { platformPromotion: { findMany: mocks.find, create: mocks.create, updateMany: mocks.update, findUniqueOrThrow: mocks.one } } }));
import { activePlatformPromotions, savePlatformPromotion } from "../src/modules/platform/platform-promotions.js";

const input = { title: "Business offer", sponsor: "Example business", description: "Special offer", linkUrl: null, isActive: true, startsAt: null, endsAt: null };
describe("platform promotions", () => {
  beforeEach(() => vi.resetAllMocks());
  it("creates a platform campaign attributed to the administrator", async () => {
    mocks.create.mockResolvedValue({ id: "campaign" });
    await savePlatformPromotion("admin", input);
    expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({ ...input, createdById: "admin", updatedById: "admin" }) });
  });
  it("rejects an unknown campaign on update", async () => {
    mocks.update.mockResolvedValue({ count: 0 });
    await expect(savePlatformPromotion("admin", input, "missing")).rejects.toMatchObject({ statusCode: 404 });
  });
  it("only selects active campaigns within the scheduled window", async () => {
    const now = new Date(); await activePlatformPromotions(now);
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ where: { isActive: true, OR: [{ targetCountry: null }],
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] } }));
  });
  it("matches every specified regional part without including global campaigns unless authorized", async () => {
    await activePlatformPromotions(new Date(), { restaurantCountry: "India", restaurantState: "Gujarat", restaurantCity: "Ahmedabad", restaurantArea: null }, false);
    const where = mocks.find.mock.calls[0]?.[0].where;
    expect(where.OR).toEqual([{ targetCountry: { equals: "India", mode: "insensitive" }, AND: [
      { OR: [{ targetState: null }, { targetState: { equals: "Gujarat", mode: "insensitive" } }] },
      { OR: [{ targetCity: null }, { targetCity: { equals: "Ahmedabad", mode: "insensitive" } }] },
      { OR: [{ targetArea: null }] },
    ] }]);
  });
});
