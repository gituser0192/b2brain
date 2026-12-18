import { beforeEach, describe, expect, it, vi } from "vitest";
import { restaurantOfferSchema } from "../src/modules/restaurant-ordering/table-ordering.validation.js";

const mocks = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), create: vi.fn(), audit: vi.fn(), transaction: vi.fn() }));
vi.mock("../src/database/prisma.js", () => ({ prisma: { restaurantOffer: { findMany: mocks.find }, $transaction: mocks.transaction } }));
import { publicRestaurantOffers, saveRestaurantOffer } from "../src/modules/restaurant-ordering/restaurant-offers.js";

const offer = { title: "Lunch offer", sponsor: "Restaurant", description: "Lunch special", linkUrl: null, isActive: false, startsAt: null, endsAt: null };
describe("restaurant offers", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.transaction.mockImplementation((run: (tx: unknown) => unknown) => run({ restaurantOffer: { updateMany: mocks.update, create: mocks.create }, auditEvent: { create: mocks.audit } }));
  });
  it("requires HTTPS links, valid time windows and trusted fields", () => {
    expect(restaurantOfferSchema.safeParse(offer).success).toBe(true);
    expect(restaurantOfferSchema.safeParse({ ...offer, linkUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(restaurantOfferSchema.safeParse({ ...offer, linkUrl: "http://example.com" }).success).toBe(false);
    expect(restaurantOfferSchema.safeParse({ ...offer, startsAt: "2026-12-20T00:00:00Z", endsAt: "2026-12-19T00:00:00Z" }).success).toBe(false);
    expect(restaurantOfferSchema.safeParse({ ...offer, organizationId: "other" }).success).toBe(false);
  });
  it("only queries active offers inside their window for the selected restaurant", async () => {
    const now = new Date(); await publicRestaurantOffers("org-a", now);
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: "org-a", isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] } }));
  });
  it("rejects cross-tenant updates without writing an audit event", async () => {
    mocks.update.mockResolvedValue({ count: 0 });
    await expect(saveRestaurantOffer("org-a", "user-a", offer, "offer-b")).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "offer-b", organizationId: "org-a" } }));
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("audits owner-created offers", async () => {
    mocks.create.mockResolvedValue({ id: "offer-a", isActive: false });
    await saveRestaurantOffer("org-a", "user-a", offer);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organizationId: "org-a", actorUserId: "user-a", sourceId: "offer-a" }) }));
  });
});
