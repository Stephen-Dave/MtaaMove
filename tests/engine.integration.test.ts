// End-to-end engine tests against a temporary SQLite database (no HTTP server required).
import { describe, it, expect, beforeAll } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mtaamove-test-"));
process.env.DATABASE_PATH = path.join(dir, "test.db");
process.env.SENSOR_KEY_SECRET = "test-secret";

const { ingestReading } = await import("@/server/ingest");
const { deriveSensorKey } = await import("@/server/security");
const repo = await import("@/server/repo");
const { checkStaleSensors } = await import("@/server/engine/service");

const S = "NBI-001";
const key = () => deriveSensorKey(S, "test-secret");
let t = Date.now() - 10 * 60_000;
function send(level: number | null, over: Record<string, unknown> = {}) {
  t += 3000;
  return ingestReading({ sensor_id: S, timestamp: new Date(t).toISOString(), water_level_cm: level, rainfall_mm: 1, battery_level: 90, connectivity: "online", simulation_mode: true, ...over }, key());
}
const flush = () => new Promise((r) => setTimeout(r, 50));

describe("sensor ingestion security", () => {
  it("rejects unauthenticated / wrong-key submissions", () => {
    const r = ingestReading({ sensor_id: S, timestamp: new Date().toISOString(), water_level_cm: 10, simulation_mode: true }, "wrong");
    expect(r.status).toBe(401);
  });
  it("rejects malformed payloads and future timestamps", () => {
    expect(ingestReading({ sensor_id: "bad", timestamp: "x", water_level_cm: 1, simulation_mode: true }, key()).status).toBe(400);
    expect(ingestReading({ sensor_id: S, timestamp: new Date(Date.now() + 3600_000).toISOString(), water_level_cm: 1, simulation_mode: true }, key()).status).toBe(422);
  });
  it("rejects a virtual sensor claiming real (non-simulated) data", () => {
    expect(send(10, { simulation_mode: false }).status).toBe(422);
  });
  it("rejects duplicate messages", () => {
    const body = { sensor_id: S, timestamp: new Date(t += 3000).toISOString(), water_level_cm: 8, simulation_mode: true, message_id: "dup-1" };
    expect(ingestReading(body, key()).status).toBe(202);
    expect(ingestReading(body, key()).status).toBe(409);
  });
});

describe("alert lifecycle", () => {
  beforeAll(() => { for (let i = 0; i < 5; i++) send(8); });

  it("normal readings: NORMAL with no alerts", () => {
    expect(repo.getSensor(S)!.state).toBe("NORMAL");
    expect(repo.listAlerts({ sensorId: S })).toHaveLength(0);
  });

  it("warning -> one Level 1 alert delivered to matching subscribers only (no duplicates)", async () => {
    for (const l of [20, 28, 32, 34, 35, 36, 36, 36]) send(l);
    await flush();
    expect(repo.getSensor(S)!.state).toBe("WARNING");
    const l1 = repo.listAlerts({ sensorId: S, level: "L1_WARNING" });
    expect(l1).toHaveLength(1); // deduplicated despite many warning readings
    const d = repo.listDeliveries(l1[0].id);
    const names = d.map((x: { name: string }) => x.name).sort();
    // NBI-001 is in UPPERHILL: Wanjiku + Mwangi are subscribed; Akinyi is UNSUBSCRIBED; Otieno is elsewhere
    expect(names).toEqual(["Mwangi (demo)", "Wanjiku (demo)"]);
    expect(d.every((x: { status: string }) => x.status === "SENT")).toBe(true);
  });

  it("critical -> Level 2 supersedes Level 1", async () => {
    for (const l of [45, 52, 55, 58, 60]) send(l);
    await flush();
    expect(repo.getSensor(S)!.state).toBe("CRITICAL");
    expect(repo.listAlerts({ sensorId: S, level: "L2_CRITICAL", status: "ACTIVE" })).toHaveLength(1);
    expect(repo.listAlerts({ sensorId: S, level: "L1_WARNING", status: "ACTIVE" })).toHaveLength(0);
  });

  it("disconnection -> STALE; flood alert stays active (never silently 'safe')", () => {
    checkStaleSensors(Date.now() + 10 * 60_000);
    expect(repo.getSensor(S)!.state).toBe("STALE");
    expect(repo.listAlerts({ sensorId: S, level: "L2_CRITICAL", status: "ACTIVE" })).toHaveLength(1);
    expect(repo.listAlerts({ sensorId: S, level: "SENSOR_STALE", status: "ACTIVE" })).toHaveLength(1);
  });

  it("recession after reconnection -> NORMAL, alerts resolved, recovery sent to those notified", async () => {
    for (let i = 0; i < 6; i++) send(10);
    await flush();
    expect(repo.getSensor(S)!.state).toBe("NORMAL");
    expect(repo.listAlerts({ sensorId: S, status: "ACTIVE" })).toHaveLength(0);
    const rec = repo.listAlerts({ sensorId: S, level: "RECOVERY" });
    expect(rec).toHaveLength(1);
    expect(repo.listDeliveries(rec[0].id).length).toBe(2);
  });

  it("invalid echoes -> FAULT", () => {
    for (let i = 0; i < 4; i++) send(-1);
    expect(repo.getSensor(S)!.state).toBe("FAULT");
  });
});
