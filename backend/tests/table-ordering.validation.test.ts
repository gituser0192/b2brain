import { describe, expect, it } from "vitest";
import { staffRestaurantOrderSchema } from "../src/modules/restaurant-ordering/table-ordering.validation.js";
import { restaurantImageUploadSchema, restaurantKitchenStatusSchema, restaurantMenuItemSchema, restaurantOrderNumberSchema, restaurantOrderSchema, restaurantQrTokenSchema, restaurantTableSchema, restaurantTableSessionTokenSchema } from "../src/modules/restaurant-ordering/table-ordering.validation.js";

const menuItem = {
  name: "Paneer Tikka",
  description: "Grilled cottage cheese.",
  preparationDescription: "Marinated with spices and grilled in a tandoor.",
  ingredients: "Paneer, yogurt, spices.",
  imageUrl: null,
  category: "Starters",
  price: 240,
  currency: "inr",
  isAvailable: true,
  sortOrder: 0,
};

describe("restaurant table ordering validation", () => {
  it("validates staff orders without accepting payment or tenant overrides", () => {
    const order = { tableId: "00000000-0000-4000-8000-000000000001", requestId: "00000000-0000-4000-8000-000000000002", customerName: "Test Customer", customerPhone: "+91 98765 43210", items: [{ menuItemId: "00000000-0000-4000-8000-000000000003", quantity: 2 }] };
    expect(staffRestaurantOrderSchema.parse(order).customerPhone).toBe("+919876543210");
    expect(staffRestaurantOrderSchema.safeParse({ ...order, status: "PAID" }).success).toBe(false);
    expect(staffRestaurantOrderSchema.safeParse({ ...order, organizationId: "other" }).success).toBe(false);
    expect(staffRestaurantOrderSchema.safeParse({ ...order, customerPhone: "123" }).success).toBe(false);
  });
  it("accepts dish details and normalizes currency", () => {
    expect(restaurantMenuItemSchema.parse(menuItem).currency).toBe("INR");
  });

  it("accepts uploaded-image state but rejects caller-supplied public image URLs and tenant fields", () => {
    expect(restaurantMenuItemSchema.safeParse({ ...menuItem, imageUrl: "https://images.example.test/item.jpg" }).success).toBe(false);
    expect(restaurantMenuItemSchema.safeParse({ ...menuItem, imageUrl: null }).success).toBe(true);
    expect(restaurantMenuItemSchema.safeParse({ ...menuItem, organizationId: "other-tenant" }).success).toBe(false);
  });

  it("requires the image-rights confirmation for photo uploads", () => {
    expect(restaurantImageUploadSchema.safeParse({ rightsConfirmed: "true" }).success).toBe(true);
    expect(restaurantImageUploadSchema.safeParse({ rightsConfirmed: "false" }).success).toBe(false);
    expect(restaurantImageUploadSchema.safeParse({ rightsConfirmed: "true", organizationId: "other-tenant" }).success).toBe(false);
  });

  it("accepts only unguessable-format permanent QR identifiers", () => {
    expect(restaurantQrTokenSchema.safeParse("A".repeat(43)).success).toBe(true);
    expect(restaurantQrTokenSchema.safeParse("table-1").success).toBe(false);
  });

  it("trims table labels and rejects empty labels", () => {
    expect(restaurantTableSchema.parse({ label: "  Table 1  " }).label).toBe("Table 1");
    expect(restaurantTableSchema.safeParse({ label: "   " }).success).toBe(false);
  });

  it("accepts a fresh-session order with bounded integer quantities", () => {
    const order = { sessionToken: "S".repeat(43), customerName: "Test Customer", customerPhone: "+91 98765 43210", items: [{ menuItemId: "00000000-0000-4000-8000-000000000001", quantity: 2 }] };
    expect(restaurantOrderSchema.parse(order).customerPhone).toBe("+919876543210");
    expect(restaurantOrderSchema.safeParse({ ...order, customerName: " " }).success).toBe(false);
    expect(restaurantOrderSchema.safeParse({ ...order, customerPhone: "123" }).success).toBe(false);
    expect(restaurantOrderSchema.safeParse({ ...order, customerPhone: undefined }).success).toBe(false);
    expect(restaurantOrderSchema.safeParse({ sessionToken: "S".repeat(43), items: [{ menuItemId: "00000000-0000-4000-8000-000000000001", quantity: 21 }] }).success).toBe(false);
    expect(restaurantOrderSchema.safeParse({ sessionToken: "S".repeat(43), items: [{ menuItemId: "00000000-0000-4000-8000-000000000001", quantity: 1 }], status: "PAID", paidAt: new Date().toISOString() }).success).toBe(false);
  });

  it("rejects duplicate item lines and unverified payment status transitions", () => {
    const line = { menuItemId: "00000000-0000-4000-8000-000000000001", quantity: 1 };
    expect(restaurantOrderSchema.safeParse({ sessionToken: "S".repeat(43), items: [line, line] }).success).toBe(false);
    expect(restaurantKitchenStatusSchema.safeParse({ status: "CONFIRMED" }).success).toBe(false);
    expect(restaurantKitchenStatusSchema.safeParse({ status: "PAID" }).success).toBe(false);
    expect(restaurantKitchenStatusSchema.safeParse({ status: "CANCELLED" }).success).toBe(true);
  });

  it("does not accept diner identity or payment claims from the public guest order", () => {
    const order = { sessionToken: "S".repeat(43), items: [{ menuItemId: "00000000-0000-4000-8000-000000000001", quantity: 1 }] };
    expect(restaurantOrderSchema.safeParse({ ...order, customerId: "00000000-0000-4000-8000-000000000002" }).success).toBe(false);
    expect(restaurantOrderSchema.safeParse({ ...order, paymentStatus: "PAID" }).success).toBe(false);
  });

  it("requires an opaque table session token and a generated-format order number for status checks", () => {
    expect(restaurantTableSessionTokenSchema.safeParse("S".repeat(43)).success).toBe(true);
    expect(restaurantTableSessionTokenSchema.safeParse("short").success).toBe(false);
    expect(restaurantOrderNumberSchema.safeParse("TBL-20261212-A1B2C3D4").success).toBe(true);
    expect(restaurantOrderNumberSchema.safeParse("invoice-1").success).toBe(false);
  });
});
