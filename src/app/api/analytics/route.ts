import { analytics } from "@/server/repo/analytics";
import { listAreas, listSensors } from "@/server/repo";
import { guard, json } from "@/server/http";
import { parseFilter } from "@/server/filters";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const f = parseFilter(new URL(req.url).searchParams);
  const sensors = listSensors();
  return json({
    filter: f, ...analytics(f),
    sensorStatus: { total: sensors.length, operational: sensors.filter((x) => ["NORMAL", "WARNING", "CRITICAL"].includes(x.state)).length, offline: sensors.filter((x) => !["NORMAL", "WARNING", "CRITICAL"].includes(x.state)).length, critical: sensors.filter((x) => x.state === "CRITICAL").map((x) => x.name) },
    areas: listAreas().map((a) => ({ id: a.id, name: a.name })), sensors: sensors.map((x) => ({ id: x.id, name: x.name })),
  });
}
