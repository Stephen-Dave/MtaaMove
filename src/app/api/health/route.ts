import { getDb } from "@/server/db";
import { config } from "@/server/config";
import { json } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    getDb().prepare("SELECT 1").get();
    return json({ ok: true, mode: config.systemMode, time: new Date().toISOString() });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 503);
  }
}
