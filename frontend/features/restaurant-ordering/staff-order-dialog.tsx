"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";

interface Props {
  tables: { id: string; label: string; isActive: boolean }[];
  dishes: { id: string; name: string; price: string; currency: string; isAvailable: boolean }[];
  onClose(): void;
  onCreated(): void;
}

export function StaffOrderDialog({ tables, dishes, onClose, onCreated }: Props) {
  const { authorizedRequest } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef<string | null>(null);
  const [tableId, setTableId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  const available = dishes.filter(dish => dish.isAvailable);
  const selected = available.filter(dish => (quantities[dish.id] ?? 0) > 0);
  const currencies = new Set(selected.map(dish => dish.currency));
  const total = selected.reduce((sum, dish) => sum + Number(dish.price) * (quantities[dish.id] ?? 0), 0);
  function quantity(id: string, value: number) { setQuantities(current => ({ ...current, [id]: Math.max(0, Math.min(20, value)) })); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || !tableId || !selected.length || currencies.size !== 1) return;
    setSaving(true); setError("");
    requestId.current ??= crypto.randomUUID();
    try {
      await authorizedRequest("/restaurant-ordering/orders", { method: "POST", body: JSON.stringify({
        tableId, requestId: requestId.current, customerName: name, customerPhone: phone,
        items: selected.map(dish => ({ menuItemId: dish.id, quantity: quantities[dish.id] })),
      }) });
      onCreated();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Could not confirm the order. Retry to avoid creating a duplicate.");
    } finally { setSaving(false); }
  }
  return <dialog ref={dialog} className="restaurant-editor-modal" aria-labelledby="staff-order-title" onCancel={event => { if (saving) event.preventDefault(); else onClose(); }}>
    <form className="agent-dialog restaurant-menu-dialog" onSubmit={submit}>
      <header><div><p>Kitchen workflow</p><h3 id="staff-order-title">Create customer order</h3></div><button type="button" aria-label="Close" disabled={saving} onClick={onClose}>×</button></header>
      <label>Table<select required value={tableId} onChange={event => setTableId(event.target.value)}><option value="">Select a table</option>{tables.filter(table => table.isActive).map(table => <option key={table.id} value={table.id}>{table.label}</option>)}</select></label>
      <label>Customer name<input required minLength={2} maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
      <label>Customer phone<input required type="tel" maxLength={30} value={phone} onChange={event => setPhone(event.target.value)} /></label>
      <fieldset><legend>Choose dishes</legend>{available.length ? available.map(dish => <div key={dish.id} className="restaurant-staff-dish"><span>{dish.name} · {new Intl.NumberFormat("en-IN", { style: "currency", currency: dish.currency }).format(Number(dish.price))}</span><div><button type="button" aria-label={`Remove one ${dish.name}`} disabled={!quantities[dish.id]} onClick={() => quantity(dish.id, (quantities[dish.id] ?? 0) - 1)}>−</button> <span>{quantities[dish.id] ?? 0}</span> <button type="button" aria-label={`Add one ${dish.name}`} disabled={quantities[dish.id] === 20} onClick={() => quantity(dish.id, (quantities[dish.id] ?? 0) + 1)}>+</button></div></div>) : <p>No available dishes.</p>}</fieldset>
      {selected.length > 0 && <p><strong>Total: {currencies.size === 1 ? new Intl.NumberFormat("en-IN", { style: "currency", currency: selected[0]!.currency }).format(total) : "Select dishes in one currency"}</strong></p>}
      <small>Orders are sent to the kitchen as unpaid. Payment is recorded separately by the owner.</small>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" disabled={saving || !selected.length || currencies.size !== 1 || !tableId}>{saving ? "Sending…" : "Send to kitchen"}</button></footer>
    </form>
  </dialog>;
}
