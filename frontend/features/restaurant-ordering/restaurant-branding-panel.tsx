"use client";

/* eslint-disable @next/next/no-img-element -- Logo is uploaded to configured restaurant image storage. */
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";
import { brandTextColor } from "./restaurant-brand-colors";

type Branding = { restaurantBrandColor: string | null; restaurantTagline: string | null; restaurantLogoUrl: string | null; logoUploadConfigured: boolean };
const fallbackColor = "#173e32";

export function RestaurantBrandingPanel({ embedded = false }: { embedded?: boolean }) {
  const { authorizedRequest, session } = useAuth();
  const [branding, setBranding] = useState<Branding | null>(null);
  const [color, setColor] = useState(fallbackColor);
  const [tagline, setTagline] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<{ data: Branding }>("/restaurant-ordering/branding").then(({ data }) => {
      if (!cancelled) { setBranding(data); setColor(data.restaurantBrandColor || fallbackColor); setTagline(data.restaurantTagline || ""); }
    }).catch(error => { if (!cancelled) setMessage(error instanceof ApiError ? error.message : "Unable to load branding."); });
    return () => { cancelled = true; };
  }, [authorizedRequest]);

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await authorizedRequest("/restaurant-ordering/branding", { method: "PUT", body: JSON.stringify({ restaurantBrandColor: color, restaurantTagline: tagline.trim() || null }) });
      setMessage("Branding saved.");
    } catch (error) { setMessage(error instanceof ApiError ? error.message : "Unable to save branding."); }
    finally { setBusy(false); }
  }
  async function upload() {
    if (!file || !rights || !branding) return;
    setBusy(true); setMessage("");
    try {
      const body = new FormData(); body.append("image", file); body.append("rightsConfirmed", "true");
      const { data } = await authorizedRequest<{ data: { restaurantLogoUrl: string | null } }>("/restaurant-ordering/branding/logo", { method: "POST", body });
      setBranding({ ...branding, ...data }); setFile(null); setRights(false); setMessage("Logo saved.");
    } catch (error) { setMessage(error instanceof ApiError ? error.message : "Unable to upload logo."); }
    finally { setBusy(false); }
  }
  async function removeLogo() {
    if (!branding) return;
    setBusy(true); setMessage("");
    try {
      await authorizedRequest("/restaurant-ordering/branding/logo", { method: "DELETE" });
      setBranding({ ...branding, restaurantLogoUrl: null }); setMessage("Logo removed.");
    } catch (error) { setMessage(error instanceof ApiError ? error.message : "Unable to remove logo."); }
    finally { setBusy(false); }
  }
  const Wrapper = embedded ? "section" : "details";
  return <Wrapper className="restaurant-revenue-disclosure">{!embedded && <summary>Restaurant branding · Owner only</summary>}
    <div className="restaurant-offers-panel"><p>Customize the header guests see after scanning your table QR.</p>
      <form onSubmit={save}>
        <label>Brand color<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
        <label>Menu tagline (optional)<input maxLength={140} value={tagline} placeholder="Fresh food, made to order" onChange={e => setTagline(e.target.value)} /></label>
        <button disabled={!branding || busy}>Save branding</button>
      </form>
      <div className="restaurant-brand-preview" style={{ backgroundColor: color, color: brandTextColor(color) }}>
        {branding?.restaurantLogoUrl && <img src={branding.restaurantLogoUrl} alt="Restaurant logo" />}
        <strong>{session?.organization.name || "Your restaurant"}</strong>{tagline && <span>{tagline}</span>}
      </div>
      {branding?.restaurantLogoUrl && <button type="button" disabled={busy} onClick={() => void removeLogo()}>Remove logo</button>}
      <label>Logo (JPEG, PNG or WebP, max 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!branding?.logoUploadConfigured || busy} onChange={e => { setFile(e.target.files?.[0] ?? null); setRights(false); }} /></label>
      {branding && !branding.logoUploadConfigured && <small>Logo storage is not configured for this environment.</small>}
      {file && <label><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} /> I own this logo or have permission to use it.</label>}
      <button type="button" disabled={!file || !rights || busy} onClick={() => void upload()}>Upload logo</button>
      {message && <p role="status">{message}</p>}
    </div>
  </Wrapper>;
}
