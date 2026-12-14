// Repository layer — the only place that issues SQL.
import { getDb, nowIso } from "../db";
import { newId } from "../security";
import { publish } from "../bus";
import type { AlertLevel, AlertView, RiskState, SensorThresholds, SensorView } from "@/lib/types";
import type { SimProfile } from "@/lib/nairobi-data";

/* eslint-disable @typescript-eslint/no-explicit-any */
const db = () => getDb();
const b = (v: unknown) => (v ? 1 : 0);

// ---------------- System events ----------------
export function logEvent(type: string, severity: "info" | "warning" | "error", source: string, message: string, meta?: unknown) {
  const created = nowIso();
  db().prepare(`INSERT INTO system_events (type, severity, source, message, meta_json, created_at) VALUES (?,?,?,?,?,?)`)
    .run(type, severity, source, message, meta ? JSON.stringify(meta) : null, created);
  if (severity === "error") console.error(`[mtaamove:${source}] ${message}`);
  publish("event", { type, severity, source, message, created_at: created });
}
export function listEvents(limit = 100) {
  return db().prepare(`SELECT * FROM system_events ORDER BY id DESC LIMIT ?`).all(limit);
}

// ---------------- Settings ----------------
export function getSetting<T>(key: string, fallback: T): T {
  const r = db().prepare(`SELECT value_json FROM settings WHERE key=?`).get(key);
  return r ? (JSON.parse(r.value_json) as T) : fallback;
}
export function setSetting(key: string, value: unknown) {
  db().prepare(`INSERT INTO settings (key, value_json, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`)
    .run(key, JSON.stringify(value), nowIso());
}

// ---------------- Areas ----------------
export function listAreas(): { id: string; name: string; county: string; center_lat: number; center_lng: number; radius_m: number }[] {
  return db().prepare(`SELECT * FROM areas ORDER BY name`).all();
}

// ---------------- Sensors ----------------
function toSensorView(r: any): SensorView {
  return {
    id: r.id, name: r.name, locationDescription: r.location_description, roadName: r.road_name,
    areaId: r.area_id, areaName: r.area_name ?? r.area_id, lat: r.lat, lng: r.lng,
    isVirtual: !!r.is_virtual, isIllustrative: !!r.is_illustrative,
    measurementIntervalS: r.measurement_interval_s, referenceHeightCm: r.reference_height_cm,
    state: r.state, connectivity: r.connectivity, battery: r.battery, lastSeenAt: r.last_seen_at,
    lastLevelCm: r.last_level_cm, lastAvgCm: r.last_avg_cm, lastRateCmMin: r.last_rate_cm_min,
    thresholds: {
      warningCm: r.warning_cm, criticalCm: r.critical_cm, rateThresholdCmMin: r.rate_threshold_cm_min,
      avgWindow: r.avg_window, hysteresisCm: r.hysteresis_cm, cooldownS: r.cooldown_s,
      staleTimeoutS: r.stale_timeout_s, hazardRadiusM: r.hazard_radius_m, pedestrianBufferM: r.pedestrian_buffer_m,
    },
  };
}
const SENSOR_SELECT = `SELECT s.*, a.name AS area_name, c.* FROM sensors s JOIN areas a ON a.id=s.area_id JOIN sensor_configs c ON c.sensor_id=s.id`;

export function listSensors(): SensorView[] {
  return db().prepare(`${SENSOR_SELECT} WHERE s.enabled=1 ORDER BY s.id`).all().map(toSensorView);
}
export function getSensor(id: string): SensorView | null {
  const r = db().prepare(`${SENSOR_SELECT} WHERE s.id=?`).get(id);
  return r ? toSensorView(r) : null;
}
export function getSensorAuth(id: string): { id: string; api_key_hash: string; is_virtual: number; reference_height_cm: number } | null {
  return db().prepare(`SELECT id, api_key_hash, is_virtual, reference_height_cm FROM sensors WHERE id=? AND enabled=1`).get(id) ?? null;
}
export function getSimProfiles(): { id: string; sim: SimProfile | null; intervalS: number; referenceHeightCm: number; name: string }[] {
  return db().prepare(`SELECT id, name, sim_profile, measurement_interval_s, reference_height_cm FROM sensors WHERE enabled=1 AND is_virtual=1 ORDER BY id`).all()
    .map((r: any) => ({ id: r.id, name: r.name, sim: r.sim_profile ? JSON.parse(r.sim_profile) : null, intervalS: r.measurement_interval_s, referenceHeightCm: r.reference_height_cm }));
}

export function updateSensorRuntime(id: string, f: { state?: RiskState; connectivity?: string; battery?: number | null; lastSeenAt?: string; lastLevelCm?: number | null; lastAvgCm?: number | null; lastRateCmMin?: number | null }) {
  const cur = db().prepare(`SELECT * FROM sensors WHERE id=?`).get(id);
  if (!cur) return;
  db().prepare(`UPDATE sensors SET state=?, connectivity=?, battery=?, last_seen_at=?, last_level_cm=?, last_avg_cm=?, last_rate_cm_min=?, updated_at=? WHERE id=?`).run(
    f.state ?? cur.state, f.connectivity ?? cur.connectivity, f.battery !== undefined ? f.battery : cur.battery,
    f.lastSeenAt ?? cur.last_seen_at, f.lastLevelCm !== undefined ? f.lastLevelCm : cur.last_level_cm,
    f.lastAvgCm !== undefined ? f.lastAvgCm : cur.last_avg_cm, f.lastRateCmMin !== undefined ? f.lastRateCmMin : cur.last_rate_cm_min,
    nowIso(), id);
}

export function updateSensorConfig(id: string, t: SensorThresholds, by: string) {
  db().prepare(`UPDATE sensor_configs SET warning_cm=?, critical_cm=?, rate_threshold_cm_min=?, avg_window=?, hysteresis_cm=?, cooldown_s=?, stale_timeout_s=?, hazard_radius_m=?, pedestrian_buffer_m=?, updated_at=?, updated_by=? WHERE sensor_id=?`)
    .run(t.warningCm, t.criticalCm, t.rateThresholdCmMin, t.avgWindow, t.hysteresisCm, t.cooldownS, t.staleTimeoutS, t.hazardRadiusM, t.pedestrianBufferM, nowIso(), by, id);
}
export function updateSensorMeta(id: string, f: { name?: string; locationDescription?: string; measurementIntervalS?: number; referenceHeightCm?: number }) {
  const cur = db().prepare(`SELECT * FROM sensors WHERE id=?`).get(id);
  if (!cur) return;
  db().prepare(`UPDATE sensors SET name=?, location_description=?, measurement_interval_s=?, reference_height_cm=?, updated_at=? WHERE id=?`)
    .run(f.name ?? cur.name, f.locationDescription ?? cur.location_description, f.measurementIntervalS ?? cur.measurement_interval_s, f.referenceHeightCm ?? cur.reference_height_cm, nowIso(), id);
}
export function setSensorKeyHash(id: string, hash: string) {
  db().prepare(`UPDATE sensors SET api_key_hash=?, updated_at=? WHERE id=?`).run(hash, nowIso(), id);
}

// ---------------- Readings ----------------
export interface ReadingInsert {
  sensorId: string; ts: string; waterLevelCm: number | null; rainfallMm: number | null; flowRate: number | null;
  battery: number | null; connectivity: string | null; isSimulated: boolean; isValid: boolean; invalidReason: string | null; messageId: string;
}
/** Returns false if the message is a duplicate (same sensor + message id). */
export function insertReading(r: ReadingInsert): boolean {
  const res = db().prepare(`INSERT OR IGNORE INTO readings (sensor_id, ts, received_at, water_level_cm, rainfall_mm, flow_rate, battery, connectivity, is_simulated, is_valid, invalid_reason, message_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(r.sensorId, r.ts, nowIso(), r.waterLevelCm, r.rainfallMm, r.flowRate, r.battery, r.connectivity, b(r.isSimulated), b(r.isValid), r.invalidReason, r.messageId);
  return Number(res.changes) > 0;
}
export function recentReadings(sensorId: string, limit: number): { ts: string; water_level_cm: number | null; is_valid: number }[] {
  return db().prepare(`SELECT ts, water_level_cm, is_valid FROM readings WHERE sensor_id=? ORDER BY ts DESC, id DESC LIMIT ?`).all(sensorId, limit).reverse();
}
export function readingHistory(sensorId: string, sinceIso: string, maxPoints = 600) {
  const rows = db().prepare(`SELECT ts, water_level_cm, rainfall_mm, is_valid, is_simulated FROM readings WHERE sensor_id=? AND ts>=? ORDER BY ts`).all(sensorId, sinceIso);
  if (rows.length <= maxPoints) return rows;
  const step = Math.ceil(rows.length / maxPoints);
  return rows.filter((_: unknown, i: number) => i % step === 0 || i === rows.length - 1);
}
export function readingsForExport(f: { from: string; to: string; sensorId?: string; areaId?: string }) {
  return db().prepare(`SELECT r.ts, r.sensor_id, s.name AS sensor_name, s.area_id, r.water_level_cm, r.rainfall_mm, r.flow_rate, r.battery, r.connectivity, r.is_valid, r.invalid_reason, r.is_simulated
    FROM readings r JOIN sensors s ON s.id=r.sensor_id WHERE r.ts BETWEEN ? AND ? AND (? IS NULL OR r.sensor_id=?) AND (? IS NULL OR s.area_id=?) ORDER BY r.ts LIMIT 200000`)
    .all(f.from, f.to, f.sensorId ?? null, f.sensorId ?? null, f.areaId ?? null, f.areaId ?? null);
}

// ---------------- Risk changes ----------------
export function insertRiskChange(sensorId: string, from: RiskState, to: RiskState, levelCm: number | null, avg: number | null, rate: number | null, reason: string, isSimulated: boolean) {
  db().prepare(`INSERT INTO risk_changes (sensor_id, from_state, to_state, level_cm, avg_cm, rate_cm_min, reason, is_simulated, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(sensorId, from, to, levelCm, avg, rate, reason, b(isSimulated), nowIso());
}
export function listRiskChanges(limit = 100, sensorId?: string) {
  return db().prepare(`SELECT rc.*, s.name AS sensor_name FROM risk_changes rc JOIN sensors s ON s.id=rc.sensor_id WHERE (? IS NULL OR rc.sensor_id=?) ORDER BY rc.id DESC LIMIT ?`)
    .all(sensorId ?? null, sensorId ?? null, limit);
}

// ---------------- Incidents ----------------
export function openIncident(sensorId: string, areaId: string, state: RiskState, levelCm: number | null, isSimulated: boolean): string {
  const existing = db().prepare(`SELECT id FROM incidents WHERE sensor_id=? AND status='OPEN'`).get(sensorId);
  if (existing) { bumpIncident(existing.id, state, levelCm); return existing.id; }
  const id = newId("inc");
  db().prepare(`INSERT INTO incidents (id, sensor_id, area_id, status, peak_state, peak_level_cm, started_at, is_simulated) VALUES (?,?,?,'OPEN',?,?,?,?)`)
    .run(id, sensorId, areaId, state, levelCm, nowIso(), b(isSimulated));
  return id;
}
export function bumpIncident(id: string, state: RiskState, levelCm: number | null) {
  db().prepare(`UPDATE incidents SET peak_state = CASE WHEN ?='CRITICAL' THEN 'CRITICAL' ELSE peak_state END, peak_level_cm = MAX(COALESCE(peak_level_cm,0), COALESCE(?,0)) WHERE id=?`).run(state, levelCm, id);
}
export function openIncidentFor(sensorId: string): string | null {
  return db().prepare(`SELECT id FROM incidents WHERE sensor_id=? AND status='OPEN'`).get(sensorId)?.id ?? null;
}
export function closeIncident(id: string) {
  db().prepare(`UPDATE incidents SET status='CLOSED', ended_at=? WHERE id=?`).run(nowIso(), id);
}
export function listIncidents(limit = 100) {
  return db().prepare(`SELECT i.*, s.name AS sensor_name FROM incidents i JOIN sensors s ON s.id=i.sensor_id ORDER BY i.started_at DESC LIMIT ?`).all(limit);
}

// ---------------- Alerts ----------------
function toAlertView(r: any): AlertView {
  return {
    id: r.id, level: r.level, sensorId: r.sensor_id, sensorName: r.sensor_name, areaId: r.area_id, areaName: r.area_name,
    message: r.message, waterLevelCm: r.water_level_cm, rateCmMin: r.rate_cm_min, status: r.status,
    suppressedReason: r.suppressed_reason, isSimulated: !!r.is_simulated, detectedAt: r.detected_at,
    createdAt: r.created_at, resolvedAt: r.resolved_at,
    deliveries: r.d_total !== undefined ? { total: r.d_total ?? 0, sent: r.d_sent ?? 0, failed: r.d_failed ?? 0, queued: r.d_queued ?? 0 } : undefined,
  };
}
export function createAlert(a: { incidentId: string | null; sensorId: string; areaId: string; level: AlertLevel; message: string; waterLevelCm: number | null; rateCmMin: number | null; status: "ACTIVE" | "RESOLVED"; suppressedReason?: string | null; isSimulated: boolean; detectedAt: string }): string {
  const id = newId("alr");
  db().prepare(`INSERT INTO alerts (id, incident_id, sensor_id, area_id, level, message, water_level_cm, rate_cm_min, status, suppressed_reason, is_simulated, detected_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, a.incidentId, a.sensorId, a.areaId, a.level, a.message, a.waterLevelCm, a.rateCmMin, a.status, a.suppressedReason ?? null, b(a.isSimulated), a.detectedAt, nowIso());
  return id;
}
export function activeAlert(sensorId: string, level: AlertLevel): { id: string } | null {
  return db().prepare(`SELECT id FROM alerts WHERE sensor_id=? AND level=? AND status='ACTIVE' ORDER BY created_at DESC LIMIT 1`).get(sensorId, level) ?? null;
}
export function lastAlertOfLevel(sensorId: string, level: AlertLevel): { id: string; created_at: string; suppressed_reason: string | null } | null {
  return db().prepare(`SELECT id, created_at, suppressed_reason FROM alerts WHERE sensor_id=? AND level=? AND suppressed_reason IS NULL ORDER BY created_at DESC LIMIT 1`).get(sensorId, level) ?? null;
}
export function resolveAlerts(sensorId: string, levels: AlertLevel[]) {
  const q = `UPDATE alerts SET status='RESOLVED', resolved_at=? WHERE sensor_id=? AND status='ACTIVE' AND level IN (${levels.map(() => "?").join(",")})`;
  db().prepare(q).run(nowIso(), sensorId, ...levels);
}
export function hasActiveFloodAlert(sensorId: string): boolean {
  return !!db().prepare(`SELECT 1 FROM alerts WHERE sensor_id=? AND status='ACTIVE' AND level IN ('L1_WARNING','L2_CRITICAL') LIMIT 1`).get(sensorId);
}
const ALERT_SELECT = `SELECT al.*, s.name AS sensor_name, ar.name AS area_name,
  (SELECT COUNT(*) FROM alert_deliveries d WHERE d.alert_id=al.id) AS d_total,
  (SELECT COUNT(*) FROM alert_deliveries d WHERE d.alert_id=al.id AND d.status='SENT') AS d_sent,
  (SELECT COUNT(*) FROM alert_deliveries d WHERE d.alert_id=al.id AND d.status='FAILED') AS d_failed,
  (SELECT COUNT(*) FROM alert_deliveries d WHERE d.alert_id=al.id AND d.status='QUEUED') AS d_queued
  FROM alerts al JOIN sensors s ON s.id=al.sensor_id JOIN areas ar ON ar.id=al.area_id`;
export function listAlerts(f: { status?: string; level?: string; sensorId?: string; areaId?: string; from?: string; to?: string; limit?: number } = {}): AlertView[] {
  return db().prepare(`${ALERT_SELECT} WHERE (? IS NULL OR al.status=?) AND (? IS NULL OR al.level=?) AND (? IS NULL OR al.sensor_id=?) AND (? IS NULL OR al.area_id=?) AND (? IS NULL OR al.created_at>=?) AND (? IS NULL OR al.created_at<=?) ORDER BY al.created_at DESC LIMIT ?`)
    .all(f.status ?? null, f.status ?? null, f.level ?? null, f.level ?? null, f.sensorId ?? null, f.sensorId ?? null, f.areaId ?? null, f.areaId ?? null, f.from ?? null, f.from ?? null, f.to ?? null, f.to ?? null, f.limit ?? 200)
    .map(toAlertView);
}
export function getAlert(id: string): AlertView | null {
  const r = db().prepare(`${ALERT_SELECT} WHERE al.id=?`).get(id);
  return r ? toAlertView(r) : null;
}
export function recipientsOfIncident(incidentId: string): string[] {
  return db().prepare(`SELECT DISTINCT d.subscriber_id FROM alert_deliveries d JOIN alerts a ON a.id=d.alert_id WHERE a.incident_id=? AND d.status='SENT'`).all(incidentId).map((r: any) => r.subscriber_id);
}

// ---------------- Deliveries ----------------
export function createDelivery(alertId: string, subscriberId: string, channel: string): string | null {
  const id = newId("dlv");
  const res = db().prepare(`INSERT OR IGNORE INTO alert_deliveries (id, alert_id, subscriber_id, channel, status, created_at) VALUES (?,?,?,?, 'QUEUED', ?)`)
    .run(id, alertId, subscriberId, channel, nowIso());
  return Number(res.changes) > 0 ? id : null; // null => duplicate notification prevented
}
export function markDelivery(id: string, status: "SENT" | "FAILED" | "SKIPPED", providerMessageId: string | null, error: string | null) {
  db().prepare(`UPDATE alert_deliveries SET status=?, provider_message_id=?, error=?, sent_at=? WHERE id=?`)
    .run(status, providerMessageId, error, status === "SENT" ? nowIso() : null, id);
}
/** Apply a WhatsApp status webhook (sent / delivered / read / failed) to the matching delivery and chat message. */
export function applyMessageStatus(providerId: string, status: string, at: string | null, error: string | null): boolean {
  const when = at ?? nowIso();
  let changed = 0;
  if (status === "delivered") changed = Number(db().prepare(`UPDATE alert_deliveries SET delivered_at=COALESCE(delivered_at, ?) WHERE provider_message_id=?`).run(when, providerId).changes);
  else if (status === "read") changed = Number(db().prepare(`UPDATE alert_deliveries SET read_at=COALESCE(read_at, ?), delivered_at=COALESCE(delivered_at, ?) WHERE provider_message_id=?`).run(when, when, providerId).changes);
  else if (status === "failed") changed = Number(db().prepare(`UPDATE alert_deliveries SET status='FAILED', error=? WHERE provider_message_id=?`).run(error ?? "failed (reported by Meta)", providerId).changes);
  const label = status === "failed" ? `failed${error ? `: ${error}` : ""}` : status;
  db().prepare(`UPDATE chat_messages SET status=? WHERE json_extract(meta_json, '$.wamid')=?`).run(label, providerId);
  publish("delivery", { providerId, status });
  publish("chat", { providerId, status });
  return changed > 0;
}

export function listDeliveries(alertId: string) {
  return db().prepare(`SELECT d.*, s.phone, s.name FROM alert_deliveries d JOIN subscribers s ON s.id=d.subscriber_id WHERE d.alert_id=? ORDER BY d.created_at`).all(alertId);
}

// ---------------- Subscribers ----------------
export interface SubscriberRow { id: string; phone: string; name: string | null; status: "PENDING" | "ACTIVE" | "UNSUBSCRIBED"; consent_at: string | null; consent_method: string | null; areas: string[]; prefs: SubscriberPrefs; last_inbound_at: string | null; is_demo: number; created_at: string; updated_at: string }
export interface SubscriberPrefs { warnings: boolean; critical: boolean; recovery: boolean }
export const DEFAULT_PREFS: SubscriberPrefs = { warnings: true, critical: true, recovery: true };
function toSub(r: any): SubscriberRow {
  return { ...r, areas: JSON.parse(r.areas_json || "[]"), prefs: { ...DEFAULT_PREFS, ...JSON.parse(r.prefs_json || "{}") } };
}
export function listSubscribers(): SubscriberRow[] {
  return db().prepare(`SELECT * FROM subscribers ORDER BY created_at DESC`).all().map(toSub);
}
export function getSubscriberByPhone(phone: string): SubscriberRow | null {
  const r = db().prepare(`SELECT * FROM subscribers WHERE phone=?`).get(phone);
  return r ? toSub(r) : null;
}
export function getSubscriber(id: string): SubscriberRow | null {
  const r = db().prepare(`SELECT * FROM subscribers WHERE id=?`).get(id);
  return r ? toSub(r) : null;
}
export function upsertSubscriber(s: { phone: string; name?: string | null; status: SubscriberRow["status"]; areas?: string[]; prefs?: Partial<SubscriberPrefs>; consentMethod?: string | null; isDemo?: boolean }): SubscriberRow {
  const cur = getSubscriberByPhone(s.phone);
  const now = nowIso();
  if (!cur) {
    db().prepare(`INSERT INTO subscribers (id, phone, name, status, consent_at, consent_method, areas_json, prefs_json, is_demo, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(newId("sub"), s.phone, s.name ?? null, s.status, s.status === "ACTIVE" ? now : null, s.status === "ACTIVE" ? s.consentMethod ?? null : null,
        JSON.stringify(s.areas ?? []), JSON.stringify({ ...DEFAULT_PREFS, ...(s.prefs ?? {}) }), b(s.isDemo), now, now);
  } else {
    const becameActive = s.status === "ACTIVE" && cur.status !== "ACTIVE";
    db().prepare(`UPDATE subscribers SET name=?, status=?, consent_at=?, consent_method=?, areas_json=?, prefs_json=?, updated_at=? WHERE id=?`)
      .run(s.name !== undefined ? s.name : cur.name, s.status,
        becameActive ? now : s.status === "ACTIVE" ? cur.consent_at : cur.consent_at,
        becameActive ? s.consentMethod ?? null : cur.consent_method,
        JSON.stringify(s.areas ?? cur.areas), JSON.stringify({ ...cur.prefs, ...(s.prefs ?? {}) }), now, cur.id);
  }
  return getSubscriberByPhone(s.phone)!;
}
export function touchInbound(phone: string) {
  db().prepare(`UPDATE subscribers SET last_inbound_at=? WHERE phone=?`).run(nowIso(), phone);
}
export function deleteSubscriber(id: string) {
  db().prepare(`DELETE FROM subscribers WHERE id=?`).run(id);
}

// ---------------- Chat ----------------
export function getChatSession(phone: string): { state: string; data: Record<string, any> } {
  const r = db().prepare(`SELECT * FROM chat_sessions WHERE phone=?`).get(phone);
  return r ? { state: r.state, data: JSON.parse(r.data_json) } : { state: "IDLE", data: {} };
}
export function saveChatSession(phone: string, state: string, data: Record<string, any>) {
  db().prepare(`INSERT INTO chat_sessions (phone, state, data_json, updated_at) VALUES (?,?,?,?) ON CONFLICT(phone) DO UPDATE SET state=excluded.state, data_json=excluded.data_json, updated_at=excluded.updated_at`)
    .run(phone, state, JSON.stringify(data), nowIso());
}
export function insertChatMessage(m: { phone: string; direction: "IN" | "OUT"; kind: string; body: string; meta?: unknown; channel: string; status?: string }) {
  const created = nowIso();
  const res = db().prepare(`INSERT INTO chat_messages (phone, direction, kind, body, meta_json, channel, status, created_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(m.phone, m.direction, m.kind, m.body, m.meta ? JSON.stringify(m.meta) : null, m.channel, m.status ?? null, created);
  const row = { id: Number(res.lastInsertRowid), phone: m.phone, direction: m.direction, kind: m.kind, body: m.body, meta: m.meta ?? null, channel: m.channel, status: m.status ?? null, created_at: created };
  publish("chat", row);
  return row;
}
export function listChatMessages(phone: string, limit = 200) {
  return db().prepare(`SELECT * FROM chat_messages WHERE phone=? ORDER BY id DESC LIMIT ?`).all(phone, limit).reverse()
    .map((r: any) => ({ ...r, meta: r.meta_json ? JSON.parse(r.meta_json) : null }));
}
export function listChatThreads() {
  return db().prepare(`SELECT phone, MAX(id) AS last_id, COUNT(*) AS n, MAX(created_at) AS last_at FROM chat_messages GROUP BY phone ORDER BY last_id DESC`).all();
}

// ---------------- Route requests ----------------
export function insertRouteRequest(r: { phone: string | null; origin: unknown; destination: unknown; mode: string; provider: string; candidates: number; passed: number; rejected: number; result: unknown; error?: string | null }) {
  const id = newId("rte");
  db().prepare(`INSERT INTO route_requests (id, phone, origin_json, destination_json, mode, provider, candidates, passed, rejected, result_json, error, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, r.phone, JSON.stringify(r.origin), JSON.stringify(r.destination), r.mode, r.provider, r.candidates, r.passed, r.rejected, JSON.stringify(r.result), r.error ?? null, nowIso());
  return id;
}
export function listRouteRequests(limit = 50) {
  return db().prepare(`SELECT id, phone, origin_json, destination_json, mode, provider, candidates, passed, rejected, error, created_at FROM route_requests ORDER BY created_at DESC LIMIT ?`).all(limit);
}

// ---------------- Users ----------------
export function getUserByEmail(email: string) {
  return db().prepare(`SELECT * FROM users WHERE email=?`).get(email.toLowerCase()) ?? null;
}
export function listUsers() {
  return db().prepare(`SELECT id, email, name, role, created_at FROM users ORDER BY created_at`).all();
}

// ---------------- Maintenance ----------------
/** Clears operational (simulated) history: readings, alerts, incidents, deliveries, chats, routes, events. */
export function clearOperationalData() {
  const d = db();
  d.exec(`DELETE FROM alert_deliveries; DELETE FROM alerts; DELETE FROM incidents; DELETE FROM risk_changes; DELETE FROM readings;
          DELETE FROM chat_messages; DELETE FROM chat_sessions; DELETE FROM route_requests; DELETE FROM system_events;`);
  d.prepare(`UPDATE sensors SET state='UNKNOWN', connectivity='unknown', last_seen_at=NULL, last_level_cm=NULL, last_avg_cm=NULL, last_rate_cm_min=NULL, updated_at=?`).run(nowIso());
}
