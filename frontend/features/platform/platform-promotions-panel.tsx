"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";
import "@/app/styles/features/restaurant-ordering.css";

interface Offer { id: string; title: string; sponsor: string; description: string; linkUrl: string | null; imageUrl: string | null; isActive: boolean; startsAt: string | null; endsAt: string | null; targetCountry: string | null; targetState: string | null; targetCity: string | null; targetArea: string | null }
interface Response<T> { data: T }
interface Destination { id: string; name: string; allowPlatformRestaurantAds: boolean }
interface Location { restaurantCountry: string | null; restaurantState: string | null; restaurantCity: string | null; restaurantArea: string | null }
const blank = () => ({ title: "", sponsor: "", description: "", linkUrl: "", isActive: false, startsAt: "", endsAt: "", scope: "global", country: "India", state: "", city: "", area: "" });
const localInput = (date: string | null) => {
  if (!date) return "";
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const message = (error: unknown) => error instanceof ApiError
  ? [error.message, ...Object.entries(error.errors ?? {}).map(([field, detail]) => `${field}: ${detail}`)].join(" ")
  : "Unable to save or load campaigns. Check that the local backend is running.";

export function PlatformPromotionsPanel() {
  const { authorizedRequest } = useAuth();
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [destinationBusy, setDestinationBusy] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [rights, setRights] = useState(false);
  const [existingImage, setExistingImage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!image) { setPreview(""); return; }
    const url = URL.createObjectURL(image); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error || notice) feedback.current?.scrollIntoView({ block: "nearest" }); }, [error, notice]);
  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<Response<Offer[]>>("/platform/promotions")
      .then(response => { if (!cancelled) setOffers(response.data); }).catch(reason => { if (!cancelled) setError(message(reason)); });
    void authorizedRequest<Response<Destination[]>>("/platform/promotion-destinations")
      .then(response => { if (!cancelled) setDestinations(response.data); }).catch(reason => { if (!cancelled) setError(message(reason)); });
    void authorizedRequest<Response<Location[]>>("/platform/promotion-locations")
      .then(response => { if (!cancelled) setLocations(response.data); }).catch(reason => { if (!cancelled) setError(message(reason)); });
    return () => { cancelled = true; };
  }, [authorizedRequest]);

  async function updateDestination(id: string, enabled: boolean) {
    if (enabled && !window.confirm("Has this restaurant agreed to display SATHOS marketing on its QR menu?")) return;
    setDestinationBusy(true); setError("");
    try {
      await authorizedRequest(`/platform/promotion-destinations/${id}`, { method: "PUT", body: JSON.stringify({ enabled }) });
      setDestinations(current => current.map(item => item.id === id ? { ...item, allowPlatformRestaurantAds: enabled } : item));
    } catch (reason) { setError(message(reason)); } finally { setDestinationBusy(false); }
  }

  function edit(offer: Offer) {
    setImage(null); setRights(false); setExistingImage(offer.imageUrl); if (fileInput.current) fileInput.current.value = "";
    setEditing(offer.id); setForm({ ...offer, linkUrl: offer.linkUrl ?? "", startsAt: localInput(offer.startsAt), endsAt: localInput(offer.endsAt),
      scope: offer.targetArea ? "area" : offer.targetCity ? "city" : offer.targetState ? "state" : offer.targetCountry ? "country" : "global",
      country: offer.targetCountry || "India", state: offer.targetState || "", city: offer.targetCity || "", area: offer.targetArea || "" });
    setError(""); setNotice("");
  }
  async function removeImage() {
    if (!editing) return;
    setBusy(true); setError("");
    try {
      const { data } = await authorizedRequest<Response<Offer>>(`/platform/promotions/${editing}/image`, { method: "DELETE" });
      setExistingImage(null); setOffers(current => current?.map(item => item.id === data.id ? data : item) ?? []); setNotice("Image removed.");
    } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      if (!form.title.trim() || !form.sponsor.trim() || !form.description.trim()) throw new Error("REQUIRED_FIELDS");
      if (image && !rights) throw new Error("IMAGE_RIGHTS");
      if (image && (image.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(image.type))) throw new Error("IMAGE_TYPE");
      if (form.scope !== "global" && (!form.country.trim() || (["state", "city", "area"].includes(form.scope) && !form.state.trim()) || (["city", "area"].includes(form.scope) && !form.city.trim()) || (form.scope === "area" && !form.area.trim()))) throw new Error("LOCATION_REQUIRED");
      if (form.linkUrl.trim()) {
        try {
          const url = new URL(form.linkUrl.trim());
          if (url.protocol !== "https:" || url.username || url.password) throw new Error();
        } catch { throw new Error("INVALID_LINK"); }
      }
      if (form.startsAt && form.endsAt && new Date(form.startsAt) >= new Date(form.endsAt)) throw new Error("INVALID_WINDOW");
      const payload = { title: form.title, sponsor: form.sponsor, description: form.description, linkUrl: form.linkUrl.trim() || null,
        targetCountry: form.scope === "global" ? null : form.country.trim(), targetState: ["state", "city", "area"].includes(form.scope) ? form.state.trim() : null,
        targetCity: ["city", "area"].includes(form.scope) ? form.city.trim() : null, targetArea: form.scope === "area" ? form.area.trim() : null,
        isActive: form.isActive, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
      const response = await authorizedRequest<Response<Offer>>(editing ? `/platform/promotions/${editing}` : "/platform/promotions", {
        method: editing ? "PUT" : "POST", body: JSON.stringify(payload),
      });
      setOffers(current => [response.data, ...(current ?? []).filter(item => item.id !== response.data.id)]);
      if (image) {
        setEditing(response.data.id); setExistingImage(response.data.imageUrl);
        const upload = new FormData(); upload.append("image", image); upload.append("rightsConfirmed", "true");
        try {
          const uploaded = await authorizedRequest<Response<Offer>>(`/platform/promotions/${response.data.id}/image`, { method: "POST", body: upload });
          setOffers(current => current?.map(item => item.id === uploaded.data.id ? uploaded.data : item) ?? []);
        } catch (reason) { setError(`Campaign saved, but image upload failed: ${message(reason)}`); return; }
      }
      setImage(null); setRights(false); setExistingImage(null); if (fileInput.current) fileInput.current.value = "";
      setForm(blank()); setEditing(null); setNotice("Campaign saved.");
    } catch (reason) {
      const validation = reason instanceof Error ? ({ REQUIRED_FIELDS: "Enter an offer title, sponsor name and description.", IMAGE_RIGHTS: "Confirm you have permission to use the image.", IMAGE_TYPE: "Choose a JPEG, PNG or WebP image up to 5 MB.", LOCATION_REQUIRED: "Complete all fields for the selected location.", INVALID_LINK: "Use an HTTPS link without credentials.", INVALID_WINDOW: "The end must be after the start." } as Record<string, string>)[reason.message] : undefined;
      setError(validation ?? message(reason));
    } finally { setBusy(false); }
  }
  return <div className="restaurant-offers-panel">
    <p>SATHOS manages these campaigns separately from restaurants’ own offers. Published campaigns appear on authorized restaurant QR menus during the selected window.</p>
    <form onSubmit={save} noValidate><h4>{editing ? "Edit campaign" : "Create platform campaign"}</h4>
      <label>Target location<select value={form.scope} onChange={e => setForm({ ...form, scope: e.target.value })}>
        <option value="global">All authorized destinations</option><option value="country">Country</option><option value="state">State</option><option value="city">City</option><option value="area">Area / locality</option>
      </select></label>
      {form.scope !== "global" && <label>Country<input list="campaign-countries" value={form.country} onChange={e => setForm({ ...form, country: e.target.value, state: "", city: "", area: "" })} /></label>}
      {["state", "city", "area"].includes(form.scope) && <label>State<input list="campaign-states" value={form.state} placeholder="e.g. Gujarat" onChange={e => setForm({ ...form, state: e.target.value, city: "", area: "" })} /></label>}
      {["city", "area"].includes(form.scope) && <label>City<input list="campaign-cities" value={form.city} placeholder="e.g. Ahmedabad" onChange={e => setForm({ ...form, city: e.target.value, area: "" })} /></label>}
      {form.scope === "area" && <label>Area / locality<input list="campaign-areas" value={form.area} placeholder="e.g. Navrangpura" onChange={e => setForm({ ...form, area: e.target.value })} /></label>}
      <datalist id="campaign-countries">{locations.map((l, i) => <option key={i} value={l.restaurantCountry ?? ""} />)}</datalist>
      <datalist id="campaign-states">{locations.filter(l => l.restaurantCountry?.toLowerCase() === form.country.toLowerCase()).map((l, i) => <option key={i} value={l.restaurantState ?? ""} />)}</datalist>
      <datalist id="campaign-cities">{locations.filter(l => l.restaurantCountry?.toLowerCase() === form.country.toLowerCase() && l.restaurantState?.toLowerCase() === form.state.toLowerCase()).map((l, i) => <option key={i} value={l.restaurantCity ?? ""} />)}</datalist>
      <datalist id="campaign-areas">{locations.filter(l => l.restaurantCountry?.toLowerCase() === form.country.toLowerCase() && l.restaurantState?.toLowerCase() === form.state.toLowerCase() && l.restaurantCity?.toLowerCase() === form.city.toLowerCase()).map((l, i) => <option key={i} value={l.restaurantArea ?? ""} />)}</datalist>
      {form.scope !== "global" && <p>Regional campaigns appear automatically on restaurant QR menus with a matching saved location.</p>}
      <label>Offer title<input required maxLength={100} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
      <label>Sponsor name<input required maxLength={100} value={form.sponsor} onChange={e => setForm({ ...form, sponsor: e.target.value })} /></label>
      <label>Description<textarea required maxLength={500} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      <label>Campaign image (optional · JPEG, PNG, WebP, max 5 MB)<input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { setImage(e.target.files?.[0] ?? null); setRights(false); }} /></label>
      {(preview || existingImage) && <img className="campaign-image-preview" src={preview || existingImage || ""} alt="Campaign preview" />}
      {image && <label className="restaurant-offer-check"><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} /> I own this image or have permission to use it.</label>}
      {editing && existingImage && !image && <button type="button" disabled={busy} onClick={() => void removeImage()}>Remove image</button>}
      <label>HTTPS link (optional)<input type="url" maxLength={1000} placeholder="https://" value={form.linkUrl} onChange={e => setForm({ ...form, linkUrl: e.target.value })} /></label>
      <label>Starts (optional)<input type="datetime-local" value={form.startsAt} onChange={e => setForm({ ...form, startsAt: e.target.value })} /></label>
      <label>Ends (optional)<input type="datetime-local" value={form.endsAt} onChange={e => setForm({ ...form, endsAt: e.target.value })} /></label>
      <label className="restaurant-offer-check"><input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} /> Approve and publish during the selected window</label>
      <div><button disabled={busy} type="submit">{busy ? "Saving…" : "Save campaign"}</button>{editing && <button type="button" onClick={() => { setEditing(null); setForm(blank()); setImage(null); setRights(false); setExistingImage(null); if (fileInput.current) fileInput.current.value = ""; }}>Cancel edit</button>}</div>
      {(error || notice) && <p ref={feedback} role={error ? "alert" : "status"}>{error || notice}</p>}
    </form>
    {!offers && !error && <p>Loading offers…</p>}
    {offers?.length === 0 && <p>No campaigns yet.</p>}
    {offers?.map(offer => <article key={offer.id}><div><strong>{offer.title}</strong><small>{offer.sponsor} · {offer.isActive ? "Enabled" : "Disabled"}</small></div><button type="button" onClick={() => edit(offer)}>Edit</button></article>)}
    <h4>Restaurant QR destinations</h4><p>Enable only after the restaurant agrees. Enabled destinations receive active platform campaigns.</p>
    {destinations.map(item => <label className="restaurant-offer-check" key={item.id}><input type="checkbox" disabled={destinationBusy} checked={item.allowPlatformRestaurantAds} onChange={e => void updateDestination(item.id, e.target.checked)} /> {item.name}</label>)}
  </div>;
}
