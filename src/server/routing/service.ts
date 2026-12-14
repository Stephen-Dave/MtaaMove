import { AREAS, NODES } from "@/lib/nairobi-data";
import type { LatLng, RouteCandidate, RouteResult, TravelMode } from "@/lib/types";
import { config } from "../config";
import * as repo from "../repo";
import { googleComputeRoutes, googleGeocode } from "./google";
import { simulatedRoutes } from "./graph";
import { assessRoute, buildHazardZones, rankRoutes } from "./hazard";

export type Place = { label: string; point: LatLng; source: "coordinates" | "gazetteer" | "google" };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();

/** Offline gazetteer of illustrative Nairobi places (used when Google is not configured). */
export function gazetteerLookup(q: string): Place | null {
  const n = norm(q);
  if (!n) return null;
  const entries: { names: string[]; label: string; point: LatLng }[] = [
    ...NODES.map((x) => ({ names: [x.name, x.id, ...(x.aliases ?? [])], label: x.name, point: x.point })),
    ...AREAS.map((a) => ({ names: [a.name], label: a.name, point: a.center })),
  ];
  // exact name match first, then containment either way (longest alias wins)
  let best: { score: number; e: (typeof entries)[number] } | null = null;
  for (const e of entries) {
    for (const nm of e.names.map(norm)) {
      let score = 0;
      if (nm === n) score = 1000;
      else if (n.includes(nm) && nm.length >= 3) score = nm.length;
      else if (nm.includes(n) && n.length >= 3) score = n.length - 0.5;
      if (score > (best?.score ?? 0)) best = { score, e };
    }
  }
  return best ? { label: best.e.label, point: best.e.point, source: "gazetteer" } : null;
}

export function parseCoordinates(q: string): LatLng | null {
  const m = q.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export async function geocode(q: string): Promise<{ place: Place | null; error?: string }> {
  const c = parseCoordinates(q);
  if (c) return { place: { label: `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`, point: c, source: "coordinates" } };
  if (config.google.serverKey) {
    try {
      const r = await googleGeocode(`${q}, Nairobi`);
      return { place: r ? { ...r, source: "google" } : null };
    } catch (e) {
      repo.logEvent("google_geocode_failed", "error", "google", e instanceof Error ? e.message : String(e));
      return { place: null, error: "Google geocoding is currently unavailable" };
    }
  }
  return { place: gazetteerLookup(q) };
}

export function routingProviderName(): "google" | "simulated" {
  return config.google.serverKey ? "google" : "simulated";
}

/** Hazard-aware route planning. Never invents alternatives and never labels a route "safe". */
export async function planRoute(origin: Place, destination: Place, mode: TravelMode, phone: string | null = null): Promise<RouteResult> {
  const provider = routingProviderName();
  let candidates: RouteCandidate[] = [];
  let error: string | undefined;
  try {
    candidates = provider === "google" ? await googleComputeRoutes(origin.point, destination.point, mode) : simulatedRoutes(origin.point, destination.point, mode);
  } catch (e) {
    error = "Routing service is currently unavailable — no route could be verified.";
    repo.logEvent("routing_failed", "error", provider, e instanceof Error ? e.message : String(e));
  }
  const zones = buildHazardZones(repo.listSensors(), mode);
  const assessed = candidates.map((c) => assessRoute(c, zones, mode, origin.point, destination.point));
  const recommended = rankRoutes(assessed);
  const result: RouteResult = {
    ok: !error, provider, mode,
    origin: { label: origin.label, point: origin.point }, destination: { label: destination.label, point: destination.point },
    assessed, recommended, error, generatedAt: new Date().toISOString(),
  };
  repo.insertRouteRequest({
    phone, origin, destination, mode, provider, candidates: candidates.length, passed: recommended.length,
    rejected: assessed.length - recommended.length, result: { ...result, assessed: assessed.map((a) => ({ ...a, polyline: undefined })) }, error: error ?? null,
  });
  return result;
}
