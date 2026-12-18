"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";

interface Customer { id: string; name: string | null; phone: string; orders: number; visits: number; lastOrder: string; spending: { currency: string; amount: string }[] }
interface HistoryPage { customers: Customer[]; page: number; hasNext: boolean }
interface Order { id: string; orderNumber: string; customerName: string | null; createdAt: string; status: string; currency: string; total: string; paidAt: string | null; table: { label: string }; items: { nameSnapshot: string; quantity: number }[] }
interface Response<T> { success: true; data: T }
const money = (amount: string, currency: string) => new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(amount));
const errorText = (reason: unknown) => reason instanceof ApiError ? reason.message : "Unable to load customer history.";

export function RestaurantCustomerHistory() {
  const { authorizedRequest } = useAuth();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<HistoryPage | null>(null);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [details, setDetails] = useState<{ orders: Order[]; count: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<Response<HistoryPage>>("/restaurant-ordering/customers/search", { method: "POST", body: JSON.stringify({ search, page }) })
      .then(response => { if (!cancelled) setResult(response.data); }).catch(reason => { if (!cancelled) setError(errorText(reason)); });
    return () => { cancelled = true; };
  }, [authorizedRequest, search, page]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    void authorizedRequest<Response<{ orders: Order[]; count: number }>>(`/restaurant-ordering/customers/${encodeURIComponent(selected.id)}`)
      .then(response => { if (!cancelled) setDetails(response.data); }).catch(reason => { if (!cancelled) setError(errorText(reason)); });
    return () => { cancelled = true; };
  }, [authorizedRequest, selected]);

  function changePage(next: number) { setResult(null); setSelected(null); setDetails(null); setError(""); setPage(next); }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (input.trim() === search && page === 1) return;
    setResult(null); setSelected(null); setDetails(null); setError(""); setSearch(input.trim()); setPage(1);
  }
  return <div className="restaurant-customer-history">
    <p>Private to this restaurant. Orders are grouped by the phone entered at checkout; a matching number is not verified identity. Visits count distinct order dates. Spending includes only orders marked paid.</p>
    <form onSubmit={submit}><label>Search name or phone<input value={input} maxLength={100} onChange={event => setInput(event.target.value)} /></label><button type="submit">Search</button></form>
    {error && <p role="alert">{error}</p>}
    {!result && !error && <p>Loading customers…</p>}
    {result && <>{result.customers.length === 0 && <p>No matching customer orders yet.</p>}
      <div className="restaurant-customer-list">{result.customers.map(customer => <article key={customer.id}>
        <div><strong>{customer.name || "Unnamed customer"}</strong><span>{customer.phone}</span><small>{customer.visits} visit days · {customer.orders} orders · Last order {new Date(customer.lastOrder).toLocaleDateString()}</small>
          <small>Paid: {customer.spending.length ? customer.spending.map(row => money(row.amount, row.currency)).join(" · ") : "None recorded"}</small></div>
        <button type="button" onClick={() => { setDetails(null); setError(""); setSelected(customer); }}>View orders</button>
      </article>)}</div>
      <footer><button type="button" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button><span>Page {page}</span><button type="button" disabled={!result.hasNext} onClick={() => changePage(page + 1)}>Next</button></footer>
    </>}
    {selected && <section className="restaurant-customer-detail"><header><h4>{selected.name || "Customer"} · Order history</h4><button type="button" onClick={() => { setSelected(null); setDetails(null); }}>Close</button></header>
      {!details && !error && <p>Loading orders…</p>}
      {details && <><p>Showing {details.orders.length} of {details.count} orders, newest first.</p>{details.orders.map(order => <article key={order.id}>
        <strong>{order.orderNumber} · {order.table.label}</strong><small>{new Date(order.createdAt).toLocaleString()} · {order.status} · {order.paidAt ? "Paid" : "Unpaid"}</small>
        <span>{order.items.map(item => `${item.quantity} × ${item.nameSnapshot}`).join(", ")}</span><b>{money(order.total, order.currency)}</b>
      </article>)}</>}
    </section>}
  </div>;
}
