BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

ALTER TABLE "RestaurantMenuItem" ADD COLUMN "imageKey" TEXT;

COMMIT;
