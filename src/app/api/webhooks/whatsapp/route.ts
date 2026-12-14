// Meta WhatsApp Cloud API webhook.
//  GET  — subscription verification (hub.mode / hub.verify_token / hub.challenge)
//  POST — inbound messages and message status updates; requires a valid X-Hub-Signature-256
//         (HMAC-SHA256 of the raw body with the app secret).
import { config } from "@/server/config";
import { processInbound } from "@/server/chat/processor";
import { cloudAdapter } from "@/server/messaging/adapter";
import { parseWebhook, verifySignature } from "@/server/messaging/whatsapp";
import { applyMessageStatus, logEvent } from "@/server/repo";
import { rateLimit, safeEqual } from "@/server/security";
import { clientIp } from "@/server/http";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = config.whatsapp.verifyToken;
  if (q.get("hub.mode") === "subscribe" && token && safeEqual(q.get("hub.verify_token") ?? "", token)) {
    logEvent("webhook_verified", "info", "whatsapp", "Meta verified the WhatsApp webhook");
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  logEvent("webhook_verify_failed", "warning", "whatsapp", "WhatsApp webhook verification failed (check WHATSAPP_VERIFY_TOKEN)");
  return new Response("forbidden", { status: 403 });
}

export async function POST(req: Request) {
  if (!rateLimit(`wa:${clientIp(req)}`, 300, 10)) return new Response("rate limited", { status: 429 });
  if (!config.whatsapp.appSecret) return new Response("webhook not configured", { status: 503 });
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), config.whatsapp.appSecret)) {
    logEvent("webhook_signature_invalid", "warning", "whatsapp", "Rejected a webhook call with an invalid signature (check WHATSAPP_APP_SECRET)");
    return new Response("invalid signature", { status: 401 });
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response("bad request", { status: 400 }); }
  const { messages, statuses } = parseWebhook(body);

  const g = globalThis as unknown as { __mtaaWaSeen?: Set<string> };
  g.__mtaaWaSeen ??= new Set();
  for (const m of messages) {
    if (g.__mtaaWaSeen.has(m.id)) continue; // Meta may deliver the same webhook more than once
    g.__mtaaWaSeen.add(m.id);
    if (g.__mtaaWaSeen.size > 5000) g.__mtaaWaSeen.clear();
    void processInbound(cloudAdapter(), { from: m.from, text: m.text, location: m.location })
      .catch((e) => logEvent("webhook_processing_failed", "error", "whatsapp", String(e)));
  }
  for (const s of statuses) {
    applyMessageStatus(s.id, s.status, s.timestamp, s.error);
    if (s.status === "failed") logEvent("whatsapp_delivery_failed", "error", "whatsapp", `Meta reported a failed delivery: ${s.error ?? "no details"}`);
  }
  return new Response("ok", { status: 200 }); // acknowledge quickly; Meta retries non-2xx responses
}
