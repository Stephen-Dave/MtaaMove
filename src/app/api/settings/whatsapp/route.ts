// WhatsApp diagnostics for admins: check the connection to Meta, or send Meta's sample template to one number.
import { z } from "zod";
import { checkWhatsAppConnection, sendWhatsAppTest } from "@/server/messaging/adapter";
import { guard, json, err } from "@/server/http";
import { normalizePhone } from "@/server/security";
import { config } from "@/server/config";
export const dynamic = "force-dynamic";

const Body = z.object({ action: z.enum(["check", "test"]), phone: z.string().optional(), template: z.string().max(100).optional(), language: z.string().max(20).optional() });

export async function POST(req: Request) {
  const s = await guard(req, "ADMIN", { rate: [10, 0.2] }); if (s instanceof Response) return s;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  if (p.data.action === "check") return json({ mode: config.whatsapp.mode, ...(await checkWhatsAppConnection()) });
  const phone = normalizePhone(p.data.phone ?? "");
  if (!phone) return err(400, "invalid_phone");
  return json(await sendWhatsAppTest(phone, p.data.template || "hello_world", p.data.language || "en_US"));
}
