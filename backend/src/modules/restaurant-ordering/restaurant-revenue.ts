import { prisma } from "../../database/prisma.js";
import { dashboardMonths, zonedDateToUtc } from "../dashboard/dashboard-period.js";

const activeStatuses = ["CONFIRMED", "PREPARING", "READY", "SERVED"] as const;

function localDate(date: Date, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftedDay(key: string, offset: number, timezone: string) {
  const [year, month, day] = key.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1, day! + offset));
  return { key: shifted.toISOString().slice(0, 10), start: zonedDateToUtc(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate(), timezone) };
}

export function restaurantRevenueDays(now: Date, timezone: string) {
  const today = localDate(now, timezone);
  return { today, start: shiftedDay(today, 0, timezone).start, end: shiftedDay(today, 1, timezone).start,
    days: Array.from({ length: 30 }, (_, i) => shiftedDay(today, i - 29, timezone)) };
}

export async function restaurantRevenueSummary(organizationId: string, timezone: string, now = new Date()) {
  const { start, end } = restaurantRevenueDays(now, timezone);
  const base = { organizationId, status: { in: [...activeStatuses] } };
  const [ordersToday, paidToday, outstanding] = await Promise.all([
    prisma.restaurantOrder.groupBy({ by: ["currency"], where: { ...base, createdAt: { gte: start, lt: end } }, _count: { _all: true } }),
    prisma.restaurantOrder.groupBy({ by: ["currency"], where: { ...base, paidAt: { gte: start, lt: end } }, _count: { _all: true }, _sum: { total: true } }),
    prisma.restaurantOrder.groupBy({ by: ["currency"], where: { ...base, paidAt: null }, _count: { _all: true }, _sum: { total: true } }),
  ]);
  const currencies = new Set([...ordersToday, ...paidToday, ...outstanding].map(row => row.currency));
  return [...currencies].sort().map(currency => {
    const paid = paidToday.find(row => row.currency === currency), unpaid = outstanding.find(row => row.currency === currency);
    return { currency, ordersToday: ordersToday.find(row => row.currency === currency)?._count._all ?? 0,
      paidToday: paid?._count._all ?? 0, revenueToday: Number(paid?._sum.total ?? 0),
      unpaidOrders: unpaid?._count._all ?? 0, outstanding: Number(unpaid?._sum.total ?? 0) };
  });
}

export async function restaurantRevenueDetails(organizationId: string, timezone: string, now = new Date()) {
  const { days, today } = restaurantRevenueDays(now, timezone);
  const months = dashboardMonths(now, timezone);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const weekStart = shiftedDay(today, -((weekday + 6) % 7), timezone).key;
  const weeks = Array.from({ length: 12 }, (_, i) => ({ week: shiftedDay(weekStart, (i - 11) * 7, timezone).key, revenue: 0, orders: 0 }));
  const [summary, orders] = await Promise.all([
    restaurantRevenueSummary(organizationId, timezone, now),
    prisma.restaurantOrder.findMany({ where: { organizationId, status: { in: [...activeStatuses] }, paidAt: { gte: months.historyStart, lt: months.currentEnd } },
      select: { paidAt: true, currency: true, total: true, items: { select: { nameSnapshot: true, quantity: true, lineTotal: true } } } }),
  ]);
  const currencies = [...new Set([...summary.map(row => row.currency), ...orders.map(row => row.currency)])].sort();
  return { timezone, summary, series: currencies.map(currency => {
    const paid = orders.filter(order => order.currency === currency && order.paidAt);
    const daily = new Map(days.map(day => [day.key, { date: day.key, revenue: 0, orders: 0 }]));
    const weekly = weeks.map(week => ({ ...week }));
    const monthly = months.boundaries.slice(0, -1).map((start, index) => ({ start, end: months.boundaries[index + 1]!, revenue: 0, orders: 0 }));
    const dishes = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const order of paid) {
      const date = localDate(order.paidAt!, timezone), amount = Number(order.total);
      const day = daily.get(date); if (day) { day.revenue += amount; day.orders++; }
      const week = weekly.filter(row => date >= row.week).at(-1);
      if (week) { week.revenue += amount; week.orders++; }
      const month = monthly.find(row => order.paidAt! >= row.start && order.paidAt! < row.end);
      if (month) { month.revenue += amount; month.orders++; }
      if (date.slice(0, 7) === today.slice(0, 7)) for (const item of order.items) {
        const dish = dishes.get(item.nameSnapshot) ?? { name: item.nameSnapshot, quantity: 0, revenue: 0 };
        dish.quantity += item.quantity; dish.revenue += Number(item.lineTotal); dishes.set(item.nameSnapshot, dish);
      }
    }
    return { currency, daily: [...daily.values()], weekly, monthly: monthly.map(row => ({ month: localDate(row.start, timezone).slice(0, 7), revenue: row.revenue, orders: row.orders })),
      dishes: [...dishes.values()].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 10) };
  }) };
}
