import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { AppError } from "../../shared/errors/app-error.js";

const statuses = ["CONFIRMED", "PREPARING", "READY", "SERVED"] as const;
const pageSize = 25;

async function timezoneFor(organizationId: string) {
  return (await prisma.organization.findFirstOrThrow({ where: { id: organizationId, deletedAt: null }, select: { timezone: true } })).timezone;
}

// Match by the submitted phone, not a verified identity. Never use this for public lookup.
export async function restaurantCustomerHistory(organizationId: string, search: string, page: number) {
  const timezone = await timezoneFor(organizationId);
  const phoneSearch = /^[+\d\s().-]+$/.test(search) ? search.replace(/[\s().-]/g, "") : "";
  const rows = await prisma.$queryRaw<{ id: string; name: string | null; phone: string; orders: bigint; visits: bigint; lastOrder: Date }[]>(Prisma.sql`
    SELECT (array_agg(id ORDER BY "createdAt" DESC, id DESC))[1] AS id,
      (array_agg("customerName" ORDER BY "createdAt" DESC, id DESC))[1] AS name,
      "customerPhone" AS phone, count(*) AS orders,
      count(DISTINCT (timezone(${timezone}, timezone('UTC', "createdAt")))::date) AS visits,
      max("createdAt") AS "lastOrder"
    FROM "RestaurantOrder"
    WHERE "organizationId" = ${organizationId}::uuid AND "customerPhone" IS NOT NULL
      AND status::text IN (${Prisma.join([...statuses])})
    GROUP BY "customerPhone"
    HAVING ${search} = '' OR bool_or(strpos(lower(coalesce("customerName", '')), lower(${search})) > 0 OR (${phoneSearch} <> '' AND strpos("customerPhone", ${phoneSearch}) > 0))
    ORDER BY max("createdAt") DESC, "customerPhone" ASC
    LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
  `);
  const visible = rows.slice(0, pageSize);
  const totals = visible.length ? await prisma.restaurantOrder.groupBy({ by: ["customerPhone", "currency"],
    where: { organizationId, customerPhone: { in: visible.map(row => row.phone) }, status: { in: [...statuses] }, paidAt: { not: null } }, _sum: { total: true } }) : [];
  return { page, hasNext: rows.length > pageSize, customers: visible.map(row => ({ ...row, orders: Number(row.orders), visits: Number(row.visits),
    spending: totals.filter(total => total.customerPhone === row.phone).map(total => ({ currency: total.currency, amount: total._sum.total?.toString() ?? "0" })) })) };
}

export async function restaurantCustomerOrders(organizationId: string, orderId: string) {
  const anchor = await prisma.restaurantOrder.findFirst({ where: { id: orderId, organizationId }, select: { customerPhone: true } });
  if (!anchor?.customerPhone) throw new AppError(404, "Customer history not found.", "RESTAURANT_CUSTOMER_NOT_FOUND");
  const where = { organizationId, customerPhone: anchor.customerPhone, status: { in: [...statuses] } };
  const [orders, count] = await Promise.all([
    prisma.restaurantOrder.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50,
      select: { id: true, orderNumber: true, customerName: true, createdAt: true, status: true, currency: true, total: true, paidAt: true,
        table: { select: { label: true } }, items: { select: { nameSnapshot: true, quantity: true } } } }),
    prisma.restaurantOrder.count({ where }),
  ]);
  return { orders, count };
}
