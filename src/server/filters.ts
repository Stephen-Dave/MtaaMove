export function parseFilter(q: URLSearchParams) {
  const to = q.get("to") ? new Date(q.get("to")!).toISOString() : new Date().toISOString();
  const from = q.get("from") ? new Date(q.get("from")!).toISOString() : new Date(Date.now() - 6 * 3600_000).toISOString();
  return { from, to, areaId: q.get("area") || null, sensorId: q.get("sensor") || null, severity: q.get("severity") || null };
}
