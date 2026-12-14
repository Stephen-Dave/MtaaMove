import { getDb } from "../db";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface AnalyticsFilter { from: string; to: string; areaId?: string | null; sensorId?: string | null; severity?: string | null }

export function analytics(f: AnalyticsFilter) {
  const db = getDb();
  const area = f.areaId || null, sensor = f.sensorId || null, sev = f.severity || null;
  const alertWhere = `a.created_at BETWEEN ? AND ? AND (? IS NULL OR a.area_id=?) AND (? IS NULL OR a.sensor_id=?) AND (? IS NULL OR a.level=?)`;
  const aParams = [f.from, f.to, area, area, sensor, sensor, sev, sev];

  const byLevel = db.prepare(`SELECT level, COUNT(*) AS n, SUM(CASE WHEN suppressed_reason IS NULL THEN 1 ELSE 0 END) AS broadcast FROM alerts a WHERE ${alertWhere} GROUP BY level`).all(...aParams);

  const spanMs = Math.max(60_000, Date.parse(f.to) - Date.parse(f.from));
  const bucketS = Math.max(60, Math.round(spanMs / 1000 / 60)); // ~60 buckets
  const overTime = db.prepare(`SELECT CAST((strftime('%s', a.created_at) / ?) AS INTEGER) * ? AS bucket, level, COUNT(*) AS n FROM alerts a WHERE ${alertWhere} GROUP BY bucket, level ORDER BY bucket`)
    .all(bucketS, bucketS, ...aParams);

  const deliveries = db.prepare(`SELECT d.status, COUNT(*) AS n FROM alert_deliveries d JOIN alerts a ON a.id=d.alert_id WHERE ${alertWhere} GROUP BY d.status`).all(...aParams);
  const latency = db.prepare(`SELECT AVG((julianday(d.sent_at) - julianday(a.detected_at)) * 86400.0) AS avg_s, MIN((julianday(d.sent_at) - julianday(a.detected_at)) * 86400.0) AS min_s, MAX((julianday(d.sent_at) - julianday(a.detected_at)) * 86400.0) AS max_s, COUNT(*) AS n
    FROM alert_deliveries d JOIN alerts a ON a.id=d.alert_id WHERE d.status='SENT' AND a.level IN ('L1_WARNING','L2_CRITICAL') AND ${alertWhere}`).get(...aParams);

  const incidents = db.prepare(`SELECT date(i.started_at) AS day, COUNT(*) AS n, SUM(CASE WHEN peak_state='CRITICAL' THEN 1 ELSE 0 END) AS critical FROM incidents i
    WHERE i.started_at BETWEEN ? AND ? AND (? IS NULL OR i.area_id=?) AND (? IS NULL OR i.sensor_id=?) GROUP BY day ORDER BY day`).all(f.from, f.to, area, area, sensor, sensor);
  const incidentsBySensor = db.prepare(`SELECT i.sensor_id, s.name, COUNT(*) AS n FROM incidents i JOIN sensors s ON s.id=i.sensor_id
    WHERE i.started_at BETWEEN ? AND ? AND (? IS NULL OR i.area_id=?) AND (? IS NULL OR i.sensor_id=?) GROUP BY i.sensor_id ORDER BY n DESC`).all(f.from, f.to, area, area, sensor, sensor);

  // Water-level series: chosen sensor, or every sensor in the area (or all), bucketed averages.
  const sensors: { id: string; name: string; warning_cm: number; critical_cm: number }[] = db.prepare(`SELECT s.id, s.name, c.warning_cm, c.critical_cm FROM sensors s JOIN sensor_configs c ON c.sensor_id=s.id WHERE (? IS NULL OR s.id=?) AND (? IS NULL OR s.area_id=?) ORDER BY s.id`).all(sensor, sensor, area, area);
  const levelBucket = Math.max(5, Math.round(spanMs / 1000 / 150));
  const series = sensors.map((s) => ({
    sensorId: s.id, name: s.name, warningCm: s.warning_cm, criticalCm: s.critical_cm,
    points: db.prepare(`SELECT CAST((strftime('%s', ts) / ?) AS INTEGER) * ? AS bucket, AVG(water_level_cm) AS level, MAX(is_simulated) AS simulated FROM readings
      WHERE sensor_id=? AND is_valid=1 AND ts BETWEEN ? AND ? GROUP BY bucket ORDER BY bucket`).all(levelBucket, levelBucket, s.id, f.from, f.to),
  }));

  const readingStats = db.prepare(`SELECT COUNT(*) AS total, SUM(is_valid) AS valid, SUM(is_simulated) AS simulated FROM readings r JOIN sensors s ON s.id=r.sensor_id
    WHERE r.ts BETWEEN ? AND ? AND (? IS NULL OR s.area_id=?) AND (? IS NULL OR r.sensor_id=?)`).get(f.from, f.to, area, area, sensor, sensor);

  return { bucketS, byLevel, overTime, deliveries, latency, incidents, incidentsBySensor, series, readingStats };
}

export function alertsForExport(f: AnalyticsFilter) {
  return getDb().prepare(`SELECT a.created_at, a.detected_at, a.id, a.level, a.status, a.sensor_id, s.name AS sensor_name, a.area_id, a.water_level_cm, a.rate_cm_min, a.suppressed_reason, a.is_simulated, a.resolved_at,
      (SELECT COUNT(*) FROM alert_deliveries d WHERE d.alert_id=a.id AND d.status='SENT') AS delivered,
      (SELECT COUNT(*) FROM alert_deliveries d WHERE d.alert_id=a.id AND d.status='FAILED') AS failed
    FROM alerts a JOIN sensors s ON s.id=a.sensor_id WHERE a.created_at BETWEEN ? AND ? AND (? IS NULL OR a.area_id=?) AND (? IS NULL OR a.sensor_id=?) AND (? IS NULL OR a.level=?) ORDER BY a.created_at`)
    .all(f.from, f.to, f.areaId || null, f.areaId || null, f.sensorId || null, f.sensorId || null, f.severity || null, f.severity || null);
}

export function deliveriesForExport(f: AnalyticsFilter) {
  return getDb().prepare(`SELECT d.created_at, d.sent_at, d.alert_id, a.level, a.sensor_id, d.channel, d.status, d.error,
      substr(sub.phone,1,5) || '***' || substr(sub.phone,-3) AS phone_masked,
      ROUND((julianday(d.sent_at) - julianday(a.detected_at)) * 86400.0, 2) AS detection_to_send_s
    FROM alert_deliveries d JOIN alerts a ON a.id=d.alert_id JOIN subscribers sub ON sub.id=d.subscriber_id
    WHERE a.created_at BETWEEN ? AND ? AND (? IS NULL OR a.area_id=?) AND (? IS NULL OR a.sensor_id=?) AND (? IS NULL OR a.level=?) ORDER BY d.created_at`)
    .all(f.from, f.to, f.areaId || null, f.areaId || null, f.sensorId || null, f.sensorId || null, f.severity || null, f.severity || null);
}
