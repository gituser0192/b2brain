ALTER TABLE "Organization" ADD COLUMN "restaurantGeoEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "restaurantLatitude" DOUBLE PRECISION,
  ADD COLUMN "restaurantLongitude" DOUBLE PRECISION,
  ADD COLUMN "restaurantRadiusMeters" INTEGER NOT NULL DEFAULT 100;
