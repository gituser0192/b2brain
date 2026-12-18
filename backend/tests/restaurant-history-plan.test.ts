import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";

const mocks = vi.hoisted(() => ({ plan: vi.fn(), search: vi.fn(), orders: vi.fn(), owner: true }));
vi.mock("../src/modules/restaurant-ordering/restaurant-plans.js", () => ({ getRestaurantPlan: mocks.plan }));
vi.mock("../src/modules/restaurant-ordering/restaurant-customer-history.js", () => ({
  restaurantCustomerHistory: mocks.search, restaurantCustomerOrders: mocks.orders,
}));
vi.mock("../src/middleware/auth.js", () => ({
  requireAuth: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.auth = { organizationId: "org-1" } as NonNullable<express.Request["auth"]>; next();
  },
  requireActiveContext: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireEnabledService: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requirePermission: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireOrganizationOwner: (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!mocks.owner) { res.sendStatus(403); return; } next();
  },
}));
import { tableOrderingRouter } from "../src/modules/restaurant-ordering/table-ordering.routes.js";

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json(), tableOrderingRouter);
  app.use((err: { statusCode?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.statusCode ?? 500).json({ error: true });
  });
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test address");
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(() => server?.close());
beforeEach(() => { vi.clearAllMocks(); mocks.owner = true; mocks.search.mockResolvedValue({ customers: [] }); mocks.orders.mockResolvedValue({ orders: [] }); });

describe("customer history plan access", () => {
  const paths = ["/customers/search", "/customers/00000000-0000-4000-8000-000000000001"];
  const request = (path: string) => fetch(base + path, path.endsWith("search")
    ? { method: "POST", headers: { "content-type": "application/json" }, body: "{}" } : {});
  it.each(["BASIC", "STANDARD", null])("blocks both endpoints for %s", async tier => {
    mocks.plan.mockResolvedValue({ tier });
    for (const path of paths) expect((await request(path)).status).toBe(403);
    expect(mocks.search).not.toHaveBeenCalled(); expect(mocks.orders).not.toHaveBeenCalled();
  });
  it("allows Premium owners", async () => {
    mocks.plan.mockResolvedValue({ tier: "PREMIUM" });
    for (const path of paths) expect((await request(path)).status).toBe(200);
    expect(mocks.plan).toHaveBeenCalledWith("org-1");
  });
  it("blocks non-owners even on Premium", async () => {
    mocks.owner = false; mocks.plan.mockResolvedValue({ tier: "PREMIUM" });
    for (const path of paths) expect((await request(path)).status).toBe(403);
    expect(mocks.search).not.toHaveBeenCalled(); expect(mocks.orders).not.toHaveBeenCalled();
  });
});
