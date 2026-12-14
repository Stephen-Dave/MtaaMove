import { describe, it, expect } from "vitest";
import { selectRecipients, type TargetSubscriber } from "@/server/engine/targeting";
import { assessRoute, buildHazardZones, rankRoutes } from "@/server/routing/hazard";
import { simulatedRoutes, kShortestPaths } from "@/server/routing/graph";
import { pointOnEdge } from "@/lib/nairobi-data";
import { decodePolyline, encodePolyline } from "@/lib/geo";
import type { RiskState, SensorView } from "@/lib/types";

const sub = (id: string, areas: string[], over: Partial<TargetSubscriber> = {}): TargetSubscriber => ({ id, status: "ACTIVE", consent_at: "2026-01-01T00:00:00Z", areas, prefs: { warnings: true, critical: true, recovery: true }, ...over });

describe("9. subscriber filtering", () => {
  const subs = [
    sub("a", ["UPPERHILL"]), sub("b", ["WESTLANDS"]), sub("c", ["UPPERHILL"], { status: "UNSUBSCRIBED" }),
    sub("d", ["ALL"]), sub("e", ["UPPERHILL"], { consent_at: null }), sub("f", ["UPPERHILL"], { prefs: { warnings: false, critical: true, recovery: true } }),
  ];
  it("targets only consenting, active subscribers in the affected area", () => {
    expect(selectRecipients(subs, "UPPERHILL", "L1_WARNING").map((s) => s.id).sort()).toEqual(["a", "d"]);
    expect(selectRecipients(subs, "UPPERHILL", "L2_CRITICAL").map((s) => s.id).sort()).toEqual(["a", "d", "f"]);
  });
  it("recovery goes only to people notified during the incident", () => {
    expect(selectRecipients(subs, "UPPERHILL", "RECOVERY", ["a"]).map((s) => s.id)).toEqual(["a"]);
  });
  it("operator-only alerts are never broadcast", () => {
    expect(selectRecipients(subs, "UPPERHILL", "SENSOR_FAULT")).toEqual([]);
  });
});

function sensorAt(id: string, edge: string, state: RiskState): SensorView {
  const p = pointOnEdge(edge, 0.5);
  return { id, name: id, locationDescription: "", roadName: "", areaId: "X", areaName: "X", lat: p.lat, lng: p.lng, isVirtual: true, isIllustrative: true, measurementIntervalS: 3, referenceHeightCm: 150, state, connectivity: "online", battery: 90, lastSeenAt: null, lastLevelCm: null, lastAvgCm: null, lastRateCmMin: null,
    thresholds: { warningCm: 30, criticalCm: 50, rateThresholdCmMin: 4, avgWindow: 4, hysteresisCm: 3, cooldownS: 600, staleTimeoutS: 30, hazardRadiusM: 250, pedestrianBufferM: 400 } };
}
const CBD = { lat: -1.2864, lng: 36.8232 }, SOUTHC = { lat: -1.3195, lng: 36.8275 };

describe("11/12. hazard-aware routing", () => {
  it("returns several alternatives from the simulated provider", () => {
    const routes = simulatedRoutes(CBD, SOUTHC, "driving");
    expect(routes.length).toBe(3);
    expect(new Set(routes.map((r) => r.summary)).size).toBe(3);
  });
  it("rejects routes that intersect a critical zone and ranks the rest", () => {
    const routes = simulatedRoutes(CBD, SOUTHC, "driving");
    const zones = buildHazardZones([sensorAt("NBI-001", "E6", "CRITICAL")], "driving");
    const assessed = routes.map((r) => assessRoute(r, zones, "driving", CBD, SOUTHC));
    const rejected = assessed.filter((a) => a.verdict === "REJECTED");
    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected.every((r) => r.navigationUrl === null)).toBe(true);
    const ranked = rankRoutes(assessed);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.every((r) => r.verdict !== "REJECTED" && r.navigationUrl)).toBe(true);
  });
  it("warning zones add risk but do not reject; unknown data is never treated as safe", () => {
    const routes = simulatedRoutes(CBD, SOUTHC, "driving");
    const zones = buildHazardZones([sensorAt("W", "E6", "WARNING"), sensorAt("S", "E12", "STALE")], "driving");
    const assessed = routes.map((r) => assessRoute(r, zones, "driving", CBD, SOUTHC));
    expect(assessed.some((a) => a.verdict === "PASSED_WITH_CAUTION")).toBe(true);
    expect(assessed.every((a) => a.verdict !== "REJECTED")).toBe(true);
  });
  it("reports no verified route when every candidate crosses a critical zone", () => {
    const routes = simulatedRoutes(CBD, SOUTHC, "driving");
    // Critical zone around the destination itself: every route must enter it.
    const zones = [{ sensorId: "Z", sensorName: "Z", center: SOUTHC, radiusM: 400, state: "CRITICAL" as const, estimated: true as const }];
    const ranked = rankRoutes(routes.map((r) => assessRoute(r, zones, "driving", CBD, SOUTHC)));
    expect(ranked).toEqual([]);
  });
  it("walking uses a more conservative buffer", () => {
    const s = sensorAt("NBI-001", "E6", "WARNING");
    expect(buildHazardZones([s], "walking")[0].radiusM).toBeGreaterThan(buildHazardZones([s], "driving")[0].radiusM);
  });
  it("k-shortest paths are loopless and distinct", () => {
    const paths = kShortestPaths("CBD", "SOUTHC", 3, "driving");
    for (const p of paths) expect(new Set(p.nodes).size).toBe(p.nodes.length);
    expect(new Set(paths.map((p) => p.edges.join())).size).toBe(paths.length);
  });
  it("polyline encode/decode round-trips", () => {
    const pts = [{ lat: -1.28641, lng: 36.82322 }, { lat: -1.31951, lng: 36.82751 }];
    expect(decodePolyline(encodePolyline(pts))).toEqual(pts);
  });
});
