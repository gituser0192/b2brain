"use client";

/* eslint-disable @next/next/no-img-element -- Uploaded dish photos are served from the restaurant's configured image storage. */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { ApiError } from "@/services/api-client";
import { useAuth } from "@/features/auth/auth-context";
import { queryKeys } from "@/services/query-keys";
import { RestaurantRevenuePanel } from "./restaurant-revenue-panel";
import { RestaurantCustomerHistory } from "./restaurant-customer-history";
import { RestaurantOffersPanel } from "./restaurant-offers-panel";
import { RestaurantLocationPanel } from "./restaurant-location-panel";
import { RestaurantGeofencePanel } from "./restaurant-geofence-panel";
import { RestaurantBrandingPanel } from "./restaurant-branding-panel";
import { StaffOrderDialog } from "./staff-order-dialog";
import { useKitchenAlerts } from "./use-kitchen-alerts";
import "@/app/styles/features/restaurant-ordering.css";

interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  preparationDescription: string | null;
  ingredients: string | null;
  imageUrl: string | null;
  category: string | null;
  price: string;
  currency: string;
  isAvailable: boolean;
  sortOrder: number;
}
interface Table { id: string; label: string; qrToken: string; isActive: boolean }
type KitchenStatus = "AWAITING_PAYMENT" | "CONFIRMED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED";
interface KitchenOrder { id: string; orderNumber: string; status: KitchenStatus; currency: string; total: string; paidAt: string | null; customerName?: string | null; customerPhone?: string | null; createdAt: string; table: { label: string }; items: { nameSnapshot: string; quantity: number; unitPrice: string; lineTotal: string }[] }
interface ApiResponse<T> { success: true; data: T; message?: string }
interface RestaurantPlan { tier: "BASIC" | "STANDARD" | "PREMIUM" | null; tableLimit: number | null; reports: boolean; advancedReports: boolean }
interface OrderReport { totals: { currency: string; _count: { _all: number }; _sum: { total: string | null } }[]; dishes: { nameSnapshot: string; _sum: { quantity: number | null } }[] }
interface MenuForm {
  name: string;
  description: string;
  preparationDescription: string;
  ingredients: string;
  category: string;
  price: number;
  currency: string;
  isAvailable: boolean;
  sortOrder: number;
}
const blankMenu = (): MenuForm => ({ name: "", description: "", preparationDescription: "", ingredients: "", category: "", price: 0, currency: "INR", isAvailable: true, sortOrder: 0 });

export function TableOrderingWorkspace() {
  const { session, authorizedRequest } = useAuth();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const kitchenAlerts = useKitchenAlerts(orders, ordersLoaded);
  const [plan, setPlan] = useState<RestaurantPlan | null>(null);
  const [report, setReport] = useState<OrderReport | null>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"revenue" | "history" | "location" | "branding" | "offers" | "verification">("location");
  const [form, setForm] = useState<MenuForm>(blankMenu);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageRightsConfirmed, setImageRightsConfirmed] = useState(false);
  const [imageStorageConfigured, setImageStorageConfigured] = useState<boolean | null>(null);
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [menuEditorOpen, setMenuEditorOpen] = useState(false);
  const [staffOrderOpen, setStaffOrderOpen] = useState(false);
  const [canCreateStaffOrder, setCanCreateStaffOrder] = useState(false);
  const menuDialog = useRef<HTMLDialogElement>(null);
  const [tableLabel, setTableLabel] = useState("");
  const [selectedQr, setSelectedQr] = useState<Table | null>(null);
  const [qrImage, setQrImage] = useState("");
  const [qrImageTableId, setQrImageTableId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refreshingOrders = useRef(false);
  const orderRevision = useRef(0);
  useEffect(() => {
    if (menuEditorOpen) menuDialog.current?.showModal();
  }, [menuEditorOpen]);
  const canManageMenu = session?.membership.permissions.includes("CATALOGUE_MANAGE") ?? false;
  const canManageTables = session?.membership.permissions.includes("ORDER_MANAGE") ?? false;
  const isOwner = session?.membership.role.code === "ORGANIZATION_OWNER";

  const load = useCallback(async () => {
    const revision = orderRevision.current;
    setError("");
    try {
      const [menu, tableList, orderList] = await Promise.all([
        authorizedRequest<ApiResponse<MenuItem[]>>("/restaurant-ordering/menu"),
        authorizedRequest<ApiResponse<Table[]>>("/restaurant-ordering/tables"),
        authorizedRequest<ApiResponse<KitchenOrder[]>>("/restaurant-ordering/orders"),
      ]);
      setItems(menu.data);
      setTables(tableList.data);
      if (revision === orderRevision.current) { setOrders(orderList.data); setOrdersLoaded(true); }
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to load your menu and tables.");
    }
  }, [authorizedRequest]);

  const refreshOrders = useCallback(async () => {
    if (refreshingOrders.current) return;
    refreshingOrders.current = true;
    const revision = orderRevision.current;
    try {
      const response = await authorizedRequest<ApiResponse<KitchenOrder[]>>("/restaurant-ordering/orders");
      if (revision === orderRevision.current) { setOrders(response.data); setOrdersLoaded(true); }
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to refresh kitchen orders.");
    } finally {
      refreshingOrders.current = false;
    }
  }, [authorizedRequest]);

  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => void refreshOrders(), 5_000);
    return () => window.clearInterval(timer);
  }, [refreshOrders]);

  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<ApiResponse<{ canCreate: boolean }>>("/restaurant-ordering/staff-order-access").then(response => { if (!cancelled) setCanCreateStaffOrder(response.data.canCreate); }).catch(() => { if (!cancelled) setCanCreateStaffOrder(false); });
    void authorizedRequest<ApiResponse<RestaurantPlan>>("/restaurant-ordering/plan").then(response => { if (!cancelled) setPlan(response.data); }).catch(() => {});
    return () => { cancelled = true; };
  }, [authorizedRequest]);

  async function loadReport() {
    try { setReport((await authorizedRequest<ApiResponse<OrderReport>>("/restaurant-ordering/report")).data); }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to load the order report."); }
  }

  useEffect(() => {
    if (!canManageMenu) return;
    let cancelled = false;
    void authorizedRequest<ApiResponse<{ configured: boolean }>>("/restaurant-ordering/image-storage")
      .then(response => { if (!cancelled) setImageStorageConfigured(response.data.configured); })
      .catch(() => { if (!cancelled) setImageStorageConfigured(false); });
    return () => { cancelled = true; };
  }, [authorizedRequest, canManageMenu]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedQr) return;
    const url = `${window.location.origin}/order/${encodeURIComponent(selectedQr.qrToken)}`;
    void QRCode.toDataURL(url, { width: 280, margin: 2, errorCorrectionLevel: "Q" })
      .then(image => { if (!cancelled) { setQrImage(image); setQrImageTableId(selectedQr.id); } })
      .catch(() => { if (!cancelled) setError("Could not generate this table's QR code."); });
    return () => { cancelled = true; };
  }, [selectedQr]);

  function openEditor(item?: MenuItem) {
    setEditing(item ?? null);
    setMenuEditorOpen(true);
    setImageFile(null);
    setImageRightsConfirmed(false);
    setForm(item ? { name: item.name, description: item.description ?? "", preparationDescription: item.preparationDescription ?? "", ingredients: item.ingredients ?? "", category: item.category ?? "", price: Number(item.price), currency: item.currency, isAvailable: item.isAvailable, sortOrder: item.sortOrder } : blankMenu());
    setError(""); setNotice("");
  }

  async function saveMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    if (imageFile && !imageRightsConfirmed) { setError("Confirm that you own or have permission to use this photo."); setBusy(false); return; }
    try {
      const saved = await authorizedRequest<ApiResponse<MenuItem>>(editing ? `/restaurant-ordering/menu/${editing.id}` : "/restaurant-ordering/menu", {
        method: editing ? "PUT" : "POST", body: JSON.stringify({ ...form, description: form.description || null, preparationDescription: form.preparationDescription || null, ingredients: form.ingredients || null, category: form.category || null }),
      });
      setEditing(saved.data);
      if (imageFile) {
        const upload = new FormData();
        upload.append("image", imageFile);
        upload.append("rightsConfirmed", "true");
        await authorizedRequest<ApiResponse<{ imageUrl: string }>>(`/restaurant-ordering/menu/${saved.data.id}/image`, { method: "POST", body: upload });
      }
      setEditing(null); setMenuEditorOpen(false); setImageFile(null); setImageRightsConfirmed(false); setNotice(editing ? "Dish updated." : "Dish added to the menu."); await load();
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to save this dish."); }
    finally { setBusy(false); }
  }

  async function archiveMenu(item: MenuItem) {
    if (!window.confirm(`Remove ${item.name} from the active menu?`)) return;
    try { await authorizedRequest(`/restaurant-ordering/menu/${item.id}`, { method: "DELETE" }); setNotice("Dish removed from the menu."); await load(); }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to remove this dish."); }
  }

  async function addTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const created = await authorizedRequest<ApiResponse<Table>>("/restaurant-ordering/tables", { method: "POST", body: JSON.stringify({ label: tableLabel }) });
      setTableLabel(""); setSelectedQr(created.data); setNotice("Table created. Its QR stays the same unless you remove the table."); await load();
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to create this table."); }
    finally { setBusy(false); }
  }

  async function toggleTable(table: Table) {
    try {
      await authorizedRequest<ApiResponse<Table>>(`/restaurant-ordering/tables/${table.id}`, { method: "PUT", body: JSON.stringify({ label: table.label, isActive: !table.isActive }) });
      await load();
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to update this table."); }
  }

  async function advanceKitchenOrder(order: KitchenOrder, status: "PREPARING" | "READY" | "SERVED" | "CANCELLED") {
    try {
      const updated = await authorizedRequest<ApiResponse<KitchenOrder>>(`/restaurant-ordering/orders/${order.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      orderRevision.current += 1;
      setOrders(current => current.map(entry => entry.id === updated.data.id ? updated.data : entry));
      setNotice(`${order.orderNumber} ${status === "CANCELLED" ? "cancelled" : `moved to ${status.toLowerCase()}`}.`); await refreshOrders();
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to update the kitchen order."); }
  }

  function cancelKitchenOrder(order: KitchenOrder) {
    if (window.confirm(`Cancel order ${order.orderNumber}? This cannot be undone.`)) void advanceKitchenOrder(order, "CANCELLED");
  }

  async function updatePayment(order: KitchenOrder, status: "PAID" | "UNPAID") {
    if (!window.confirm(`Mark ${order.orderNumber} as ${status.toLowerCase()}? This only updates the payment record; it does not collect or refund money.`)) return;
    setBusy(true); setError("");
    try {
      const updated = await authorizedRequest<ApiResponse<{ id: string; paidAt: string | null }>>(`/restaurant-ordering/orders/${order.id}/payment-status`, { method: "PATCH", body: JSON.stringify({ status }) });
      orderRevision.current += 1;
      setOrders(current => current.map(entry => entry.id === order.id ? { ...entry, paidAt: updated.data.paidAt } : entry));
      setNotice(`${order.orderNumber} marked ${status.toLowerCase()}.`);
      if (session) void queryClient.invalidateQueries({ queryKey: queryKeys.organization(session.organization.id) });
      await refreshOrders();
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to update payment status."); }
    finally { setBusy(false); }
  }

  async function copyQrLink(table: Table) {
    const link = `${window.location.origin}/order/${encodeURIComponent(table.qrToken)}`;
    try { await navigator.clipboard.writeText(link); setNotice("Customer menu link copied."); }
    catch { setError("Clipboard access was blocked. You can open View QR and scan it instead."); }
  }

  return <div className="table-ordering-workspace">
    <header className="project-heading restaurant-workspace-heading"><div><p>Restaurant operations · Beta setup</p><h2>Table ordering</h2><span>Add menu dishes and create one permanent QR code per restaurant table.</span></div>
      {isOwner && <button className="restaurant-settings-trigger" type="button" aria-label="Restaurant settings" onClick={() => {
        setSettingsSection(plan?.tier === "PREMIUM" ? "revenue" : "location");
        setSettingsOpen(true); settingsDialog.current?.showModal();
      }}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9.5 3-.6 2.3-2 .9-2.1-1.1-2.5 4.3 1.8 1.5v2.2l-1.8 1.5 2.5 4.3 2.1-1.1 2 .9.6 2.3h5l.6-2.3 2-.9 2.1 1.1 2.5-4.3-1.8-1.5v-2.2l1.8-1.5-2.5-4.3-2.1 1.1-2-.9-.6-2.3z"/><circle cx="12" cy="12" r="3"/></svg></button>}
    </header>
    <div className="restaurant-beta-notice"><strong>Beta ordering</strong><span>Guests can scan a table QR and submit orders. Online payments and diner accounts are not enabled; orders remain unpaid and are settled at the restaurant.</span></div>
    {plan && <section className="restaurant-ordering-panel"><header><div><p>Restaurant plan</p><h3>{plan.tier ? `${plan.tier} · ${tables.length}/${plan.tableLimit} tables` : `Not assigned · ${tables.length} tables`}</h3></div>{plan.reports && <button type="button" onClick={() => void loadReport()}>View order report</button>}</header>
      {report && <div role="status"><h4>All-time order totals (not payments collected)</h4>{report.totals.map(row => <p key={row.currency}>{row._count._all} orders · {row.currency} {Number(row._sum.total ?? 0).toLocaleString("en-IN")}</p>)}{!report.totals.length && <p>No orders yet.</p>}{plan.advancedReports && report.dishes.map(row => <p key={row.nameSnapshot}>{row.nameSnapshot} · {row._sum.quantity ?? 0} ordered</p>)}</div>}
    </section>}
    {isOwner && <dialog ref={settingsDialog} className="restaurant-settings-dialog" aria-labelledby="restaurant-settings-title" onClose={() => setSettingsOpen(false)}>
      <header><h3 id="restaurant-settings-title">Restaurant settings</h3><button type="button" aria-label="Close settings" onClick={() => settingsDialog.current?.close()}>×</button></header>
      {settingsOpen && <>
        <nav aria-label="Restaurant settings sections" className="restaurant-settings-nav">
          {([
            ...(plan?.tier === "PREMIUM" ? [["revenue", "Revenue summary"], ["history", "Customer history"]] as const : []),
            ["location", "Location"], ["verification", "GPS verification"], ["branding", "Branding"], ["offers", "Offers"],
          ] as const).map(([key, label]) => <button key={key} type="button" aria-current={settingsSection === key ? "page" : undefined} onClick={() => setSettingsSection(key)}>{label}</button>)}
        </nav>
        <div className="restaurant-settings-content">
          {settingsSection === "revenue" && plan?.tier === "PREMIUM" && <RestaurantRevenuePanel />}
          {settingsSection === "history" && plan?.tier === "PREMIUM" && <><h4>Customer history</h4><RestaurantCustomerHistory /></>}
          {settingsSection === "location" && <><h4>Restaurant location</h4><RestaurantLocationPanel embedded /></>}
          {settingsSection === "verification" && <RestaurantGeofencePanel />}
          {settingsSection === "branding" && <><h4>Restaurant branding</h4><RestaurantBrandingPanel embedded /></>}
          {settingsSection === "offers" && <><h4>Restaurant offers</h4><RestaurantOffersPanel /></>}
        </div>
      </>}
    </dialog>}
    {error && <div className="dashboard-notice error" role="alert">{error}</div>}{notice && <div className="dashboard-notice success" role="status">{notice}</div>}
    <div className="restaurant-ordering-grid">
      <section className="restaurant-ordering-panel"><header><div><p>Menu management</p><h3>Dishes ({items.length})</h3></div>{canManageMenu && <button type="button" onClick={() => openEditor()}>+ Add dish</button>}</header>
        {items.length ? <div className="restaurant-dish-list">{items.map(item => <article key={item.id}>
          {item.imageUrl ? <img src={item.imageUrl} alt={item.name} loading="lazy" /> : <div className="restaurant-dish-placeholder" aria-hidden="true">🍽</div>}
          <div className="restaurant-dish-copy"><div><h4>{item.name}</h4><span>{new Intl.NumberFormat("en-IN", { style: "currency", currency: item.currency }).format(Number(item.price))}</span></div>
            <p>{item.description || "No customer-facing description yet."}</p>{item.preparationDescription && <small>Preparation: {item.preparationDescription}</small>}
            {item.ingredients && <small>Ingredients: {item.ingredients}</small>}<small>{item.category || "Uncategorized"} · {item.isAvailable ? "Available" : "Unavailable"}</small>
          </div>{canManageMenu && <div className="restaurant-dish-actions"><button type="button" onClick={() => openEditor(item)}>Edit</button><button type="button" onClick={() => void archiveMenu(item)}>Remove</button></div>}
        </article>)}</div> : <div className="restaurant-empty"><strong>No dishes added</strong><p>Add a dish name, optional photo, description, preparation notes and price.</p></div>}
      </section>
      <section className="restaurant-ordering-panel"><header><div><p>Table setup</p><h3>Permanent table QR codes ({tables.length})</h3></div></header>
        {canManageTables && <form className="restaurant-table-form" onSubmit={addTable}><label htmlFor="restaurant-table-label">Table name or number</label><div><input id="restaurant-table-label" value={tableLabel} maxLength={80} required placeholder="e.g. Table 1" onChange={event => setTableLabel(event.target.value)} /><button disabled={busy || !tableLabel.trim()}>Add table</button></div></form>}
        {tables.length ? <div className="restaurant-table-list">{tables.map(table => <article key={table.id}><div><strong>{table.label}</strong><small>{table.isActive ? "Active QR" : "Paused"}</small></div><button type="button" onClick={() => setSelectedQr(table)}>View QR</button>{canManageTables && <button type="button" onClick={() => void toggleTable(table)}>{table.isActive ? "Pause" : "Activate"}</button>}</article>)}</div> : <div className="restaurant-empty"><strong>No tables yet</strong><p>Create a table to generate its stable QR code.</p></div>}
      </section>
    </div>
    <section className="restaurant-ordering-panel restaurant-kitchen-panel"><header><div><p>Kitchen workflow</p><h3>Table orders ({orders.length})</h3><small>Auto-refreshes every 5 seconds</small></div><div className="restaurant-staff-actions">{canCreateStaffOrder && <button type="button" onClick={() => setStaffOrderOpen(true)}>+ Create order</button>}<button type="button" aria-pressed={kitchenAlerts.soundEnabled} onClick={() => void kitchenAlerts.toggleSound()}>{kitchenAlerts.soundEnabled ? "Mute sound" : "Enable sound"}</button><button type="button" onClick={() => void refreshOrders()}>Refresh now</button></div></header>
      {kitchenAlerts.soundError && <p role="status">{kitchenAlerts.soundError}</p>}
      {kitchenAlerts.alert && <div className="restaurant-kitchen-alert" role="status"><strong>{kitchenAlerts.alert}</strong><button type="button" onClick={kitchenAlerts.dismiss}>Dismiss</button></div>}
      {orders.length ? <div className="restaurant-kitchen-list">{orders.map(order => {
        const next = order.status === "CONFIRMED" ? "PREPARING" : order.status === "PREPARING" ? "READY" : order.status === "READY" ? "SERVED" : null;
        return <article key={order.id} className={kitchenAlerts.newIds.has(order.id) ? "restaurant-kitchen-new" : undefined}><header><div><strong>{order.orderNumber}</strong><div className="restaurant-order-table-meta"><strong className="restaurant-order-table-label">{order.table.label}</strong><span>{new Date(order.createdAt).toLocaleString()}</span></div></div><span className={`restaurant-order-status ${order.status.toLowerCase()}`}>{order.status.replaceAll("_", " ")}</span></header>
          {(order.customerName || order.customerPhone) && <p><strong>Customer:</strong> {order.customerName} · {order.customerPhone}</p>}
          <ul>{order.items.map((item,index) => <li key={`${order.id}-${index}`}><span>{item.quantity} × {item.nameSnapshot}</span><strong>{new Intl.NumberFormat("en-IN", { style: "currency", currency: order.currency }).format(Number(item.lineTotal))}</strong></li>)}</ul>
          <footer><strong>Total {new Intl.NumberFormat("en-IN", { style: "currency", currency: order.currency }).format(Number(order.total))}</strong>{isOwner && order.status !== "CANCELLED" && order.status !== "AWAITING_PAYMENT" && <label>Payment <select aria-label={`Payment status for ${order.orderNumber}`} disabled={busy} value={order.paidAt ? "PAID" : "UNPAID"} onChange={event => void updatePayment(order, event.target.value as "PAID" | "UNPAID")}><option value="UNPAID">Unpaid</option><option value="PAID">Paid</option></select></label>}{next ? <button type="button" onClick={() => void advanceKitchenOrder(order, next)}>{next === "PREPARING" ? "Start preparing" : next === "READY" ? "Mark ready" : "Mark served"}</button> : order.status === "AWAITING_PAYMENT" ? <small>Awaiting customer payment.</small> : null}{order.status === "CONFIRMED" && !order.paidAt && <button className="restaurant-order-cancel-button" type="button" onClick={() => cancelKitchenOrder(order)}>Cancel order</button>}</footer>
        </article>;
      })}</div> : <div className="restaurant-empty"><strong>No table orders yet</strong><p>Customer orders will appear here. Payment-pending orders cannot be started by the kitchen.</p></div>}
    </section>
    {staffOrderOpen && <StaffOrderDialog tables={tables} dishes={items} onClose={() => setStaffOrderOpen(false)} onCreated={() => { setStaffOrderOpen(false); setNotice("Customer order sent to the kitchen."); void refreshOrders(); }} />}
    {menuEditorOpen ? <dialog ref={menuDialog} className="restaurant-editor-modal" aria-labelledby="restaurant-editor-title" onCancel={() => setMenuEditorOpen(false)}><form className="agent-dialog restaurant-menu-dialog" onSubmit={saveMenu}>
      <header><div><p>Customer-facing menu</p><h3 id="restaurant-editor-title">{editing ? "Edit dish" : "Add a dish"}</h3></div><button type="button" aria-label="Close" onClick={() => setMenuEditorOpen(false)}>×</button></header>
      <label>Name<input required maxLength={160} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <label>Dish photo (JPEG, PNG, or WebP · max 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={imageStorageConfigured !== true || busy} onChange={event => { setImageFile(event.target.files?.[0] ?? null); setImageRightsConfirmed(false); }} /></label>
      {imageStorageConfigured === false && <small role="status">Photo upload storage isn’t configured for this environment yet. You can still save the dish details.</small>}
      {imageStorageConfigured === null && <small role="status">Checking photo storage…</small>}
      <p className="restaurant-image-rights-note">Dish photos are shown publicly on the QR menu. Upload only a photo you own or have permission to use.</p>
      {imageFile && <label className="restaurant-image-rights-check"><input type="checkbox" checked={imageRightsConfirmed} onChange={event => setImageRightsConfirmed(event.target.checked)} /> I confirm that I own this photo or have permission to use it.</label>}
      <label>Description<textarea rows={3} maxLength={1000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
      <label>How it is prepared<textarea rows={3} maxLength={3000} value={form.preparationDescription} onChange={event => setForm({ ...form, preparationDescription: event.target.value })} /></label>
      <label>Ingredients<textarea rows={2} maxLength={2000} value={form.ingredients} onChange={event => setForm({ ...form, ingredients: event.target.value })} /></label>
      <div className="restaurant-menu-inline"><label>Category<input maxLength={80} value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} /></label><label>Price (INR)<input required type="number" min="0" max="1000000" step="0.01" value={form.price} onChange={event => setForm({ ...form, price: Number(event.target.value) })} /></label></div>
      <label className="restaurant-availability"><input type="checkbox" checked={form.isAvailable} onChange={event => setForm({ ...form, isAvailable: event.target.checked })} /> Available to order</label>
      <footer><button type="button" onClick={() => setMenuEditorOpen(false)}>Cancel</button><button type="submit" disabled={busy}>{busy ? "Saving…" : "Save dish"}</button></footer>
    </form></dialog> : null}
    {selectedQr && <div className="agent-modal" role="presentation"><section className="agent-dialog restaurant-qr-dialog" aria-labelledby="restaurant-qr-heading">
      <header><div><p>Permanent table code</p><h3 id="restaurant-qr-heading">{selectedQr.label}</h3></div><button type="button" aria-label="Close QR" onClick={() => setSelectedQr(null)}>×</button></header>
      {qrImage && qrImageTableId === selectedQr.id ? <img className="restaurant-qr-image" src={qrImage} alt={`QR code for ${selectedQr.label}`} /> : <p>Generating QR…</p>}
      <p>Each scan opens this table’s menu and starts a new table session.</p>
      <footer><button type="button" onClick={() => void copyQrLink(selectedQr)}>Copy menu link</button><button type="button" onClick={() => window.print()} disabled={!qrImage || qrImageTableId !== selectedQr.id}>Print QR</button></footer>
    </section></div>}
  </div>;
}
