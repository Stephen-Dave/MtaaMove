// 10. Chatbot interaction — exercised through the real engine with in-memory dependencies.
import { describe, it, expect } from "vitest";
import { handleInbound, type ChatDeps } from "@/server/chat/engine";
import { gazetteerLookup } from "@/server/routing/service";
import { assessRoute, buildHazardZones, rankRoutes } from "@/server/routing/hazard";
import { simulatedRoutes } from "@/server/routing/graph";
import { pointOnEdge } from "@/lib/nairobi-data";
import type { RiskState, RouteResult, SensorView, TravelMode } from "@/lib/types";

function sensor(id: string, name: string, edge: string, state: RiskState, avg: number): SensorView {
  const p = pointOnEdge(edge, 0.5);
  return { id, name, locationDescription: "", roadName: "Road", areaId: "UPPERHILL", areaName: "Upper Hill", lat: p.lat, lng: p.lng, isVirtual: true, isIllustrative: true, measurementIntervalS: 3, referenceHeightCm: 150, state, connectivity: "online", battery: 90, lastSeenAt: new Date().toISOString(), lastLevelCm: avg, lastAvgCm: avg, lastRateCmMin: 0,
    thresholds: { warningCm: 30, criticalCm: 50, rateThresholdCmMin: 4, avgWindow: 4, hysteresisCm: 3, cooldownS: 600, staleTimeoutS: 30, hazardRadiusM: 250, pedestrianBufferM: 400 } };
}

function makeDeps(sensors: SensorView[]) {
  const sessions = new Map<string, { state: string; data: Record<string, unknown> }>();
  const subs = new Map<string, { status: string; areas: string[] }>();
  const deps: ChatDeps = {
    listSensors: () => sensors,
    listAreas: () => [{ id: "CBD", name: "Nairobi CBD" }, { id: "UPPERHILL", name: "Upper Hill / Nyayo" }],
    listActiveAlerts: () => [],
    getSubscriber: (p) => subs.get(p) ?? null,
    subscribe: (p, areas) => subs.set(p, { status: "ACTIVE", areas }),
    unsubscribe: (p) => subs.set(p, { status: "UNSUBSCRIBED", areas: subs.get(p)?.areas ?? [] }),
    getSession: (p) => sessions.get(p) ?? { state: "IDLE", data: {} },
    saveSession: (p, state, data) => sessions.set(p, { state, data }),
    geocode: async (q) => ({ place: gazetteerLookup(q) }),
    planRoute: async (o, d, mode: TravelMode) => {
      const zones = buildHazardZones(sensors, mode);
      const assessed = simulatedRoutes(o.point, d.point, mode).map((r) => assessRoute(r, zones, mode, o.point, d.point));
      return { ok: true, provider: "simulated", mode, origin: o, destination: d, assessed, recommended: rankRoutes(assessed), generatedAt: new Date().toISOString() } as RouteResult;
    },
    providerLabel: () => "Simulated routing",
    now: () => Date.now(),
  };
  return { deps, subs };
}
const P = "+254700000999";

describe("chatbot", () => {
  it("greets with the menu", async () => {
    const { deps } = makeDeps([]);
    const [r] = await handleInbound(deps, { from: P, text: "Hi" });
    expect(r).toContain("Welcome to MtaaMove!");
    expect(r).toContain("3. Find an alternative route.");
  });

  it("subscribe requires explicit YES consent; STOP unsubscribes", async () => {
    const { deps, subs } = makeDeps([]);
    await handleInbound(deps, { from: P, text: "4" });
    await handleInbound(deps, { from: P, text: "2" });
    expect(subs.get(P)).toBeUndefined();
    const [c] = await handleInbound(deps, { from: P, text: "yes" });
    expect(c).toContain("Subscribed");
    expect(subs.get(P)).toEqual({ status: "ACTIVE", areas: ["UPPERHILL"] });
    const [u] = await handleInbound(deps, { from: P, text: "STOP" });
    expect(u).toContain("unsubscribed");
    expect(subs.get(P)!.status).toBe("UNSUBSCRIBED");
  });

  it("nearby check via shared location reports critical flooding, never 'guaranteed safe'", async () => {
    const s = sensor("NBI-001", "Uhuru Hwy South Culvert", "E6", "CRITICAL", 58);
    const { deps } = makeDeps([s]);
    await handleInbound(deps, { from: P, text: "1" });
    const [r] = await handleInbound(deps, { from: P, location: { lat: s.lat, lng: s.lng } });
    expect(r).toContain("CRITICAL");
    expect(r).toContain("No alert does not guarantee");
  });

  it("no stations nearby -> explicit 'no data' message", async () => {
    const { deps } = makeDeps([]);
    const [r] = await handleInbound(deps, { from: P, text: "check Karen" });
    expect(r).toMatch(/NO data/);
  });

  it("guided route flow rejects the flooded route and returns verified alternatives with nav links", async () => {
    const { deps } = makeDeps([sensor("NBI-001", "Uhuru Hwy South Culvert", "E6", "CRITICAL", 58)]);
    expect((await handleInbound(deps, { from: P, text: "3" }))[0]).toContain("starting from");
    expect((await handleInbound(deps, { from: P, text: "Kenyatta Avenue" }))[0]).toContain("Where are you going");
    expect((await handleInbound(deps, { from: P, text: "South C" }))[0]).toContain("How are you travelling");
    const [r] = await handleInbound(deps, { from: P, text: "1" });
    expect(r).toContain("Rejected");
    expect(r).toContain("Option 1");
    expect(r).toContain("google.com/maps/dir");
    expect(r).toContain("NOT a guarantee");
  });

  it("one-shot natural language route request with no verified alternative", async () => {
    // Critical sensors on every road into South C (E6, E9, E10/E11 approaches)
    const { deps } = makeDeps([
      sensor("A", "A", "E9", "CRITICAL", 60), sensor("B", "B", "E11", "CRITICAL", 60), sensor("C", "C", "E10", "CRITICAL", 60),
    ]);
    const [r] = await handleInbound(deps, { from: P, text: "route from Nyayo to South C by car" });
    expect(r).toContain("NO VERIFIED SAFE ROUTE");
  });
});
