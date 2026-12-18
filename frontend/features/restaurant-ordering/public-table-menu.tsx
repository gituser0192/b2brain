"use client";

/* eslint-disable @next/next/no-img-element -- Dish images are restaurant-provided HTTPS assets. */
import { useEffect, useMemo, useState } from "react";
import { ApiError, apiRequest } from "@/services/api-client";
import "@/app/styles/features/restaurant-ordering.css";

interface PublicMenuItem { id: string; name: string; description: string | null; preparationDescription: string | null; ingredients: string | null; imageUrl: string | null; category: string | null; price: string; currency: string }
interface MenuResponse { success: true; data: { restaurant: { name: string; currency: string }; table: { label: string }; items: PublicMenuItem[] } }
interface SessionResponse { success: true; data: { sessionToken: string; expiresAt: string } }
interface RestaurantOrder { orderNumber: string; status: string; currency: string; total: string; paidAt: string | null; table: { label: string } }
interface OrderResponse { success: true; data: RestaurantOrder & { duplicate?: boolean } }
interface OrderStatusResponse { success: true; data: RestaurantOrder }
interface TabState { sessionToken?: string; expiresAt?: string; order?: RestaurantOrder }

const money = (value: number | string, currency: string) => new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(value));

export function PublicTableMenu({ qrToken }: { qrToken: string }) {
  const [menu, setMenu] = useState<MenuResponse["data"] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sessionToken, setSessionToken] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [placedOrder, setPlacedOrder] = useState<TabState["order"]>();
  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState("");
  const orderNumberForPolling = placedOrder?.orderNumber;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError("");
      try {
        const menuResponse = await apiRequest<MenuResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/menu`);
        if (cancelled) return;
        setMenu(menuResponse.data);
        const key = `sathos:restaurant-table:${qrToken}`;
        let saved: TabState | null = null;
        try { const raw = sessionStorage.getItem(key); saved = raw ? JSON.parse(raw) as TabState : null; } catch { /* Invalid tab state is treated as unavailable, never trusted. */ }
        if (saved?.order && saved.sessionToken) { setPlacedOrder(saved.order); setSessionToken(saved.sessionToken); setSessionReady(false); return; }
        if (saved?.sessionToken && saved.expiresAt && Date.parse(saved.expiresAt) > Date.now()) {
          setSessionToken(saved.sessionToken); setSessionReady(true); return;
        }
        if (saved) { setError("This table session has expired. Scan the table QR again in a new browser tab."); return; }
        const sessionResponse = await apiRequest<SessionResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/sessions`, { method: "POST" });
        if (cancelled) return;
        setSessionToken(sessionResponse.data.sessionToken); setSessionReady(true);
        sessionStorage.setItem(key, JSON.stringify({ sessionToken: sessionResponse.data.sessionToken, expiresAt: sessionResponse.data.expiresAt } satisfies TabState));
      } catch (reason) {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : "This table menu is unavailable right now.");
      } finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [qrToken]);

  useEffect(() => {
    if (!orderNumberForPolling || !sessionToken) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const result = await apiRequest<OrderStatusResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/orders/${encodeURIComponent(orderNumberForPolling)}`, { headers: { "X-Table-Session-Token": sessionToken } });
        if (cancelled) return;
        setPlacedOrder(result.data); setStatusError("");
        sessionStorage.setItem(`sathos:restaurant-table:${qrToken}`, JSON.stringify({ order: result.data, sessionToken } satisfies TabState));
      } catch (reason) {
        if (!cancelled) setStatusError(reason instanceof ApiError ? reason.message : "Order status is temporarily unavailable.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [orderNumberForPolling, qrToken, sessionToken]);

  const cart = useMemo(() => menu?.items.flatMap(item => {
    const quantity = quantities[item.id] ?? 0;
    return quantity > 0 ? [{ item, quantity }] : [];
  }) ?? [], [menu, quantities]);
  const total = cart.reduce((sum, line) => sum + Number(line.item.price) * line.quantity, 0);

  function changeQuantity(item: PublicMenuItem, delta: number) {
    setQuantities(current => {
      const next = Math.max(0, Math.min(20, (current[item.id] ?? 0) + delta));
      return { ...current, [item.id]: next };
    });
  }

  async function submitOrder() {
    if (!sessionToken || !cart.length || submitting) return;
    setSubmitting(true); setError("");
    try {
      const response = await apiRequest<OrderResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/orders`, {
        method: "POST",
        body: JSON.stringify({ sessionToken, customerName: customerName.trim(), customerPhone: customerPhone.trim(), items: cart.map(line => ({ menuItemId: line.item.id, quantity: line.quantity })) }),
      });
      const confirmation = response.data;
      sessionStorage.setItem(`sathos:restaurant-table:${qrToken}`, JSON.stringify({ order: confirmation, sessionToken } satisfies TabState));
      setPlacedOrder(confirmation); setSessionReady(false); setQuantities({}); setCustomerName(""); setCustomerPhone("");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to send this order. Please ask restaurant staff for help.");
    } finally { setSubmitting(false); }
  }

  if (loading) return <main className="public-table-menu"><p>Opening the restaurant menu…</p></main>;
  if (error && !menu) return <main className="public-table-menu"><section className="public-table-message"><h1>Menu unavailable</h1><p>{error}</p></section></main>;
  if (!menu) return <main className="public-table-menu"><section className="public-table-message"><h1>Menu unavailable</h1><p>This table QR is not active.</p></section></main>;

  if (placedOrder) return <main className="public-table-menu"><header><p>{menu.restaurant.name}</p><h1>Order status</h1><span>{placedOrder.table.label}</span></header><section className="public-table-confirmation" role="status"><span>{placedOrder.status === "CANCELLED" ? "×" : "✓"}</span><h2>{placedOrder.orderNumber}</h2><p>{placedOrder.status === "CANCELLED" ? "This order was cancelled by the restaurant." : "Your order has been sent to the restaurant."}</p><strong>Total {money(placedOrder.total, placedOrder.currency)}</strong><p className="public-table-order-state">Status: {placedOrder.status.replaceAll("_", " ")}</p>{placedOrder.status !== "CANCELLED" && <p className="public-table-unpaid">{placedOrder.paidAt ? `Paid at ${new Date(placedOrder.paidAt).toLocaleString()}` : "Payment has not been collected. Please pay at the restaurant."}</p>}{statusError && <small role="status">{statusError}</small>}<small>Order status refreshes automatically. To place another order, scan this table’s QR again in a new browser tab.</small></section></main>;

  return <main className="public-table-menu"><header><p>{menu.restaurant.name}</p><h1>Menu</h1><span>{menu.table.label}</span></header>
    <p className="public-table-session">{sessionReady ? "Table verified · fresh scan started" : "Scan this table QR to start."} Orders are paid at the restaurant.</p>
    {error && <p className="public-table-error" role="alert">{error}</p>}
    {menu.items.length ? <section className="public-table-dishes">{menu.items.map(item => {
      const quantity = quantities[item.id] ?? 0;
      return <article key={item.id}>
        {item.imageUrl && <img src={item.imageUrl} alt={item.name} loading="lazy" />}
        <div className="public-table-dish-copy"><small>{item.category || "Menu"}</small><h2>{item.name}</h2><strong>{money(item.price, item.currency)}</strong>
          {item.description && <p>{item.description}</p>}{item.preparationDescription && <p><b>Prepared:</b> {item.preparationDescription}</p>}{item.ingredients && <p><b>Ingredients:</b> {item.ingredients}</p>}
          <div className="public-table-quantity"><button type="button" aria-label={`Remove one ${item.name}`} disabled={quantity === 0} onClick={() => changeQuantity(item, -1)}>−</button><span aria-live="polite">{quantity}</span><button type="button" aria-label={`Add one ${item.name}`} disabled={quantity === 20} onClick={() => changeQuantity(item, 1)}>+</button></div>
        </div>
      </article>;
    })}</section> : <section className="public-table-message"><h2>Menu is being prepared</h2><p>Please ask a restaurant team member for help.</p></section>}
    {cart.length > 0 && <section className="public-table-cart" aria-label="Your order"><div><h2>Your order</h2><ul>{cart.map(({ item, quantity }) => <li key={item.id}><span>{quantity} × {item.name}</span><strong>{money(Number(item.price) * quantity, item.currency)}</strong></li>)}</ul><p><span>Total</span><strong>{money(total, cart[0]!.item.currency)}</strong></p></div>
      <form className="public-table-contact" onSubmit={event => { event.preventDefault(); void submitOrder(); }}>
        <h3>Customer details</h3><label>Full name (required)<input required minLength={2} maxLength={100} autoComplete="name" value={customerName} onChange={event => setCustomerName(event.target.value)} /></label>
        <label>Mobile number (required)<input required type="tel" maxLength={30} autoComplete="tel" placeholder="e.g. +91 98765 43210" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} /></label>
        <small>Shared with restaurant staff to manage your order.</small>
        <button type="submit" disabled={!sessionReady || submitting}>{submitting ? "Sending order…" : "Place order · pay at restaurant"}</button>
      </form></section>}
  </main>;
}
