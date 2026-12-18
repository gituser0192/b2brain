"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";

interface Offer { id: string; title: string; sponsor: string; description: string; linkUrl: string | null; isActive: boolean; startsAt: string | null; endsAt: string | null }
interface Response<T> { data: T }
const blank = () => ({ title: "", sponsor: "", description: "", linkUrl: "", isActive: false, startsAt: "", endsAt: "" });
const localInput = (date: string | null) => {
  if (!date) return "";
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const message = (error: unknown) => error instanceof ApiError ? error.message : "Unable to save or load offers.";

export function RestaurantOffersPanel() {
  const { authorizedRequest } = useAuth();
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<Response<Offer[]>>("/restaurant-ordering/offers")
      .then(response => { if (!cancelled) setOffers(response.data); }).catch(reason => { if (!cancelled) setError(message(reason)); });
    return () => { cancelled = true; };
  }, [authorizedRequest]);

  function edit(offer: Offer) {
    setEditing(offer.id); setForm({ ...offer, linkUrl: offer.linkUrl ?? "", startsAt: localInput(offer.startsAt), endsAt: localInput(offer.endsAt) });
    setError(""); setNotice("");
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const payload = { title: form.title, sponsor: form.sponsor.trim() || "Restaurant", description: form.description, linkUrl: form.linkUrl.trim() || null,
        isActive: form.isActive, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
      const response = await authorizedRequest<Response<Offer>>(editing ? `/restaurant-ordering/offers/${editing}` : "/restaurant-ordering/offers", {
        method: editing ? "PUT" : "POST", body: JSON.stringify(payload),
      });
      setOffers(current => [response.data, ...(current ?? []).filter(item => item.id !== response.data.id)]);
      setForm(blank()); setEditing(null); setNotice("Offer saved.");
    } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  }
  return <div className="restaurant-offers-panel">
    <p>Add your café or restaurant’s own offers. Published offers appear only on your QR menu during the selected window. Times use your device’s timezone.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <form onSubmit={save}><h4>{editing ? "Edit offer" : "Create offer"}</h4>
      <label>Offer title<input required maxLength={100} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
      <label>Offer label (optional)<input maxLength={100} placeholder="e.g. Weekend special" value={form.sponsor} onChange={e => setForm({ ...form, sponsor: e.target.value })} /></label>
      <label>Description<textarea required maxLength={500} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      <label>HTTPS link (optional)<input type="url" maxLength={1000} placeholder="https://" value={form.linkUrl} onChange={e => setForm({ ...form, linkUrl: e.target.value })} /></label>
      <label>Starts (optional)<input type="datetime-local" value={form.startsAt} onChange={e => setForm({ ...form, startsAt: e.target.value })} /></label>
      <label>Ends (optional)<input type="datetime-local" value={form.endsAt} onChange={e => setForm({ ...form, endsAt: e.target.value })} /></label>
      <label className="restaurant-offer-check"><input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} /> Publish on our QR menu</label>
      <div><button disabled={busy} type="submit">{busy ? "Saving…" : "Save offer"}</button>{editing && <button type="button" onClick={() => { setEditing(null); setForm(blank()); }}>Cancel edit</button>}</div>
    </form>
    {!offers && !error && <p>Loading offers…</p>}
    {offers?.length === 0 && <p>No offers yet.</p>}
    {offers?.map(offer => <article key={offer.id}><div><strong>{offer.title}</strong><small>{offer.sponsor} · {offer.isActive ? "Enabled" : "Disabled"}</small></div><button type="button" onClick={() => edit(offer)}>Edit</button></article>)}
  </div>;
}
