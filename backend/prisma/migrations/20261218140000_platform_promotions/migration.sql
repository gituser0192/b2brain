ALTER TABLE "Organization" ADD COLUMN "allowPlatformRestaurantAds" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "PlatformPromotion" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "sponsor" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "linkUrl" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "createdById" UUID NOT NULL,
  "updatedById" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformPromotion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PlatformPromotion_isActive_startsAt_endsAt_idx" ON "PlatformPromotion"("isActive", "startsAt", "endsAt");
