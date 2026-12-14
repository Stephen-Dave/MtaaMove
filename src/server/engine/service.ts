// Flood detection & alert engine: consumes validated readings, classifies risk, manages incidents,
// alerts and subscriber notifications. Also runs a watchdog that marks silent sensors as STALE.
import { classify, isStale, transitionOf, type Sample } from "./classifier";
import * as repo from "../repo";
import { publish } from "../bus";
import { alertAdapter } from "../messaging/adapter";
import { selectRecipients } from "./targeting";
import { criticalText, operatorFaultText, recoveryText, warningText } from "./messages";
import type { AlertLevel, RiskState, SensorView } from "@/lib/types";
import { config } from "../config";

const HISTORY_FOR_CLASSIFICATION = 20;

export interface EvalOutcome { prev: RiskState; next: RiskState; avgCm: number | null; rateCmMin: number | null; alertsCreated: string[] }

/** Re-evaluate a sensor after a new reading has been stored. */
export function evaluateSensor(sensorId: string, opts: { isSimulated: boolean; deviceFault?: boolean; detectedAt?: string; lastLevelCm?: number | null }): EvalOutcome | null {
  const s = repo.getSensor(sensorId);
  if (!s) return null;
  const rows = repo.recentReadings(sensorId, HISTORY_FOR_CLASSIFICATION);
  const samples: Sample[] = rows.map((r) => ({ ts: Date.parse(r.ts), levelCm: r.water_level_cm ?? NaN, valid: !!r.is_valid }));
  const c = classify(s.state, samples, s.thresholds, !!opts.deviceFault);
  repo.updateSensorRuntime(sensorId, {
    state: c.state, lastAvgCm: c.avgCm, lastRateCmMin: c.rateCmMin,
    ...(opts.lastLevelCm !== undefined ? { lastLevelCm: opts.lastLevelCm } : {}),
  });
  const alertsCreated = applyTransition(s, s.state, c.state, c.avgCm, c.rateCmMin, c.reason, opts.isSimulated, opts.detectedAt ?? new Date().toISOString(), opts.lastLevelCm ?? null);
  return { prev: s.state, next: c.state, avgCm: c.avgCm, rateCmMin: c.rateCmMin, alertsCreated };
}

function applyTransition(s: SensorView, prev: RiskState, next: RiskState, avg: number | null, rate: number | null, reason: string, isSimulated: boolean, detectedAt: string, levelCm: number | null): string[] {
  const t = transitionOf(prev, next);
  const created: string[] = [];
  if (prev !== next) {
    repo.insertRiskChange(s.id, prev, next, levelCm, avg, rate, reason, isSimulated);
    publish("state", { sensorId: s.id, from: prev, to: next, avgCm: avg, rateCmMin: rate, reason });
  }
  switch (t.kind) {
    case "escalate": {
      const incidentId = repo.openIncident(s.id, s.areaId, next, avg, isSimulated);
      const level: AlertLevel = t.to === "CRITICAL" ? "L2_CRITICAL" : "L1_WARNING";
      if (t.to === "CRITICAL") repo.resolveAlerts(s.id, ["L1_WARNING"]); // superseded by Level 2
      const id = raiseAlert(s, level, incidentId, avg, rate, isSimulated, detectedAt);
      if (id) created.push(id);
      break;
    }
    case "downgrade": {
      // Critical -> warning: lift Level 2, keep a (non-broadcast) Level 1 so the hazard stays visible.
      repo.resolveAlerts(s.id, ["L2_CRITICAL"]);
      const incidentId = repo.openIncidentFor(s.id);
      if (!repo.activeAlert(s.id, "L1_WARNING")) {
        const id = repo.createAlert({ incidentId, sensorId: s.id, areaId: s.areaId, level: "L1_WARNING", message: warningText(s, avg, rate, isSimulated), waterLevelCm: avg, rateCmMin: rate, status: "ACTIVE", suppressedReason: "downgraded from critical (not re-broadcast)", isSimulated, detectedAt });
        created.push(id);
        publish("alert", repo.getAlert(id));
      }
      break;
    }
    case "recover":
      created.push(...recover(s, avg, isSimulated, detectedAt));
      break;
    case "restore": {
      repo.resolveAlerts(s.id, ["SENSOR_FAULT", "SENSOR_STALE"]);
      repo.logEvent("sensor_restored", "info", "engine", `Sensor ${s.id} restored — reporting ${next}`);
      // If a flood alert was still open when the sensor went silent, now that data shows normal, recover.
      if (repo.hasActiveFloodAlert(s.id)) created.push(...recover(s, avg, isSimulated, detectedAt));
      break;
    }
    case "fault": {
      const lvl: AlertLevel = t.to === "STALE" ? "SENSOR_STALE" : "SENSOR_FAULT";
      if (!repo.activeAlert(s.id, lvl)) {
        // Fail-safe: active flood alerts are NOT resolved; the location becomes "unknown", never "safe".
        const id = repo.createAlert({ incidentId: repo.openIncidentFor(s.id), sensorId: s.id, areaId: s.areaId, level: lvl, message: operatorFaultText(s, t.to, reason), waterLevelCm: avg, rateCmMin: rate, status: "ACTIVE", suppressedReason: "operator-only alert", isSimulated, detectedAt });
        created.push(id);
        publish("alert", repo.getAlert(id));
        repo.logEvent(t.to === "STALE" ? "sensor_stale" : "sensor_fault", "warning", "engine", operatorFaultText(s, t.to, reason));
      }
      break;
    }
  }
  return created;
}

function recover(s: SensorView, avg: number | null, isSimulated: boolean, detectedAt: string): string[] {
  const incidentId = repo.openIncidentFor(s.id);
  repo.resolveAlerts(s.id, ["L1_WARNING", "L2_CRITICAL", "SENSOR_FAULT", "SENSOR_STALE"]);
  const id = repo.createAlert({ incidentId, sensorId: s.id, areaId: s.areaId, level: "RECOVERY", message: recoveryText(s, avg, isSimulated), waterLevelCm: avg, rateCmMin: null, status: "RESOLVED", isSimulated, detectedAt });
  if (incidentId) repo.closeIncident(incidentId);
  publish("alert", repo.getAlert(id));
  void broadcast(id, incidentId);
  return [id];
}

/** Create a user-facing alert with deduplication and cooldown, then broadcast it. */
function raiseAlert(s: SensorView, level: AlertLevel, incidentId: string, avg: number | null, rate: number | null, isSimulated: boolean, detectedAt: string): string | null {
  if (repo.activeAlert(s.id, level)) return null; // deduplication: already active
  const text = level === "L2_CRITICAL" ? criticalText(s, avg, isSimulated) : warningText(s, avg, rate, isSimulated);
  const last = repo.lastAlertOfLevel(s.id, level);
  const inCooldown = !!last && Date.now() - Date.parse(last.created_at) < s.thresholds.cooldownS * 1000;
  const id = repo.createAlert({
    incidentId, sensorId: s.id, areaId: s.areaId, level, message: text, waterLevelCm: avg, rateCmMin: rate, status: "ACTIVE",
    suppressedReason: inCooldown ? `cooldown (${s.thresholds.cooldownS}s) — not re-broadcast` : null, isSimulated, detectedAt,
  });
  publish("alert", repo.getAlert(id));
  repo.logEvent("alert_created", "warning", "engine", `${level} at ${s.id} (${s.name})${inCooldown ? " — suppressed by cooldown" : ""}`);
  if (!inCooldown) void broadcast(id, incidentId);
  return id;
}

/** Send an alert to every eligible subscriber, recording each delivery attempt. */
export async function broadcast(alertId: string, incidentId: string | null) {
  const alert = repo.getAlert(alertId);
  if (!alert) return;
  const adapter = alertAdapter();
  const notified = alert.level === "RECOVERY" && incidentId ? repo.recipientsOfIncident(incidentId) : [];
  const recipients = selectRecipients(repo.listSubscribers(), alert.areaId, alert.level, notified);
  const sensor = repo.getSensor(alert.sensorId);
  for (const sub of recipients) {
    const dId = repo.createDelivery(alertId, sub.id, adapter.channel);
    if (!dId) continue; // duplicate notification prevented
    if (adapter.channel === "whatsapp" && sub.is_demo) {
      // Seeded demo subscribers have fictitious numbers: never send them to real WhatsApp.
      repo.markDelivery(dId, "SKIPPED", null, "fictitious demo number — not sent to WhatsApp");
      continue;
    }
    try {
      const r = await adapter.send(sub.phone, {
        text: alert.message, kind: "alert", alertLevel: alert.level,
        templateParams: [sensor?.name ?? alert.sensorId, sensor?.roadName ?? "", alert.waterLevelCm?.toFixed(0) ?? ""],
        meta: { alertId, sensorId: alert.sensorId },
      });
      repo.markDelivery(dId, r.ok ? "SENT" : "FAILED", r.providerMessageId, r.error);
      if (!r.ok) repo.logEvent("delivery_failed", "error", "whatsapp", `Alert ${alertId} to ${sub.phone.slice(0, 7)}… failed: ${r.error}`);
    } catch (e) {
      repo.markDelivery(dId, "FAILED", null, e instanceof Error ? e.message : String(e));
    }
  }
  publish("delivery", { alertId, recipients: recipients.length });
}

// ---------------- Watchdog ----------------
const g = globalThis as unknown as { __mtaaWatchdog?: NodeJS.Timeout };
export function checkStaleSensors(now = Date.now()) {
  for (const s of repo.listSensors()) {
    const last = s.lastSeenAt ? Date.parse(s.lastSeenAt) : null;
    if (last === null) continue; // never reported: stays UNKNOWN
    if (isStale(last, now, s.thresholds.staleTimeoutS) && s.state !== "STALE") {
      repo.updateSensorRuntime(s.id, { state: "STALE", connectivity: "offline" });
      applyTransition(s, s.state, "STALE", s.lastAvgCm, s.lastRateCmMin, `No data for more than ${s.thresholds.staleTimeoutS}s`, config.systemMode === "simulation", new Date(now).toISOString(), s.lastLevelCm);
      publish("sensor", { sensorId: s.id, connectivity: "offline" });
    }
  }
}
export function ensureWatchdog() {
  if (g.__mtaaWatchdog) return;
  g.__mtaaWatchdog = setInterval(() => {
    try { checkStaleSensors(); } catch (e) { console.error("[mtaamove] watchdog error", e); }
  }, 5000);
  g.__mtaaWatchdog.unref?.();
}
