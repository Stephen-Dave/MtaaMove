import { listAlerts } from "@/server/repo";
import { guard, json } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const q = new URL(req.url).searchParams;
  const v = (k: string) => q.get(k) || undefined;
  return json({ alerts: listAlerts({ status: v("status"), level: v("level"), sensorId: v("sensor"), areaId: v("area"), from: v("from"), to: v("to"), limit: Math.min(1000, Number(q.get("limit") ?? 200)) }) });
}
