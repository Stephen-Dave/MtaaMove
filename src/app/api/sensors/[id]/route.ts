import { z } from "zod";
import * as repo from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { evaluateSensor } from "@/server/engine/service";
import { config } from "@/server/config";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  const sensor = repo.getSensor(id);
  if (!sensor) return err(404, "not_found");
  return json({ sensor, riskChanges: repo.listRiskChanges(30, id), alerts: repo.listAlerts({ sensorId: id, limit: 20 }) });
}

const Patch = z.object({
  name: z.string().min(2).max(80).optional(),
  locationDescription: z.string().min(5).max(300).optional(),
  measurementIntervalS: z.number().int().min(1).max(3600).optional(),
  referenceHeightCm: z.number().min(10).max(2000).optional(),
  thresholds: z.object({
    warningCm: z.number().min(1).max(2000), criticalCm: z.number().min(1).max(2000), rateThresholdCmMin: z.number().min(0.1).max(500),
    avgWindow: z.number().int().min(1).max(30), hysteresisCm: z.number().min(0).max(200), cooldownS: z.number().int().min(0).max(86400),
    staleTimeoutS: z.number().int().min(5).max(86400), hazardRadiusM: z.number().min(25).max(5000), pedestrianBufferM: z.number().min(25).max(5000),
  }).refine((t) => t.criticalCm > t.warningCm, "critical threshold must be above warning threshold").optional(),
}).strict();

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "ADMIN", { rate: [20, 1] }); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  const sensor = repo.getSensor(id);
  if (!sensor) return err(404, "not_found");
  const p = Patch.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request", { details: p.error.issues.map((i) => i.message) });
  const ref = p.data.referenceHeightCm ?? sensor.referenceHeightCm;
  if (p.data.thresholds && p.data.thresholds.criticalCm >= ref) return err(400, "invalid_request", { details: ["critical threshold must be below the sensor reference height"] });
  repo.updateSensorMeta(id, p.data);
  if (p.data.thresholds) repo.updateSensorConfig(id, p.data.thresholds, s.email);
  repo.logEvent("sensor_config_changed", "info", "admin", `${s.email} updated configuration of ${id}`, p.data);
  if (sensor.lastSeenAt) evaluateSensor(id, { isSimulated: config.systemMode === "simulation" }); // re-classify with new thresholds
  return json({ sensor: repo.getSensor(id) });
}
