// Google Maps Platform adapters (server-side; the key never reaches the browser).
// NOTE: written against the documented Routes API v2 and Geocoding API, but NOT exercised in this
// build because no API key was available. See README "Configure Google Maps".
import { config } from "../config";
import { decodePolyline } from "@/lib/geo";
import type { LatLng, RouteCandidate, TravelMode } from "@/lib/types";

export class GoogleApiError extends Error {}

export async function googleComputeRoutes(origin: LatLng, dest: LatLng, mode: TravelMode): Promise<RouteCandidate[]> {
  const key = config.google.serverKey;
  if (!key) throw new GoogleApiError("GOOGLE_MAPS_SERVER_KEY not configured");
  const body: Record<string, unknown> = {
    origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
    destination: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } },
    travelMode: mode === "walking" ? "WALK" : "DRIVE",
    computeAlternativeRoutes: true,
    languageCode: "en-GB",
    units: "METRIC",
  };
  if (mode === "driving") body.routingPreference = "TRAFFIC_AWARE";
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.description,routes.routeLabels",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new GoogleApiError(`Routes API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { routes?: { duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string }; description?: string }[] };
  return (json.routes ?? []).filter((r) => r.polyline?.encodedPolyline).map((r, i) => ({
    id: `g-${i}`, provider: "google" as const,
    summary: r.description ? `via ${r.description}` : i === 0 ? "Google primary route" : `Google alternative ${i}`,
    distanceM: r.distanceMeters ?? 0,
    durationS: Number.parseInt((r.duration ?? "0s").replace("s", ""), 10) || 0,
    polyline: decodePolyline(r.polyline!.encodedPolyline!),
  }));
}

export async function googleGeocode(query: string): Promise<{ label: string; point: LatLng } | null> {
  const key = config.google.serverKey;
  if (!key) throw new GoogleApiError("GOOGLE_MAPS_SERVER_KEY not configured");
  const u = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  u.searchParams.set("address", query);
  u.searchParams.set("components", "country:KE");
  u.searchParams.set("bounds", "-1.45,36.65|-1.10,37.10"); // bias to the Nairobi Metropolitan Area
  u.searchParams.set("key", key);
  const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new GoogleApiError(`Geocoding HTTP ${res.status}`);
  const json = (await res.json()) as { status: string; results?: { formatted_address: string; geometry: { location: { lat: number; lng: number } } }[] };
  if (json.status === "ZERO_RESULTS") return null;
  if (json.status !== "OK" || !json.results?.length) throw new GoogleApiError(`Geocoding status ${json.status}`);
  const r = json.results[0];
  return { label: r.formatted_address, point: { lat: r.geometry.location.lat, lng: r.geometry.location.lng } };
}
