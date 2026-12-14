// Sensor ingestion endpoint — used by virtual sensors today and by physical ESP32 devices later.
// Auth: `Authorization: Bearer <sensor api key>`. See README "API reference".
import { ingestReading } from "@/server/ingest";
import { json, err, clientIp } from "@/server/http";
import { rateLimit } from "@/server/security";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`ingest-ip:${ip}`, 600, 20)) return err(429, "rate_limited");
  let body: unknown;
  try { body = await req.json(); } catch { return err(400, "invalid_json"); }
  const sid = typeof body === "object" && body && "sensor_id" in body ? String((body as { sensor_id: unknown }).sensor_id) : "?";
  if (!rateLimit(`ingest-sensor:${sid}`, 30, 2)) return err(429, "rate_limited");
  const auth = req.headers.get("authorization");
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  try {
    const r = ingestReading(body, bearer);
    return json(r.body, r.status);
  } catch (e) {
    console.error("[mtaamove] ingest error", e);
    return err(500, "internal_error");
  }
}
