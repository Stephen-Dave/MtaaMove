// Hazard-aware route planning for the dashboard (same engine the chatbot uses).
import { z } from "zod";
import { geocode, planRoute } from "@/server/routing/service";
import { listRouteRequests } from "@/server/repo";
import { guard, json, err } from "@/server/http";
export const dynamic = "force-dynamic";

const Body = z.object({ origin: z.string().min(2).max(200), destination: z.string().min(2).max(200), mode: z.enum(["driving", "walking"]) });

export async function POST(req: Request) {
  const s = await guard(req, "VIEWER", { rate: [20, 0.5] }); if (s instanceof Response) return s;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  const [o, d] = await Promise.all([geocode(p.data.origin), geocode(p.data.destination)]);
  if (o.error || d.error) return err(503, o.error ?? d.error ?? "geocoding_unavailable");
  if (!o.place) return err(404, "origin_not_found", { query: p.data.origin });
  if (!d.place) return err(404, "destination_not_found", { query: p.data.destination });
  return json({ result: await planRoute(o.place, d.place, p.data.mode, null) });
}

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  return json({ requests: listRouteRequests(50) });
}
