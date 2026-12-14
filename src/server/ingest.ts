// Sensor ingestion: the single entry point used by virtual AND physical (ESP32) sensors.
import { z } from "zod";
import * as repo from "./repo";
import { safeEqual, sha256 } from "./security";
import { validateLevel } from "./engine/classifier";
import { evaluateSensor, ensureWatchdog } from "./engine/service";
import { publish } from "./bus";
import { config } from "./config";

export const ReadingPayload = z.object({
  sensor_id: z.string().regex(/^[A-Z]{2,5}-\d{3,5}$/, "sensor_id must look like NBI-001"),
  timestamp: z.string().datetime({ offset: true }),
  water_level_cm: z.number().finite().nullable(),
  rainfall_mm: z.number().finite().min(0).max(1000).nullable().optional(),
  flow_rate: z.number().finite().nullable().optional(),
  battery_level: z.number().min(0).max(100).nullable().optional(),
  connectivity: z.enum(["online", "degraded", "sensor_error"]).default("online"),
  simulation_mode: z.boolean(),
  message_id: z.string().min(4).max(100).optional(),
}).strict();
export type ReadingPayload = z.infer<typeof ReadingPayload>;

export interface IngestResult { status: number; body: Record<string, unknown> }

const MAX_FUTURE_SKEW_MS = 60_000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function ingestReading(raw: unknown, bearer: string | null): IngestResult {
  ensureWatchdog();
  const parsed = ReadingPayload.safeParse(raw);
  if (!parsed.success) return { status: 400, body: { error: "invalid_payload", details: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) } };
  const p = parsed.data;

  // ---- Authentication ----
  const sensor = repo.getSensorAuth(p.sensor_id);
  if (!sensor || !bearer || !safeEqual(sha256(bearer), sensor.api_key_hash)) {
    repo.logEvent("sensor_auth_failed", "warning", "ingest", `Rejected unauthenticated submission for ${p.sensor_id}`);
    return { status: 401, body: { error: "unauthorized" } };
  }

  // ---- Simulation / live separation ----
  if (p.simulation_mode && config.systemMode === "live") return { status: 422, body: { error: "simulated_readings_rejected_in_live_mode" } };
  if (p.simulation_mode !== !!sensor.is_virtual)
    return { status: 422, body: { error: sensor.is_virtual ? "virtual_sensor_must_flag_simulation_mode" : "physical_sensor_cannot_send_simulated_readings" } };

  // ---- Timestamp validation ----
  const ts = Date.parse(p.timestamp);
  const now = Date.now();
  if (ts - now > MAX_FUTURE_SKEW_MS) return { status: 422, body: { error: "timestamp_in_future" } };
  if (now - ts > MAX_AGE_MS) return { status: 422, body: { error: "timestamp_too_old" } };

  // ---- Value validation (invalid readings are stored & flagged; they count towards fault detection) ----
  const v = validateLevel(p.water_level_cm, sensor.reference_height_cm);
  const deviceFault = p.connectivity === "sensor_error";
  const messageId = p.message_id ?? sha256(`${p.sensor_id}|${p.timestamp}`).slice(0, 32);
  const iso = new Date(ts).toISOString();

  const inserted = repo.insertReading({
    sensorId: p.sensor_id, ts: iso, waterLevelCm: p.water_level_cm, rainfallMm: p.rainfall_mm ?? null, flowRate: p.flow_rate ?? null,
    battery: p.battery_level ?? null, connectivity: p.connectivity, isSimulated: p.simulation_mode, isValid: v.valid && !deviceFault,
    invalidReason: deviceFault ? "device reported sensor_error" : v.reason, messageId,
  });
  if (!inserted) return { status: 409, body: { error: "duplicate_message", message_id: messageId } };

  repo.updateSensorRuntime(p.sensor_id, { connectivity: p.connectivity, battery: p.battery_level ?? null, lastSeenAt: new Date(now).toISOString() });
  const out = evaluateSensor(p.sensor_id, { isSimulated: p.simulation_mode, deviceFault, detectedAt: iso, lastLevelCm: v.valid ? p.water_level_cm : undefined });

  publish("reading", {
    sensorId: p.sensor_id, ts: iso, levelCm: p.water_level_cm, valid: v.valid && !deviceFault, rainfallMm: p.rainfall_mm ?? null,
    state: out?.next, avgCm: out?.avgCm, rateCmMin: out?.rateCmMin, simulated: p.simulation_mode,
  });
  return {
    status: 202,
    body: { accepted: true, valid: v.valid && !deviceFault, invalid_reason: v.reason, message_id: messageId, state: out?.next, avg_cm: out?.avgCm, rate_cm_min: out?.rateCmMin },
  };
}
