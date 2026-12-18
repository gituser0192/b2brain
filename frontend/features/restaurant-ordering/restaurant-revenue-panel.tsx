import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/auth-context";
import type { RestaurantRevenueSummary } from "@/features/dashboard/dashboard-types";
import { ApiError } from "@/services/api-client";
import { queryKeys } from "@/services/query-keys";

interface RevenueSeries {
  currency: string;
  daily: { date: string; revenue: number; orders: number }[];
  weekly: { week: string; revenue: number; orders: number }[];
  monthly: { month: string; revenue: number; orders: number }[];
  dishes: { name: string; quantity: number; revenue: number }[];
}
interface RevenueResponse { success: true; data: { timezone: string; summary: RestaurantRevenueSummary[]; series: RevenueSeries[] } }

const restaurantRevenueKey = (organizationId: string, membershipId: string) => [...queryKeys.organization(organizationId), "restaurant-revenue", membershipId] as const;
const money = (amount: number, currency: string) => new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);

export function RestaurantRevenueSummaryCard({ rows, onOpen }: { rows: RestaurantRevenueSummary[]; onOpen: () => void }) {
  const { session, authorizedRequest } = useAuth();
  const query = useQuery({ queryKey: [...restaurantRevenueKey(session?.organization.id ?? "signed-out", session?.membership.id ?? "signed-out"), "summary"],
    queryFn: async () => (await authorizedRequest<{ data: RestaurantRevenueSummary[] }>("/restaurant-ordering/revenue/summary")).data,
    initialData: rows, enabled: Boolean(session), refetchInterval: 15_000 });
  const current = query.data;
  return <section className="dashboard-card dashboard-work-summary"><header><div><p>Restaurant Premium</p><h3>Restaurant revenue</h3></div><button type="button" onClick={onOpen}>Open report →</button></header>
    {current.length ? current.map(row => <dl key={row.currency}><div><dt>Today’s collected revenue</dt><dd>{money(row.revenueToday, row.currency)}</dd></div><div><dt>Orders today</dt><dd>{row.ordersToday}</dd></div><div><dt>Unpaid balance · all orders</dt><dd>{money(row.outstanding, row.currency)}</dd></div></dl>) : <p>No restaurant orders yet.</p>}
    {query.error && <small role="status">Unable to refresh restaurant revenue.</small>}
    <small>Restaurant payments only; shown separately from Finance.</small>
  </section>;
}

function RevenueChart({ title, rows, currency }: { title: string; rows: { label: string; revenue: number; orders: number }[]; currency: string }) {
  const max = Math.max(1, ...rows.map(row => row.revenue));
  return <section className="restaurant-revenue-chart"><h4>{title}</h4><div className="restaurant-revenue-bars" role="list" aria-label={title}>
    {rows.map((row, index) => <div role="listitem" key={row.label} title={`${row.label}: ${money(row.revenue, currency)} · ${row.orders} paid orders`} aria-label={`${row.label}: ${money(row.revenue, currency)}, ${row.orders} paid orders`}>
      <span style={{ height: `${row.revenue / max * 100}%` }} />{(rows.length <= 12 || index % 5 === 0 || index === rows.length - 1) && <small>{row.label.length === 10 ? row.label.slice(5) : row.label}</small>}
    </div>)}
  </div></section>;
}

export function RestaurantRevenuePanel() {
  const { session, authorizedRequest } = useAuth();
  const query = useQuery({ queryKey: restaurantRevenueKey(session?.organization.id ?? "signed-out", session?.membership.id ?? "signed-out"),
    queryFn: async () => (await authorizedRequest<RevenueResponse>("/restaurant-ordering/revenue")).data,
    enabled: Boolean(session), refetchInterval: 60_000 });
  return <section className="restaurant-ordering-panel restaurant-revenue-panel"><header><div><p>Premium analytics</p><h3>Restaurant revenue</h3><small>Paid orders only · refreshes every minute</small></div><button type="button" onClick={() => void query.refetch()}>Refresh report</button></header>
    {query.isLoading && <p>Loading revenue…</p>}{query.error && <p role="alert">{query.error instanceof ApiError ? query.error.message : "Unable to load restaurant revenue."}</p>}
    {query.data && <><p>Reporting timezone: {query.data.timezone}. Unpaid balances are not revenue.</p>
      {!query.data.series.length && <p>No paid or outstanding orders yet.</p>}
      {query.data.series.map(series => { const row = query.data!.summary.find(item => item.currency === series.currency); const week = series.daily.slice(-7); const month = series.monthly.at(-1);
        return <article className="restaurant-revenue-currency" key={series.currency}><h4>{series.currency}</h4>
          <div className="restaurant-revenue-metrics">{[
            ["Today’s collected revenue", money(row?.revenueToday ?? 0, series.currency)], ["Orders today", String(row?.ordersToday ?? 0)],
            ["Paid today", String(row?.paidToday ?? 0)], ["Unpaid orders · all time", String(row?.unpaidOrders ?? 0)],
            ["Outstanding · all time", money(row?.outstanding ?? 0, series.currency)], ["Average paid order today", money(row?.paidToday ? row.revenueToday / row.paidToday : 0, series.currency)],
            ["Last 7 days collected", money(week.reduce((sum, day) => sum + day.revenue, 0), series.currency)], ["This month collected", money(month?.revenue ?? 0, series.currency)],
          ].map(([label, value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
          <RevenueChart title="Daily collected revenue · last 30 days" rows={series.daily.map(day => ({ ...day, label: day.date }))} currency={series.currency} />
          <RevenueChart title="Weekly collected revenue · last 12 weeks (weeks start Monday)" rows={series.weekly.map(week => ({ ...week, label: week.week }))} currency={series.currency} />
          <RevenueChart title="Monthly collected revenue · last 6 months" rows={series.monthly.map(month => ({ ...month, label: month.month }))} currency={series.currency} />
          <h4>Best-selling dishes · this month, paid orders</h4>{series.dishes.length ? <ul>{series.dishes.map(dish => <li key={dish.name}>{dish.name} · {dish.quantity} sold · {money(dish.revenue, series.currency)}</li>)}</ul> : <p>No paid dishes this month.</p>}
        </article>;
      })}
    </>}
  </section>;
}
