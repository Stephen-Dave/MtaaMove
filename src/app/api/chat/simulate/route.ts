// WhatsApp simulator: injects a user message into the SAME chatbot pipeline the real webhook uses.
import { z } from "zod";
import { processInbound } from "@/server/chat/processor";
import { simulatorAdapter } from "@/server/messaging/adapter";
import { listChatThreads, listSubscribers } from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { normalizePhone } from "@/server/security";
export const dynamic = "force-dynamic";

const Body = z.object({
  phone: z.string().min(9).max(20),
  text: z.string().max(1000).optional(),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), name: z.string().max(80).optional() }).optional(),
}).refine((b) => !!b.text?.trim() || !!b.location, "text or location required");

export async function POST(req: Request) {
  const s = await guard(req, "OPERATOR", { rate: [60, 2] }); if (s instanceof Response) return s;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  const phone = normalizePhone(p.data.phone);
  if (!phone) return err(400, "invalid_phone");
  const r = await processInbound(simulatorAdapter(), { from: phone, text: p.data.text, location: p.data.location });
  return json({ ok: true, ...r });
}

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const subs = new Map(listSubscribers().map((x) => [x.phone, x]));
  return json({ threads: listChatThreads().map((t: { phone: string }) => ({ ...t, name: subs.get(t.phone)?.name ?? null, status: subs.get(t.phone)?.status ?? null })) });
}
