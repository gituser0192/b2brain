BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TABLE "RestaurantMenuItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "preparationDescription" TEXT,
    "ingredients" TEXT,
    "imageUrl" TEXT,
    "category" TEXT,
    "price" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "RestaurantMenuItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RestaurantMenuItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RestaurantMenuItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RestaurantMenuItem_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "RestaurantMenuItem_organizationId_isAvailable_deletedAt_sortOrder_idx" ON "RestaurantMenuItem"("organizationId", "isAvailable", "deletedAt", "sortOrder");
CREATE INDEX "RestaurantMenuItem_organizationId_category_deletedAt_idx" ON "RestaurantMenuItem"("organizationId", "category", "deletedAt");

CREATE TABLE "RestaurantTable" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "qrToken" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID NOT NULL,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "RestaurantTable_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RestaurantTable_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RestaurantTable_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RestaurantTable_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RestaurantTable_qrToken_key" ON "RestaurantTable"("qrToken");
CREATE UNIQUE INDEX "RestaurantTable_id_organizationId_key" ON "RestaurantTable"("id", "organizationId");
CREATE UNIQUE INDEX "RestaurantTable_organizationId_label_key" ON "RestaurantTable"("organizationId", "label");
CREATE INDEX "RestaurantTable_organizationId_isActive_deletedAt_idx" ON "RestaurantTable"("organizationId", "isActive", "deletedAt");

CREATE TABLE "RestaurantTableSession" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RestaurantTableSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RestaurantTableSession_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RestaurantTableSession_tableId_organizationId_fkey" FOREIGN KEY ("tableId", "organizationId") REFERENCES "RestaurantTable"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RestaurantTableSession_tokenHash_key" ON "RestaurantTableSession"("tokenHash");
CREATE INDEX "RestaurantTableSession_organizationId_tableId_expiresAt_idx" ON "RestaurantTableSession"("organizationId", "tableId", "expiresAt");
CREATE INDEX "RestaurantTableSession_organizationId_closedAt_expiresAt_idx" ON "RestaurantTableSession"("organizationId", "closedAt", "expiresAt");

COMMIT;
