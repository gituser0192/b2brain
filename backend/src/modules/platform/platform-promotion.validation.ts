import { z } from "zod";
import { restaurantOfferSchema } from "../restaurant-ordering/table-ordering.validation.js";

const locationPart = z.string().trim().min(1).max(100).nullable();
export const platformPromotionSchema = restaurantOfferSchema.innerType().extend({
  targetCountry: locationPart, targetState: locationPart, targetCity: locationPart, targetArea: locationPart,
}).strict().refine(v => !v.startsAt || !v.endsAt || new Date(v.startsAt) < new Date(v.endsAt), "End must be after start.")
  .refine(v => (!v.targetState || !!v.targetCountry) && (!v.targetCity || !!v.targetState) && (!v.targetArea || !!v.targetCity), "Select the full location hierarchy.");
export type PlatformPromotionInput = z.infer<typeof platformPromotionSchema>;
