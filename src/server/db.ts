// Data-access layer: SQLite via Node's built-in `node:sqlite` (Node >= 22.13).
// All SQL lives in src/server/repo/*. Swapping to PostgreSQL means re-implementing those
// repository functions; nothing else in the app touches SQL directly.
import path from "node:path";
import fs from "node:fs";
import { ensureSeeded } from "./seed";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Stmt {
  run(...params: any[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: any[]): any;
  all(...params: any[]): any[];
}
export interface Db {
  exec(sql: string): void;
  prepare(sql: string): Stmt;
  close(): void;
}

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN','OPERATOR','VIEWER')),
  password_hash TEXT NOT NULL, created_at TEXT NOT NULL
);

-- Monitoring areas (geographical regions subscribers choose; supports expansion to other counties)
CREATE TABLE IF NOT EXISTS areas (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, county TEXT NOT NULL,
  center_lat REAL NOT NULL, center_lng REAL NOT NULL, radius_m REAL NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sensors (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, location_description TEXT NOT NULL, road_name TEXT NOT NULL,
  area_id TEXT NOT NULL REFERENCES areas(id), lat REAL NOT NULL, lng REAL NOT NULL,
  is_virtual INTEGER NOT NULL DEFAULT 1, is_illustrative INTEGER NOT NULL DEFAULT 1,
  api_key_hash TEXT NOT NULL, measurement_interval_s INTEGER NOT NULL, reference_height_cm REAL NOT NULL,
  state TEXT NOT NULL DEFAULT 'UNKNOWN', connectivity TEXT NOT NULL DEFAULT 'unknown', battery REAL,
  last_seen_at TEXT, last_level_cm REAL, last_avg_cm REAL, last_rate_cm_min REAL,
  sim_profile TEXT, enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sensors_area ON sensors(area_id);

CREATE TABLE IF NOT EXISTS sensor_configs (
  sensor_id TEXT PRIMARY KEY REFERENCES sensors(id) ON DELETE CASCADE,
  warning_cm REAL NOT NULL, critical_cm REAL NOT NULL, rate_threshold_cm_min REAL NOT NULL,
  avg_window INTEGER NOT NULL, hysteresis_cm REAL NOT NULL, cooldown_s INTEGER NOT NULL,
  stale_timeout_s INTEGER NOT NULL, hazard_radius_m REAL NOT NULL, pedestrian_buffer_m REAL NOT NULL,
  updated_at TEXT NOT NULL, updated_by TEXT
);

CREATE TABLE IF NOT EXISTS readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
  ts TEXT NOT NULL, received_at TEXT NOT NULL, water_level_cm REAL, rainfall_mm REAL, flow_rate REAL,
  battery REAL, connectivity TEXT, is_simulated INTEGER NOT NULL, is_valid INTEGER NOT NULL,
  invalid_reason TEXT, message_id TEXT NOT NULL,
  UNIQUE (sensor_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_readings_sensor_ts ON readings(sensor_id, ts);
CREATE INDEX IF NOT EXISTS idx_readings_ts ON readings(ts);

CREATE TABLE IF NOT EXISTS risk_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
  from_state TEXT NOT NULL, to_state TEXT NOT NULL, level_cm REAL, avg_cm REAL, rate_cm_min REAL,
  reason TEXT, is_simulated INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_risk_sensor ON risk_changes(sensor_id, created_at);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY, sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE, area_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('OPEN','CLOSED')), peak_state TEXT NOT NULL, peak_level_cm REAL,
  started_at TEXT NOT NULL, ended_at TEXT, is_simulated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_incidents_sensor ON incidents(sensor_id, status);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY, incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
  sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE, area_id TEXT NOT NULL,
  level TEXT NOT NULL, message TEXT NOT NULL, water_level_cm REAL, rate_cm_min REAL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','RESOLVED')), suppressed_reason TEXT,
  is_simulated INTEGER NOT NULL, detected_at TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_sensor ON alerts(sensor_id, level, status);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at);

CREATE TABLE IF NOT EXISTS subscribers (
  id TEXT PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACTIVE','UNSUBSCRIBED')),
  consent_at TEXT, consent_method TEXT, areas_json TEXT NOT NULL DEFAULT '[]',
  prefs_json TEXT NOT NULL DEFAULT '{}', last_inbound_at TEXT, is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id TEXT PRIMARY KEY, alert_id TEXT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  channel TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('QUEUED','SENT','FAILED','SKIPPED')),
  provider_message_id TEXT, error TEXT, created_at TEXT NOT NULL, sent_at TEXT,
  UNIQUE (alert_id, subscriber_id)
);
CREATE INDEX IF NOT EXISTS idx_deliveries_alert ON alert_deliveries(alert_id);

CREATE TABLE IF NOT EXISTS chat_sessions (
  phone TEXT PRIMARY KEY, state TEXT NOT NULL, data_json TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, direction TEXT NOT NULL CHECK (direction IN ('IN','OUT')),
  kind TEXT NOT NULL, body TEXT NOT NULL, meta_json TEXT, channel TEXT NOT NULL, status TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_phone ON chat_messages(phone, id);

CREATE TABLE IF NOT EXISTS route_requests (
  id TEXT PRIMARY KEY, phone TEXT, origin_json TEXT NOT NULL, destination_json TEXT NOT NULL, mode TEXT NOT NULL,
  provider TEXT NOT NULL, candidates INTEGER NOT NULL, passed INTEGER NOT NULL, rejected INTEGER NOT NULL,
  result_json TEXT NOT NULL, error TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routes_created ON route_requests(created_at);

CREATE TABLE IF NOT EXISTS system_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, severity TEXT NOT NULL CHECK (severity IN ('info','warning','error')),
  source TEXT NOT NULL, message TEXT NOT NULL, meta_json TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_created ON system_events(created_at);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);
`;

const g = globalThis as unknown as { __mtaaDb?: Db; __mtaaDbPath?: string };

export function dbPath(): string {
  return process.env.DATABASE_PATH || path.join(process.cwd(), "data", "mtaamove.db");
}

export function openDb(file = dbPath()): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  // getBuiltinModule avoids bundler resolution of the `node:sqlite` builtin.
  const sqlite = (process as any).getBuiltinModule("node:sqlite") as { DatabaseSync: new (f: string) => Db };
  const db = new sqlite.DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Additive migrations for databases created by earlier versions of the prototype. */
function migrate(db: Db) {
  const cols = new Set(db.prepare(`PRAGMA table_info(alert_deliveries)`).all().map((c: { name: string }) => c.name));
  if (!cols.has("delivered_at")) db.exec(`ALTER TABLE alert_deliveries ADD COLUMN delivered_at TEXT`);
  if (!cols.has("read_at")) db.exec(`ALTER TABLE alert_deliveries ADD COLUMN read_at TEXT`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_deliveries_provider ON alert_deliveries(provider_message_id)`);
}

let seeding = false;
export function getDb(): Db {
  if (!g.__mtaaDb || g.__mtaaDbPath !== dbPath()) {
    g.__mtaaDb = openDb();
    g.__mtaaDbPath = dbPath();
    if (!seeding) {
      seeding = true;
      ensureSeeded(); // circular import is safe: only functions are used, at call time
      seeding = false;
    }
  }
  return g.__mtaaDb;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function tx<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
