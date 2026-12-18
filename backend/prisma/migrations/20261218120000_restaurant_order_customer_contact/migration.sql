-- Existing orders have no customer contact details.
ALTER TABLE "RestaurantOrder" ADD COLUMN "customerName" TEXT, ADD COLUMN "customerPhone" TEXT;
