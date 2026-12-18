CREATE TABLE "RestaurantOffer" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "sponsor" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "linkUrl" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RestaurantOffer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RestaurantOffer_organizationId_isActive_startsAt_endsAt_idx" ON "RestaurantOffer"("organizationId", "isActive", "startsAt", "endsAt");
ALTER TABLE "RestaurantOffer" ADD CONSTRAINT "RestaurantOffer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
