import { listSensors } from "@/server/repo";
import { guard, json } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  return json({ sensors: listSensors() });
}
