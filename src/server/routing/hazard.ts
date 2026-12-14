// Hazard-aware route assessment — pure and unit-tested.
// Google (or any provider) does not know about MtaaMove sensor data, so every candidate route is
// checked against MtaaMove's estimated hazard zones before it is shown to a user.
import { polylineIntersectsCircle } from "@/lib/geo";
import type { HazardZone, LatLng, RiskState, RouteAssessment, RouteCandidate, SensorView, TravelMode } from "@/lib/types";

export const RISK_WEIGHTS = { WARNING: 40, UNKNOWN_DATA: 25 } as const;

/**
 * Build hazard zones from sensor states. NORMAL sensors produce no zone.
 * Walking uses the (larger) pedestrian buffer. FAULT/STALE/UNKNOWN sensors produce "unknown" zones:
 * they are never treated as safe.
 */
export function buildHazardZones(sensors: SensorView[], mode: TravelMode): HazardZone[] {
  return sensors
    .filter((s) => s.state !== "NORMAL")
    .map((s) => ({
      sensorId: s.id, sensorName: s.name, center: { lat: s.lat, lng: s.lng },
      radiusM: mode === "walking" ? Math.max(s.thresholds.pedestrianBufferM, s.thresholds.hazardRadiusM) : s.thresholds.hazardRadiusM,
      state: s.state, estimated: true as const,
    }));
}

export function googleNavUrl(origin: LatLng, dest: LatLng, mode: TravelMode, waypoints: LatLng[] = []): string {
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  u.searchParams.set("origin", `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`);
  u.searchParams.set("destination", `${dest.lat.toFixed(6)},${dest.lng.toFixed(6)}`);
  u.searchParams.set("travelmode", mode === "walking" ? "walking" : "driving");
  if (waypoints.length) u.searchParams.set("waypoints", waypoints.slice(0, 9).map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join("|"));
  return u.toString();
}

export function assessRoute(route: RouteCandidate, zones: HazardZone[], mode: TravelMode, origin: LatLng, dest: LatLng): RouteAssessment {
  const hits = zones.filter((z) => polylineIntersectsCircle(route.polyline, z.center, z.radiusM));
  const intersections = hits.map((z) => ({ sensorId: z.sensorId, sensorName: z.sensorName, state: z.state as RiskState }));
  const reasons: string[] = [];
  let risk = 0;
  let rejected = false;
  for (const z of hits) {
    if (z.state === "CRITICAL") { rejected = true; reasons.push(`Passes through critical flood zone at ${z.sensorName}`); }
    else if (z.state === "WARNING") { risk += RISK_WEIGHTS.WARNING; reasons.push(`Passes near rising water at ${z.sensorName}`); }
    else { risk += RISK_WEIGHTS.UNKNOWN_DATA; reasons.push(`Passes ${z.sensorName}, where sensor data is unavailable (${z.state.toLowerCase()}) — conditions unknown`); }
  }
  const verdict = rejected ? "REJECTED" : risk > 0 ? "PASSED_WITH_CAUTION" : "PASSED";
  if (verdict === "PASSED") reasons.push("No active MtaaMove hazard zones on this route");
  return {
    ...route, verdict, riskScore: rejected ? Infinity : risk, intersections, reasons,
    navigationUrl: rejected ? null : googleNavUrl(origin, dest, mode, route.waypoints ?? []),
  };
}

/** Rank by risk, then time, then distance. Rejected routes are excluded from recommendations. */
export function rankRoutes(assessed: RouteAssessment[]): RouteAssessment[] {
  return assessed
    .filter((r) => r.verdict !== "REJECTED")
    .sort((a, b) => a.riskScore - b.riskScore || a.durationS - b.durationS || a.distanceM - b.distanceM);
}
