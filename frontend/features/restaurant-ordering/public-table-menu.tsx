"use client";

/* eslint-disable @next/next/no-img-element -- Dish images are restaurant-provided HTTPS assets. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { brandTextColor } from "./restaurant-brand-colors";
import { getBrowserLocation } from "./browser-location";
import { ApiError, apiRequest } from "@/services/api-client";
import "@/app/styles/features/restaurant-ordering.css";

interface PublicMenuItem { id: string; name: string; description: string | null; preparationDescription: string | null; ingredients: string | null; imageUrl: string | null; category: string | null; price: string; currency: string }
interface PublicOffer { id: string; title: string; sponsor: string; description: string; linkUrl: string | null; imageUrl?: string | null }
interface MenuResponse { success: true; data: { restaurant: { name: string; currency: string; brandColor?: string | null; tagline?: string | null; logoUrl?: string | null; locationRequired?: boolean; locationConfigured?: boolean }; table: { label: string }; items: PublicMenuItem[]; offers?: PublicOffer[]; promotions?: PublicOffer[] } }
interface SessionResponse { success: true; data: { sessionToken: string; expiresAt: string } }
interface RestaurantOrder { orderNumber: string; status: string; currency: string; total: string; paidAt: string | null; table: { label: string } }
interface OrderResponse { success: true; data: RestaurantOrder & { duplicate?: boolean } }
interface OrderStatusResponse { success: true; data: RestaurantOrder }
interface TabState { sessionToken?: string; expiresAt?: string; order?: RestaurantOrder }

const money = (value: number | string, currency: string) => new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(value));
const trackingSteps = ["CONFIRMED", "PREPARING", "READY", "SERVED"] as const;
const stepLabels = { CONFIRMED: "Confirmed", PREPARING: "Preparing", READY: "Ready", SERVED: "Served" };

function MenuHero({ restaurant, table, tracking = false }: { restaurant: MenuResponse["data"]["restaurant"]; table: string; tracking?: boolean }) {
  const color = /^#[0-9a-f]{6}$/i.test(restaurant.brandColor || "") ? restaurant.brandColor! : "#173e32";
  const style = { "--restaurant-brand": color, "--restaurant-brand-text": brandTextColor(color) } as CSSProperties;
  return <header className="public-table-hero" style={style}>
    <div className="public-table-brand">{restaurant.logoUrl && <img src={restaurant.logoUrl} alt="" />}<p>{restaurant.name}</p></div>
    <h1>{tracking ? "Order tracking" : "Explore the menu"}</h1>
    {!tracking && restaurant.tagline && <span className="public-table-tagline">{restaurant.tagline}</span>}
    <span className="public-table-badge">{table}</span>
  </header>;
}

export function PublicTableMenu({ qrToken }: { qrToken: string }) {
  const [menu, setMenu] = useState<MenuResponse["data"] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sessionToken, setSessionToken] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [placedOrder, setPlacedOrder] = useState<TabState["order"]>();
  const [submitting, setSubmitting] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [finished, setFinished] = useState(false);
  const cartRef = useRef<HTMLElement>(null);
  const [statusError, setStatusError] = useState("");
  const orderNumberForPolling = placedOrder?.orderNumber;
  const terminal = placedOrder?.status === "SERVED" || placedOrder?.status === "CANCELLED";

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError("");
      try {
        const menuResponse = await apiRequest<MenuResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/menu`);
        if (cancelled) return;
        setMenu(menuResponse.data);
        if (new URLSearchParams(window.location.search).get("finished") === "1") { setFinished(true); return; }
        const key = `sathos:restaurant-table:${qrToken}`;
        let saved: TabState | null = null;
        try { const raw = sessionStorage.getItem(key); saved = raw ? JSON.parse(raw) as TabState : null; } catch { /* Invalid tab state is treated as unavailable, never trusted. */ }
        if (saved?.order && saved.sessionToken) {
          const ended = saved.order.status === "SERVED" || saved.order.status === "CANCELLED";
          if (!ended || new URLSearchParams(window.location.search).get("track") === "1") {
            setPlacedOrder(saved.order); setSessionToken(saved.sessionToken); setSessionReady(false);
            window.history.replaceState(null, "", `${window.location.pathname}?track=1`); return;
          }
          sessionStorage.removeItem(key); saved = null;
        }
        if (saved?.sessionToken && saved.expiresAt && Date.parse(saved.expiresAt) > Date.now()) {
          setSessionToken(saved.sessionToken); setSessionExpiresAt(saved.expiresAt); setSessionReady(true); return;
        }
        if (saved) { setError("This table session has expired. Scan the table QR again in a new browser tab."); return; }
        if (menuResponse.data.restaurant.locationRequired) return;
        const sessionResponse = await apiRequest<SessionResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/sessions`, { method: "POST" });
        if (cancelled) return;
        setSessionToken(sessionResponse.data.sessionToken); setSessionExpiresAt(sessionResponse.data.expiresAt); setSessionReady(true);
        sessionStorage.setItem(key, JSON.stringify({ sessionToken: sessionResponse.data.sessionToken, expiresAt: sessionResponse.data.expiresAt } satisfies TabState));
      } catch (reason) {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : "This table menu is unavailable right now.");
      } finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [qrToken]);

  useEffect(() => {
    if (!sessionReady || !sessionToken || !sessionExpiresAt || placedOrder) return;
    let stopped = false;
    let lastSent = Date.now();
    let trailing: number | undefined;
    const key = `sathos:restaurant-table:${qrToken}`;
    const expire = () => {
      if (stopped) return;
      sessionStorage.setItem(key, JSON.stringify({ sessionToken, expiresAt: new Date(0).toISOString() }));
      setSessionExpired(true); setSessionReady(false);
      setQuantities({}); setCustomerName(""); setCustomerPhone("");
    };
    const touch = async () => {
      if (stopped) return;
      lastSent = Date.now();
      try {
        const result = await apiRequest<{ success: true; data: { expiresAt: string } }>(
          `/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/sessions/activity`,
          { method: "POST", headers: { "X-Table-Session-Token": sessionToken } },
        );
        if (stopped) return;
        setSessionExpiresAt(result.data.expiresAt);
        sessionStorage.setItem(key, JSON.stringify({ sessionToken, expiresAt: result.data.expiresAt }));
      } catch (reason) {
        if (!stopped && reason instanceof ApiError && reason.status === 401) expire();
      }
    };
    const onActivity = () => {
      const wait = 15_000 - (Date.now() - lastSent);
      if (wait <= 0) { window.clearTimeout(trailing); trailing = undefined; void touch(); }
      else if (trailing === undefined) trailing = window.setTimeout(() => { trailing = undefined; void touch(); }, wait);
    };
    const checkExpiry = () => { if (Date.now() >= Date.parse(sessionExpiresAt)) expire(); };
    const timer = window.setTimeout(checkExpiry, Math.max(0, Date.parse(sessionExpiresAt) - Date.now()));
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("scroll", onActivity, { passive: true, capture: true });
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      stopped = true; window.clearTimeout(timer); window.clearTimeout(trailing);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("scroll", onActivity, true);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [qrToken, sessionToken, sessionReady, sessionExpiresAt, placedOrder]);

  useEffect(() => {
    if (!orderNumberForPolling || !sessionToken || finished || terminal) return;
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
  }, [orderNumberForPolling, qrToken, sessionToken, finished, terminal]);

  const cart = useMemo(() => menu?.items.flatMap(item => {
    const quantity = quantities[item.id] ?? 0;
    return quantity > 0 ? [{ item, quantity }] : [];
  }) ?? [], [menu, quantities]);
  const total = cart.reduce((sum, line) => sum + Number(line.item.price) * line.quantity, 0);
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const categories = useMemo(() => [...new Set(menu?.items.map(item => item.category?.trim() || "Menu") ?? [])], [menu]);
  const visibleItems = useMemo(() => (menu?.items ?? []).filter(item => {
    const term = search.trim().toLowerCase();
    return (!category || (item.category?.trim() || "Menu") === category) && (!term || [item.name, item.description, item.ingredients, item.category].some(value => value?.toLowerCase().includes(term)));
  }), [menu, search, category]);

  function finishTracking() {
    sessionStorage.removeItem(`sathos:restaurant-table:${qrToken}`);
    setFinished(true); setPlacedOrder(undefined); setSessionToken(""); setSessionReady(false);
    window.history.replaceState(null, "", `${window.location.pathname}?finished=1`);
  }

  function changeQuantity(item: PublicMenuItem, delta: number) {
    setQuantities(current => {
      const next = Math.max(0, Math.min(20, (current[item.id] ?? 0) + delta));
      return { ...current, [item.id]: next };
    });
  }

  async function verifyLocation() {
    setSubmitting(true); setError("");
    try {
      const location = await getBrowserLocation();
      const result = await apiRequest<SessionResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/sessions`, { method: "POST", body: JSON.stringify({ location }), signal: AbortSignal.timeout(15000) });
      setSessionToken(result.data.sessionToken); setSessionExpiresAt(result.data.expiresAt); setSessionReady(true);
      sessionStorage.setItem(`sathos:restaurant-table:${qrToken}`, JSON.stringify({ sessionToken: result.data.sessionToken, expiresAt: result.data.expiresAt } satisfies TabState));
    } catch (reason) { setError(reason instanceof Error && reason.name !== "TimeoutError" && reason.name !== "AbortError" ? reason.message : "Location verification could not reach the server. Please retry."); }
    finally { setSubmitting(false); }
  }

  async function submitOrder() {
    if (!sessionToken || !cart.length || submitting) return;
    setSubmitting(true); setError("");
    try {
      const location = menu?.restaurant.locationRequired ? await getBrowserLocation() : undefined;
      const response = await apiRequest<OrderResponse>(`/public/restaurant-ordering/tables/${encodeURIComponent(qrToken)}/orders`, {
        method: "POST",
        body: JSON.stringify({ sessionToken, location, customerName: customerName.trim(), customerPhone: customerPhone.trim(), items: cart.map(line => ({ menuItemId: line.item.id, quantity: line.quantity })) }),
      });
      const confirmation = response.data;
      sessionStorage.setItem(`sathos:restaurant-table:${qrToken}`, JSON.stringify({ order: confirmation, sessionToken } satisfies TabState));
      window.history.replaceState(null, "", `${window.location.pathname}?track=1`);
      setPlacedOrder(confirmation); setSessionReady(false); setQuantities({}); setCustomerName(""); setCustomerPhone("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to send this order. Please ask restaurant staff for help.");
    } finally { setSubmitting(false); }
  }

  if (loading) return <main className="public-table-menu"><p>Opening the restaurant menu…</p></main>;
  if (error && !menu) return <main className="public-table-menu"><section className="public-table-message"><h1>Menu unavailable</h1><p>{error}</p></section></main>;
  if (!menu) return <main className="public-table-menu"><section className="public-table-message"><h1>Menu unavailable</h1><p>This table QR is not active.</p></section></main>;

  if (finished) return <main className="public-table-menu"><section className="public-table-confirmation"><span>✓</span><h1>Thank you!</h1><p>Scan the table QR again to start a new order.</p></section></main>;
  if (sessionExpired) return <main className="public-table-menu"><section className="public-table-message" role="status"><h1>Table session expired</h1><p>The menu closed after 5 minutes of inactivity. Scan the table QR again to start a new order.</p></section></main>;
  if (placedOrder) {
    const step = trackingSteps.findIndex(value => value === placedOrder.status);
    return <main className="public-table-menu"><MenuHero restaurant={menu.restaurant} table={placedOrder.table.label} tracking />
      <section className="public-table-confirmation" role="status"><span>{placedOrder.status === "CANCELLED" ? "×" : "✓"}</span>
        <h2>{placedOrder.status === "SERVED" ? "Your order has been served" : placedOrder.status === "CANCELLED" ? "Order cancelled" : "Your order is with the kitchen"}</h2>
        <p>{placedOrder.orderNumber} · {money(placedOrder.total, placedOrder.currency)}</p>
        {placedOrder.status !== "CANCELLED" && <ol className="public-table-timeline">{trackingSteps.map((value, index) => <li key={value} className={index <= step ? "reached" : ""} aria-current={index === step ? "step" : undefined}><span>{index <= step ? "✓" : index + 1}</span>{stepLabels[value]}</li>)}</ol>}
        {placedOrder.status !== "CANCELLED" && <p className="public-table-unpaid">{placedOrder.paidAt ? "Payment received." : "Please pay at the restaurant."}</p>}
        {statusError && <small>{statusError}</small>}
        {terminal ? <button className="public-table-primary" onClick={finishTracking}>Done</button> : <small>Updates automatically every 10 seconds. Keep this page open to follow your order.</small>}
      </section></main>;
  }

  if (menu.restaurant.locationRequired && menu.restaurant.locationConfigured === false) return <main className="public-table-menu"><MenuHero restaurant={menu.restaurant} table={menu.table.label} />
    <section className="public-table-message"><h2>Ordering not available yet</h2><p>Please ask restaurant staff to finish location setup.</p></section></main>;
  if (menu.restaurant.locationRequired && !sessionReady) return <main className="public-table-menu"><MenuHero restaurant={menu.restaurant} table={menu.table.label} />
    <section className="public-table-message"><h2>Verify restaurant location</h2><p>Share your location to start ordering from this table.</p>
      {error && <p role="alert">{error}</p>}<button type="button" className="public-table-primary" disabled={submitting} onClick={() => void verifyLocation()}>{submitting ? "Checking location…" : "Verify my location"}</button>
    </section></main>;
  return <main className="public-table-menu"><MenuHero restaurant={menu.restaurant} table={menu.table.label} />
    <p className="public-table-session">{sessionReady ? "✓ Table verified" : "Scan this table QR to start."} · Pay at the restaurant</p>
    {!!menu.offers?.length && <section className="public-table-offers" aria-label="Restaurant offers">{menu.offers.map(offer => <article key={offer.id}>
      <small>Restaurant offer · {offer.sponsor}</small><h2>{offer.title}</h2><p>{offer.description}</p>
      {offer.linkUrl && <a href={offer.linkUrl} target="_blank" rel="noopener noreferrer">View offer ↗</a>}
    </article>)}</section>}
    {!!menu.promotions?.length && <section className="public-table-offers" aria-label="Sponsored campaigns">{menu.promotions.map(offer => <article key={offer.id}>
      {offer.imageUrl && <img className="campaign-thumbnail" src={offer.imageUrl} alt="" loading="lazy" />}
      <small>Sponsored · {offer.sponsor}</small><h2>{offer.title}</h2><p>{offer.description}</p>
      {offer.linkUrl && <a href={offer.linkUrl} target="_blank" rel="sponsored noopener noreferrer">View offer ↗</a>}
    </article>)}</section>}
    <div className="public-table-filters"><label>Search dishes<input type="search" placeholder="Search menu…" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <nav aria-label="Menu categories"><button type="button" aria-pressed={!category} onClick={() => setCategory("")}>All</button>{categories.map(value => <button type="button" key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{value}</button>)}</nav></div>
    {error && <p className="public-table-error" role="alert">{error}</p>}
    {visibleItems.length ? <section className="public-table-dishes">{visibleItems.map(item => {
      const quantity = quantities[item.id] ?? 0;
      return <article key={item.id}>
        {item.imageUrl ? <img src={item.imageUrl} alt={item.name} loading="lazy" /> : <div className="public-table-dish-placeholder" aria-hidden="true">✦</div>}
        <div className="public-table-dish-copy"><small>{item.category || "Menu"}</small><h2>{item.name}</h2><strong>{money(item.price, item.currency)}</strong>
          {item.description && <p>{item.description}</p>}{item.preparationDescription && <p><b>Prepared:</b> {item.preparationDescription}</p>}{item.ingredients && <p><b>Ingredients:</b> {item.ingredients}</p>}
          <div className="public-table-quantity"><button type="button" aria-label={`Remove one ${item.name}`} disabled={quantity === 0} onClick={() => changeQuantity(item, -1)}>−</button><span aria-live="polite">{quantity}</span><button type="button" aria-label={`Add one ${item.name}`} disabled={quantity === 20} onClick={() => changeQuantity(item, 1)}>+</button></div>
        </div>
      </article>;
    })}</section> : <section className="public-table-message"><h2>{menu.items.length ? "No matching dishes" : "Menu is being prepared"}</h2><p>{menu.items.length ? "Try another search or category." : "Please ask a restaurant team member for help."}</p></section>}
    {cart.length > 0 && <section ref={cartRef} className="public-table-cart" aria-label="Your order"><div><h2>Your order</h2><ul>{cart.map(({ item, quantity }) => <li key={item.id}><span>{quantity} × {item.name}</span><strong>{money(Number(item.price) * quantity, item.currency)}</strong></li>)}</ul><p><span>Total</span><strong>{money(total, cart[0]!.item.currency)}</strong></p></div>
      <form className="public-table-contact" onSubmit={event => { event.preventDefault(); void submitOrder(); }}>
        <h3>Customer details</h3><label>Full name (required)<input required minLength={2} maxLength={100} autoComplete="name" value={customerName} onChange={event => setCustomerName(event.target.value)} /></label>
        <label>Mobile number (required)<input required type="tel" maxLength={30} autoComplete="tel" placeholder="e.g. +91 98765 43210" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} /></label>
        <small>Your details are shared with the restaurant for this order. The number is not OTP-verified.</small>
        <button type="submit" disabled={!sessionReady || submitting}>{submitting ? "Sending order…" : "Place order · pay at restaurant"}</button>
      </form></section>}
    {cart.length > 0 && <button className="public-table-cart-bar" type="button" onClick={() => cartRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" })}><span>{itemCount} {itemCount === 1 ? "item" : "items"} · {money(total, cart[0]!.item.currency)}</span><strong>View order →</strong></button>}
  </main>;
}
