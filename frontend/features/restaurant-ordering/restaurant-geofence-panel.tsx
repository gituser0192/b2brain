"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";
import { getBrowserLocation } from "./browser-location";

type Settings = { restaurantGeoEnabled: boolean; restaurantLatitude: number | null; restaurantLongitude: number | null; restaurantRadiusMeters: number };
export function RestaurantGeofencePanel() {
  const { authorizedRequest } = useAuth();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<{ data: Settings }>("/restaurant-ordering/geofence").then(({ data }) => {
      if (cancelled) return;
      setSettings({ ...data, restaurantRadiusMeters: Math.min(data.restaurantRadiusMeters, 100) });
      if (data.restaurantRadiusMeters > 100) setMessage("The maximum radius is now 100 metres. Save to update the stored setting.");
    })
      .catch(() => { if (!cancelled) { setFailed(true); setMessage("Unable to load location verification settings."); } });
    return () => { cancelled = true; };
  }, [authorizedRequest]);
  async function capture() {
    setBusy(true); setFailed(false); setMessage("Requesting location. Allow the browser permission prompt to continue…");
    try {
      const position = await getBrowserLocation({ ownerSetup: true });
      setSettings(current => current && ({ ...current, restaurantLatitude: position.latitude, restaurantLongitude: position.longitude }));
      setMessage(`Location captured (estimated accuracy ${Math.round(position.accuracy)} m). Save to apply.`);
    } catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : "Location unavailable."); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!settings) return;
    setFailed(true);
    if (!Number.isInteger(settings.restaurantRadiusMeters) || settings.restaurantRadiusMeters < 50 || settings.restaurantRadiusMeters > 100) { setMessage("Enter a radius between 50 and 100 metres."); return; }
    if ((settings.restaurantLatitude !== null && (!Number.isFinite(settings.restaurantLatitude) || Math.abs(settings.restaurantLatitude) > 90)) ||
        (settings.restaurantLongitude !== null && (!Number.isFinite(settings.restaurantLongitude) || Math.abs(settings.restaurantLongitude) > 180)) ||
        (settings.restaurantGeoEnabled && (settings.restaurantLatitude === null || settings.restaurantLongitude === null))) { setMessage("Enter valid latitude and longitude or use your current location before enabling verification."); return; }
    setBusy(true); setFailed(false); setMessage("Saving verification settings…");
    try { const result = await authorizedRequest<{ data: Settings }>("/restaurant-ordering/geofence", { method: "PUT", body: JSON.stringify(settings) }); setSettings(result.data); setMessage("Location verification settings saved."); }
    catch (error) { setFailed(true); setMessage(error instanceof ApiError ? error.message : "Unable to save settings. Check the local backend and try again."); }
    finally { setBusy(false); }
  }
  return <section className="restaurant-offers-panel"><h4>Ordering location verification</h4>
    <p>Location verification is mandatory for all table orders. Keep your existing QR codes and save the restaurant coordinates below. GPS can be inaccurate indoors or spoofed.</p>
    {settings && <form onSubmit={save} noValidate>
      <button type="button" disabled={busy} onClick={() => void capture()}>{busy ? "Please wait…" : "Use my current location"}</button>
      <p>If location is unavailable, open Google Maps, right-click the restaurant pin and enter its latitude and longitude below.</p>
      <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer">Open Google Maps</a>
      <p>Choose a maximum distance of 50–100 metres from the saved restaurant location.</p>
      {([ ["restaurantLatitude", "Latitude"], ["restaurantLongitude", "Longitude"], ["restaurantRadiusMeters", "Allowed radius (metres, 50–100)"] ] as const).map(([key, label]) => <label key={key}>{label}
        <input type="number" step={key === "restaurantRadiusMeters" ? 1 : "any"} required={key === "restaurantRadiusMeters" || settings.restaurantGeoEnabled}
          min={key === "restaurantLatitude" ? -90 : key === "restaurantLongitude" ? -180 : 50} max={key === "restaurantLatitude" ? 90 : key === "restaurantLongitude" ? 180 : 100}
          value={settings[key] ?? ""} onChange={e => setSettings({ ...settings, [key]: e.target.value === "" ? null : Number(e.target.value) })} />
      </label>)}
      <button type="submit" disabled={busy}>Save verification settings</button>
      {message && <p role={failed ? "alert" : "status"} style={{ color: failed ? "#a12721" : "#075b45" }}>{message}</p>}
    </form>}
    {!settings && message && <p role="alert">{message}</p>}
  </section>;
}
