// Public device registry used by the standalone simulator CLI (simulation mode only). Contains no keys.
import { getSimProfiles } from "@/server/repo";
import { config } from "@/server/config";
import { json, err } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET() {
  if (config.systemMode !== "simulation") return err(404, "not_available_in_live_mode");
  return json({ devices: getSimProfiles() });
}
