import { z } from "zod";
import * as repo from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { config } from "@/server/config";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  return json({
    mode: config.systemMode,
    integrations: {
      googleRouting: { configured: !!config.google.serverKey, note: config.google.serverKey ? "Server key present (Routes + Geocoding). Not verified by MtaaMove until a request succeeds." : "Not configured — using the offline simulated routing provider and gazetteer." },
      googleMapsBrowser: { configured: config.google.browserKeyConfigured, note: config.google.browserKeyConfigured ? "Browser key present — Google basemap enabled." : "Not configured — using OpenStreetMap + Leaflet." },
      whatsapp: { mode: config.whatsapp.mode, configured: config.whatsapp.configured, webhookSecretSet: !!config.whatsapp.appSecret, verifyTokenSet: !!config.whatsapp.verifyToken,
        templates: { warning: !!config.whatsapp.templateWarning, critical: !!config.whatsapp.templateCritical, recovery: !!config.whatsapp.templateRecovery } },
      sensorKeys: { secretConfigured: !!process.env.SENSOR_KEY_SECRET },
    },
    settings: { whatsappFailRate: repo.getSetting<number>("sim.whatsappFailRate", 0) },
    users: s.role === "ADMIN" ? repo.listUsers() : [],
    events: repo.listEvents(150),
    you: { email: s.email, role: s.role },
  });
}

const Patch = z.object({ whatsappFailRate: z.number().min(0).max(1).optional() }).strict();
export async function PATCH(req: Request) {
  const s = await guard(req, "ADMIN"); if (s instanceof Response) return s;
  const p = Patch.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  if (p.data.whatsappFailRate !== undefined) repo.setSetting("sim.whatsappFailRate", p.data.whatsappFailRate);
  repo.logEvent("settings_changed", "info", "admin", `${s.email} changed settings`, p.data);
  return json({ ok: true });
}
