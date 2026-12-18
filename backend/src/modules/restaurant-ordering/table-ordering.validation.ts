import { z } from "zod";

const imageUrl = z.null().optional();
const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();

export const restaurantMenuItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: optionalText(1000),
  preparationDescription: optionalText(3000),
  ingredients: optionalText(2000),
  imageUrl,
  category: optionalText(80),
  price: z.number().finite().min(0).max(1_000_000),
  currency: z.string().trim().length(3).transform(value => value.toUpperCase()),
  isAvailable: z.boolean(),
  sortOrder: z.number().int().min(0).max(100_000),
}).strict();
export type RestaurantMenuItemInput = z.infer<typeof restaurantMenuItemSchema>;

export const restaurantImageUploadSchema = z.object({ rightsConfirmed: z.literal("true") }).strict();

export const restaurantTableSchema = z.object({ label: z.string().trim().min(1).max(80) }).strict();
export type RestaurantTableInput = z.infer<typeof restaurantTableSchema>;

export const restaurantTableUpdateSchema = z.object({ label: z.string().trim().min(1).max(80), isActive: z.boolean() }).strict();
export type RestaurantTableUpdateInput = z.infer<typeof restaurantTableUpdateSchema>;

export const restaurantQrTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const restaurantOrderSchema = z.object({
  sessionToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  customerName: z.string().trim().min(2, "Enter your name.").max(100),
  customerPhone: z.string().trim().max(30).transform(value => value.replace(/[\s().-]/g, "")).refine(value => /^\+?[1-9]\d{7,14}$/.test(value), "Enter a valid mobile number, including country code if applicable."),
  items: z.array(z.object({ menuItemId: z.string().uuid(), quantity: z.number().int().min(1).max(20) }).strict()).min(1).max(50)
    .refine(items => new Set(items.map(item => item.menuItemId)).size === items.length, "Each dish may appear only once; adjust its quantity instead."),
}).strict();
export type RestaurantOrderInput = z.infer<typeof restaurantOrderSchema>;

export const restaurantTableSessionTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const restaurantOrderNumberSchema = z.string().regex(/^TBL-\d{8}-[A-F0-9]{8}$/);

export const restaurantKitchenStatusSchema = z.object({ status: z.enum(["PREPARING", "READY", "SERVED", "CANCELLED"]) }).strict();
export type RestaurantKitchenStatusInput = z.infer<typeof restaurantKitchenStatusSchema>;
export const restaurantPaymentStatusSchema = z.object({ status: z.enum(["PAID", "UNPAID"]) }).strict();
export type RestaurantPaymentStatusInput = z.infer<typeof restaurantPaymentStatusSchema>;
