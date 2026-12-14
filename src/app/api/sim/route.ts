import { z } from "zod";
import { simNetwork, rebuildSimNetwork } from "@/server/sim-controller";
import { SCENARIOS } from "@/simulator/virtual-network.mjs";
import * as repo from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { config } from "@/server/config";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  return json({ status: simNetwork().status(), scenarios: SCENARIOS, mode: config.systemMode });
}

const Body = z.object({
  action: z.enum(["start", "stop", "scenario", "speed", "nudge", "rate", "rain", "surge", "blocked", "fluctuating", "fault", "interruption", "disconnect", "reconnect", "reset", "clear_data"]),
  ids: z.array(z.string()).optional(), id: z.string().optional(), value: z.union([z.number(), z.boolean(), z.string(), z.null()]).optional(),
  scenario: z.string().optional(),
});

export async function POST(req: Request) {
  const s = await guard(req, "OPERATOR", { rate: [60, 5] }); if (s instanceof Response) return s;
  if (config.systemMode !== "simulation") return err(400, "simulator_disabled_in_live_mode");
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  const { action, id, ids, value, scenario } = p.data;
  const net = simNetwork();
  const need = () => { if (!id) throw new Error("id required"); return id; };
  try {
    switch (action) {
      case "start": net.start(ids ?? (id ? [id] : undefined)); break;
      case "stop": net.stop(ids ?? (id ? [id] : undefined)); break;
      case "scenario": net.applyScenario(scenario as never, ids); break;
      case "speed": net.setSpeed(Number(value)); break;
      case "nudge": net.nudge(need(), Number(value)); break;
      case "rate": net.setManualRate(need(), Number(value)); break;
      case "rain": net.setRain(need(), value === null || value === "" ? null : Number(value)); break;
      case "surge": net.surge(need(), Number(value ?? 35)); break;
      case "blocked": net.setBlocked(need(), !!value); break;
      case "fluctuating": net.setFluctuating(need(), !!value); break;
      case "fault": net.setFault(need(), !!value); break;
      case "interruption": net.setInterruption(need(), !!value); break;
      case "disconnect": net.disconnect(need()); break;
      case "reconnect": net.reconnect(need()); break;
      case "reset": net.reset(); break;
      case "clear_data": { net.stop(); repo.clearOperationalData(); rebuildSimNetwork(); break; }
    }
  } catch (e) {
    return err(400, e instanceof Error ? e.message : "failed");
  }
  repo.logEvent("sim_control", "info", "simulator", `${s.email}: ${action}${id ? ` ${id}` : ""}${scenario ? ` ${scenario}` : ""}${value !== undefined ? ` = ${value}` : ""}`);
  return json({ status: simNetwork().status() });
}
