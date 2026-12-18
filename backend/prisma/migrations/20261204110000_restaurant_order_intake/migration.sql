BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TYPE "RestaurantOrderStatus" AS ENUM (
    'AWAITING_PAYMENT',
    'CONFIRMED',
    'PREPARING',
    'READY',
    'SERVED',
    'CANCELLED'
);

CREATE UNIQUE INDEX "RestaurantTableSession_id_organizationId_tableId_key"
    ON "RestaurantTableSession"("id", "organizationId", "tableId");

CREATE TABLE "RestaurantOrder" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "status" "RestaurantOrderStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "currency" TEXT NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RestaurantOrder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RestaurantOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RestaurantOrder_tableId_organizationId_fkey" FOREIGN KEY ("tableId", "organizationId") REFERENCES "RestaurantTable"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RestaurantOrder_sessionId_organizationId_tableId_fkey" FOREIGN KEY ("sessionId", "organizationId", "tableId") REFERENCES "RestaurantTableSession"("id", "organizationId", "tableId") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RestaurantOrder_sessionId_key" ON "RestaurantOrder"("sessionId");
CREATE UNIQUE INDEX "RestaurantOrder_sessionId_organizationId_tableId_key" ON "RestaurantOrder"("sessionId", "organizationId", "tableId");
CREATE UNIQUE INDEX "RestaurantOrder_organizationId_orderNumber_key" ON "RestaurantOrder"("organizationId", "orderNumber");
CREATE UNIQUE INDEX "RestaurantOrder_id_organizationId_key" ON "RestaurantOrder"("id", "organizationId");
CREATE INDEX "RestaurantOrder_organizationId_status_createdAt_idx" ON "RestaurantOrder"("organizationId", "status", "createdAt");
CREATE INDEX "RestaurantOrder_organizationId_tableId_createdAt_idx" ON "RestaurantOrder"("organizationId", "tableId", "createdAt");

CREATE TABLE "RestaurantOrderItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "nameSnapshot" TEXT NOT NULL,
    "description" TEXT,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL,
    "lineTotal" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RestaurantOrderItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RestaurantOrderItem_orderId_organizationId_fkey" FOREIGN KEY ("orderId", "organizationId") REFERENCES "RestaurantOrder"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RestaurantOrderItem_organizationId_orderId_idx" ON "RestaurantOrderItem"("organizationId", "orderId");

COMMIT;
