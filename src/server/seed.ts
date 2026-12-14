import { getDb, nowIso } from "./db";
import { AREAS, DEMO_SUBSCRIBERS, SENSOR_SEEDS, pointOnEdge, roadNameForSensor } from "@/lib/nairobi-data";
import { deriveSensorKey, hashPassword, newId, sha256 } from "./security";
import { config } from "./config";

export const DEMO_USERS = [
  { email: "admin@mtaamove.local", name: "Demo Administrator", role: "ADMIN", envPw: "ADMIN_PASSWORD", demoPw: "mtaamove-admin" },
  { email: "operator@mtaamove.local", name: "Demo Operator", role: "OPERATOR", envPw: "OPERATOR_PASSWORD", demoPw: "mtaamove-operator" },
  { email: "viewer@mtaamove.local", name: "Demo Viewer", role: "VIEWER", envPw: "VIEWER_PASSWORD", demoPw: "mtaamove-viewer" },
] as const;

export function ensureSeeded() {
  const db = getDb();
  const has = db.prepare(`SELECT COUNT(*) AS n FROM areas`).get();
  if (has.n > 0) return;
  const now = nowIso();
  db.exec("BEGIN");
  try {
    const ia = db.prepare(`INSERT INTO areas (id, name, county, center_lat, center_lng, radius_m, created_at) VALUES (?,?,?,?,?,?,?)`);
    for (const a of AREAS) ia.run(a.id, a.name, a.county, a.center.lat, a.center.lng, a.radiusM, now);

    const is = db.prepare(`INSERT INTO sensors (id, name, location_description, road_name, area_id, lat, lng, is_virtual, is_illustrative, api_key_hash, measurement_interval_s, reference_height_cm, state, connectivity, sim_profile, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,1,1,?,?,?,'UNKNOWN','unknown',?,?,?)`);
    const ic = db.prepare(`INSERT INTO sensor_configs (sensor_id, warning_cm, critical_cm, rate_threshold_cm_min, avg_window, hysteresis_cm, cooldown_s, stale_timeout_s, hazard_radius_m, pedestrian_buffer_m, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?, 'seed')`);
    for (const s of SENSOR_SEEDS) {
      const p = pointOnEdge(s.edgeId, s.t);
      is.run(s.id, s.name, s.locationDescription, roadNameForSensor(s), s.areaId, p.lat, p.lng, sha256(deriveSensorKey(s.id)), s.intervalS, s.referenceHeightCm, JSON.stringify(s.sim), now, now);
      const t = s.thresholds;
      ic.run(s.id, t.warningCm, t.criticalCm, t.rateThresholdCmMin, t.avgWindow, t.hysteresisCm, t.cooldownS, t.staleTimeoutS, t.hazardRadiusM, t.pedestrianBufferM, now);
    }

    const isub = db.prepare(`INSERT INTO subscribers (id, phone, name, status, consent_at, consent_method, areas_json, prefs_json, is_demo, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)`);
    for (const s of DEMO_SUBSCRIBERS) {
      isub.run(newId("sub"), s.phone, s.name, s.status, s.status === "ACTIVE" ? now : null, s.status === "ACTIVE" ? "demo-seed (fictitious number)" : null,
        JSON.stringify(s.areas), JSON.stringify({ warnings: true, critical: true, recovery: true }), now, now);
    }

    const iu = db.prepare(`INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?,?,?,?,?,?)`);
    for (const u of DEMO_USERS) {
      const pw = process.env[u.envPw] || (config.systemMode === "live" ? null : u.demoPw);
      if (!pw) continue; // in live mode, accounts without an explicit password are not created
      iu.run(newId("usr"), u.email, u.name, u.role, hashPassword(pw), now);
    }

    db.prepare(`INSERT INTO system_events (type, severity, source, message, created_at) VALUES ('seed','info','system','Database initialised with illustrative Nairobi sensors and demo subscribers', ?)`).run(now);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
