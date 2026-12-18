BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

UPDATE "Service"
SET "status" = 'ACTIVE', "archivedAt" = NULL, "updatedAt" = NOW()
WHERE "code" = 'TABLE_ORDERING' AND "status" = 'DRAFT';

COMMIT;
