"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/services/api-client";

type Location = { restaurantCountry: string; restaurantState: string; restaurantCity: string; restaurantArea: string };
type Response = { data: { [K in keyof Location]: string | null } };
const initial: Location = { restaurantCountry: "India", restaurantState: "", restaurantCity: "", restaurantArea: "" };
export function RestaurantLocationPanel({ embedded = false }: { embedded?: boolean }) {
  const { authorizedRequest } = useAuth();
  const [location, setLocation] = useState(initial);
  const [loaded, setLoaded] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let cancelled = false;
    void authorizedRequest<Response>("/restaurant-ordering/location").then(({ data }) => {
      if (!cancelled) { setLocation({ restaurantCountry: data.restaurantCountry || "India", restaurantState: data.restaurantState || "", restaurantCity: data.restaurantCity || "", restaurantArea: data.restaurantArea || "" }); setNeedsSetup(!data.restaurantCountry || !data.restaurantState || !data.restaurantCity); setLoaded(true); }
    }).catch(e => { if (!cancelled) setMessage(e instanceof ApiError ? e.message : "Unable to load location."); });
    return () => { cancelled = true; };
  }, [authorizedRequest]);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await authorizedRequest("/restaurant-ordering/location", { method: "PUT", body: JSON.stringify({ ...location, restaurantArea: location.restaurantArea.trim() || null }) });
      setMessage("Restaurant location saved.");
      setNeedsSetup(false);
    } catch (e) { setMessage(e instanceof ApiError ? e.message : "Unable to save location."); } finally { setBusy(false); }
  }
  const Wrapper = embedded ? "section" : "details";
  return <Wrapper className="restaurant-revenue-disclosure" {...(!embedded ? { open: needsSetup || undefined } : {})}>{!embedded && <summary>{needsSetup ? "Set restaurant location · Setup required for regional campaigns" : "Restaurant location · Owner only"}</summary>}<div className="restaurant-offers-panel"><p>Set your restaurant location for relevant SATHOS regional campaigns. Use the same spelling as the campaign location.</p>
    <form onSubmit={save}>{([ ["restaurantCountry", "Country"], ["restaurantState", "State"], ["restaurantCity", "City"], ["restaurantArea", "Area / locality (optional)"] ] as const).map(([key, label]) =>
      <label key={key}>{label}<input required={key !== "restaurantArea"} maxLength={100} value={location[key]} onChange={e => setLocation({ ...location, [key]: e.target.value })} /></label>)}
      <button disabled={!loaded || busy}>{busy ? "Saving…" : "Save location"}</button>{message && <p role="status">{message}</p>}
    </form></div></Wrapper>;
}
