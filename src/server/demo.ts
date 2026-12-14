// "NAIROBI HEAVY RAINFALL SIMULATION" — scripted, repeatable end-to-end demonstration.
// Every stage advances on REAL engine state (sensor readings -> classification -> alerts), never on timers alone.
import { simNetwork } from "./sim-controller";
import * as repo from "./repo";
import { publish } from "./bus";
import { processInbound } from "./chat/processor";
import { simulatorAdapter } from "./messaging/adapter";
import type { RiskState } from "@/lib/types";

export const DEMO_TARGET = "NBI-001";
export const DEMO_MOTORIST = "+254700000101";
export const DEMO_ROUTE_SCRIPT = ["3", "Kenyatta Avenue", "South C", "1"];

export const STAGES = [
  { n: 1, title: "Normal conditions", detail: "All virtual sensors report normal water levels; markers turn green; no alerts." },
  { n: 2, title: "Rainfall begins", detail: "Heavy rainfall scenario activated; levels rise at susceptible stations." },
  { n: 3, title: "Rising water warning", detail: `${DEMO_TARGET} crosses its warning condition → Level 1 alert sent to subscribers in the area.` },
  { n: 4, title: "Critical flooding", detail: `${DEMO_TARGET} crosses its critical threshold → Level 2 alert; road segment marked critically hazardous.` },
  { n: 5, title: "Route assistance", detail: "A simulated motorist asks the chatbot for an alternative route (Kenyatta Avenue → South C, driving)." },
  { n: 6, title: "Recovery", detail: "Rain stops and water recedes; the location returns to normal and a recovery notification is sent." },
] as const;

export interface DemoStatus {
  running: boolean; stage: number; stageTitle: string; log: { at: string; text: string }[];
  startedAt: string | null; finishedAt: string | null; error: string | null; speed: number;
}

const g = globalThis as unknown as { __mtaaDemo?: DemoStatus & { abort?: boolean } };
function st(): DemoStatus & { abort?: boolean } {
  g.__mtaaDemo ??= { running: false, stage: 0, stageTitle: "Not started", log: [], startedAt: null, finishedAt: null, error: null, speed: 2 };
  return g.__mtaaDemo;
}
export function demoStatus(): DemoStatus { const { abort: _a, ...rest } = st(); return rest; }

function note(text: string) {
  const s = st();
  s.log.push({ at: new Date().toISOString(), text });
  publish("demo", demoStatus());
}
function stage(n: number) {
  const s = st();
  s.stage = n;
  s.stageTitle = STAGES[n - 1]?.title ?? "";
  note(`Stage ${n}: ${s.stageTitle}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(pred: () => boolean, timeoutMs: number, label: string) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (st().abort) throw new Error("Demo stopped by operator");
    if (pred()) return;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}
const targetState = (): RiskState | undefined => repo.getSensor(DEMO_TARGET)?.state;

export function stopDemo() { const s = st(); if (s.running) s.abort = true; }

export function startDemo(opts: { speed?: number; clearData?: boolean } = {}) {
  const s = st();
  if (s.running) throw new Error("Demo already running");
  Object.assign(s, { running: true, stage: 0, stageTitle: "Starting", log: [], startedAt: new Date().toISOString(), finishedAt: null, error: null, abort: false, speed: opts.speed ?? 2 });
  void run(opts).catch((e) => {
    s.error = e instanceof Error ? e.message : String(e);
    note(`Demo halted: ${s.error}`);
  }).finally(() => {
    s.running = false;
    s.finishedAt = new Date().toISOString();
    publish("demo", demoStatus());
  });
}

async function run(opts: { speed?: number; clearData?: boolean }) {
  const net = simNetwork();
  // ---- Stage 1 ----
  stage(1);
  if (opts.clearData !== false) {
    repo.clearOperationalData();
    note("Cleared previous simulated readings, alerts, chats and route requests (subscribers kept).");
  }
  net.reset();
  net.applyScenario("normal");
  net.setSpeed(opts.speed ?? 2);
  net.start();
  repo.logEvent("demo_started", "info", "demo", "Nairobi Heavy Rainfall Simulation started");
  await waitFor(() => repo.listSensors().every((x) => x.state === "NORMAL"), 60_000, "all sensors reporting NORMAL");
  note("All stations report normal levels. No flood alerts.");
  await sleep(5000);

  // ---- Stage 2 ----
  stage(2);
  net.applyScenario("heavy_rain");
  note("Heavy rainfall (~60 mm/h) applied to the virtual network.");
  await waitFor(() => ["WARNING", "CRITICAL"].includes(targetState() ?? ""), 6 * 60_000, `${DEMO_TARGET} warning`);

  // ---- Stage 3 ----
  stage(3);
  const l1 = repo.listAlerts({ sensorId: DEMO_TARGET, level: "L1_WARNING", limit: 1 })[0];
  if (l1) note(`Level 1 alert ${l1.id} created at ${l1.waterLevelCm?.toFixed(1)} cm (rate ${l1.rateCmMin?.toFixed(1) ?? "n/a"} cm/min).`);
  await waitFor(() => targetState() === "CRITICAL", 6 * 60_000, `${DEMO_TARGET} critical`);

  // ---- Stage 4 ----
  stage(4);
  const l2 = repo.listAlerts({ sensorId: DEMO_TARGET, level: "L2_CRITICAL", limit: 1 })[0];
  if (l2) note(`Level 2 alert ${l2.id} created at ${l2.waterLevelCm?.toFixed(1)} cm. Road segment marked critical on the map.`);
  await sleep(6000);

  // ---- Stage 5 ----
  stage(5);
  for (const text of DEMO_ROUTE_SCRIPT) {
    if (st().abort) throw new Error("Demo stopped by operator");
    note(`Motorist (${DEMO_MOTORIST.slice(0, 7)}…) sends: "${text}"`);
    await processInbound(simulatorAdapter(), { from: DEMO_MOTORIST, text });
    await sleep(2000);
  }
  const rr = repo.listRouteRequests(1)[0];
  if (rr) note(`Route request evaluated: ${rr.candidates} candidate(s), ${rr.passed} passed, ${rr.rejected} rejected.`);
  await sleep(10000);

  // ---- Stage 6 ----
  stage(6);
  net.applyScenario("recession");
  note("Rain stopped; drainage clearing water (recession scenario).");
  await waitFor(() => targetState() === "NORMAL", 8 * 60_000, `${DEMO_TARGET} back to normal`);
  const rec = repo.listAlerts({ sensorId: DEMO_TARGET, level: "RECOVERY", limit: 1 })[0];
  if (rec) note(`Recovery recorded (${rec.id}) and recovery notification sent to previously alerted subscribers.`);
  note("Demonstration complete. Run it again at any time.");
  repo.logEvent("demo_completed", "info", "demo", "Nairobi Heavy Rainfall Simulation completed");
}
