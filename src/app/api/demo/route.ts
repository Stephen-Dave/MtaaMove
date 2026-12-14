import { z } from "zod";
import { demoStatus, startDemo, stopDemo, STAGES, DEMO_TARGET } from "@/server/demo";
import { guard, json, err } from "@/server/http";
import { config } from "@/server/config";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  return json({ status: demoStatus(), stages: STAGES, target: DEMO_TARGET });
}
const Body = z.object({ action: z.enum(["start", "stop"]), speed: z.number().min(0.5).max(10).optional(), clearData: z.boolean().optional() });
export async function POST(req: Request) {
  const s = await guard(req, "OPERATOR", { rate: [10, 0.5] }); if (s instanceof Response) return s;
  if (config.systemMode !== "simulation") return err(400, "demo_disabled_in_live_mode");
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  try {
    if (p.data.action === "start") startDemo({ speed: p.data.speed, clearData: p.data.clearData });
    else stopDemo();
  } catch (e) { return err(409, e instanceof Error ? e.message : "failed"); }
  return json({ status: demoStatus() });
}
