import * as repo from "@/server/repo";
import { guard, json } from "@/server/http";
import { buildHazardZones } from "@/server/routing/hazard";
import { simNetwork } from "@/server/sim-controller";
import { demoStatus } from "@/server/demo";
import { config } from "@/server/config";
import { ensureWatchdog } from "@/server/engine/service";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  ensureWatchdog();
  const sensors = repo.listSensors();
  const active = repo.listAlerts({ status: "ACTIVE" });
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const recent = repo.listAlerts({ from: since, limit: 500 });
  const sim = simNetwork().status();
  return json({
    mode: config.systemMode,
    integrations: { googleRouting: !!config.google.serverKey, googleMapsBrowser: config.google.browserKeyConfigured, whatsapp: config.whatsapp.mode, whatsappConfigured: config.whatsapp.configured },
    kpis: {
      sensors: sensors.length,
      operational: sensors.filter((x) => ["NORMAL", "WARNING", "CRITICAL"].includes(x.state)).length,
      offline: sensors.filter((x) => ["STALE", "UNKNOWN"].includes(x.state)).length,
      faulty: sensors.filter((x) => x.state === "FAULT").length,
      activeWarnings: active.filter((a) => a.level === "L1_WARNING").length,
      activeCritical: active.filter((a) => a.level === "L2_CRITICAL").length,
      alerts24h: recent.filter((a) => a.level === "L1_WARNING" || a.level === "L2_CRITICAL").length,
      deliveries24h: recent.reduce((n, a) => n + (a.deliveries?.sent ?? 0), 0),
      failedDeliveries24h: recent.reduce((n, a) => n + (a.deliveries?.failed ?? 0), 0),
    },
    sensors,
    zones: { driving: buildHazardZones(sensors, "driving"), walking: buildHazardZones(sensors, "walking") },
    activeAlerts: active,
    recentAlerts: recent.slice(0, 15),
    events: repo.listEvents(20),
    sim: { running: sim.running, scenario: sim.scenario, speed: sim.speed },
    demo: demoStatus(),
    areas: repo.listAreas(),
  });
}
