#!/usr/bin/env node
// Standalone virtual sensor network — runs OUTSIDE the web server and talks to it only over HTTP,
// exactly as physical ESP32 stations would. Stop the in-app network first (Simulation centre → Stop all).
//
// Usage: npm run simulator -- [--scenario heavy_rain] [--speed 2] [--only NBI-001,NBI-004] [--url http://127.0.0.1:3000]
// Env:   SENSOR_KEY_SECRET must match the server's value (dev default used if unset).
import { VirtualNetwork, SCENARIOS, deriveSensorKey } from "../src/simulator/virtual-network.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]?.startsWith("--") ? "true" : arr[i + 1] ?? "true"]] : acc), []));
const base = args.url || process.env.APP_URL || "http://127.0.0.1:3000";
const secret = process.env.SENSOR_KEY_SECRET || "mtaamove-dev-sensor-secret";
const scenario = args.scenario || "normal";
if (!SCENARIOS[scenario]) { console.error(`Unknown scenario. Choose one of: ${Object.keys(SCENARIOS).join(", ")}`); process.exit(1); }

const reg = await fetch(`${base}/api/v1/sensors/registry`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`registry HTTP ${r.status}`)))).catch((e) => { console.error(`Cannot reach ${base}: ${e.message}`); process.exit(1); });
const only = args.only ? new Set(args.only.split(",")) : null;
const devices = reg.devices.filter((d) => !only || only.has(d.id)).map((d) => ({ id: d.id, name: d.name, intervalS: d.intervalS, referenceHeightCm: d.referenceHeightCm, sim: d.sim, key: deriveSensorKey(d.id, secret) }));
let last = 0;
const net = new VirtualNetwork({
  endpoint: `${base}/api/v1/readings`,
  devices,
  onUpdate: (s) => {
    if (Date.now() - last < 5000) return;
    last = Date.now();
    console.log(`[${new Date().toISOString().slice(11, 19)}] ${s.scenario} ${s.speed}x  ` + s.devices.map((d) => `${d.id}:${d.levelCm.toFixed(0)}cm${d.stats.lastError ? "(!)" : ""}`).join("  "));
  },
});
net.applyScenario(scenario);
net.setSpeed(Number(args.speed || 1));
net.start();
console.log(`Virtual network: ${devices.length} device(s) → ${base}/api/v1/readings · scenario "${SCENARIOS[scenario].label}". Ctrl+C to stop.`);
setInterval(() => {}, 60_000); // the network timer is unref()ed for in-server use; keep the CLI alive
process.on("SIGINT", () => { net.stop(); console.log("\nStopped."); process.exit(0); });
