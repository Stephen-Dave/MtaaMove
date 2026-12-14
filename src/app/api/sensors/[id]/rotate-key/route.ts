// Sensor API key management.
//  POST                -> generate a new random key (e.g. to provision a physical ESP32). Shown once.
//  POST ?reset=virtual -> (simulation mode) restore the derived key used by the virtual device.
import * as repo from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { deriveSensorKey, randomSensorKey, sha256 } from "@/server/security";
import { config } from "@/server/config";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "ADMIN", { rate: [5, 0.1] }); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  if (!repo.getSensor(id)) return err(404, "not_found");
  if (new URL(req.url).searchParams.get("reset") === "virtual") {
    if (config.systemMode !== "simulation") return err(400, "only_in_simulation_mode");
    repo.setSensorKeyHash(id, sha256(deriveSensorKey(id)));
    repo.logEvent("sensor_key_reset", "info", "admin", `${s.email} restored the virtual-device key for ${id}`);
    return json({ sensorId: id, restored: true });
  }
  const key = randomSensorKey();
  repo.setSensorKeyHash(id, sha256(key));
  repo.logEvent("sensor_key_rotated", "warning", "admin", `${s.email} rotated the API key of ${id}; the virtual device for ${id} is now rejected (401) until its key is restored.`);
  return json({ sensorId: id, apiKey: key, note: "Store this key on the device now; it cannot be shown again." });
}
