BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

INSERT INTO "Service" (
    "id",
    "code",
    "name",
    "description",
    "status",
    "iconKey",
    "routePath",
    "sortOrder",
    "createdAt",
    "updatedAt"
)
VALUES (
    gen_random_uuid(),
    'TABLE_ORDERING',
    'Restaurant Table Ordering',
    'Dine-in ordering from permanent table QR codes, with restaurant-managed menus and unpaid orders.',
    'DRAFT',
    'Q',
    NULL,
    27,
    NOW(),
    NOW()
)
ON CONFLICT ("code") DO NOTHING;

COMMIT;
