// Hosts the virtual sensor network inside the server process so it can be driven from the dashboard.
// The network still reaches the backend only through HTTP POST /api/v1/readings.
import { VirtualNetwork, type NetworkStatus } from "@/simulator/virtual-network.mjs";
import { config } from "./config";
import * as repo from "./repo";
import { publish } from "./bus";
import { deriveSensorKey } from "./security";

const g = globalThis as unknown as { __mtaaSim?: VirtualNetwork; __mtaaSimAuto?: boolean };

export function simNetwork(): VirtualNetwork {
  if (!g.__mtaaSim) {
    const devices = repo.getSimProfiles().map((p) => ({
      id: p.id, name: p.name, intervalS: p.intervalS, referenceHeightCm: p.referenceHeightCm, sim: p.sim, key: deriveSensorKey(p.id),
    }));
    g.__mtaaSim = new VirtualNetwork({
      endpoint: `${config.appUrl}/api/v1/readings`,
      devices,
      onUpdate: (s: NetworkStatus) => publish("sim", s),
    });
  }
  return g.__mtaaSim;
}

/** Rebuild the network (e.g. after sensor configuration changes). Keeps it stopped. */
export function rebuildSimNetwork() {
  g.__mtaaSim?.stop();
  g.__mtaaSim = undefined;
  return simNetwork();
}

export function maybeAutostart() {
  if (g.__mtaaSimAuto || config.systemMode !== "simulation" || process.env.SIM_AUTOSTART === "false") return;
  g.__mtaaSimAuto = true;
  const n = simNetwork();
  if (!n.running) {
    n.start();
    repo.logEvent("sim_autostart", "info", "simulator", "Virtual sensor network auto-started in normal weather (SIM_AUTOSTART)");
  }
}
