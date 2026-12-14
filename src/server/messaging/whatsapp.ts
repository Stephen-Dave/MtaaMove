// Pure helpers for the Meta WhatsApp Cloud API (request bodies, webhook parsing, signature check).
// Kept free of I/O so they can be unit-tested without Meta credentials.
import crypto from "node:crypto";

export type TemplateParamMode = { kind: "positional" } | { kind: "named"; names: string[] } | { kind: "none" };

/** WHATSAPP_TEMPLATE_PARAMS: "positional" (default), "named:station,road,level", or "none". */
export function parseTemplateParamMode(raw: string | undefined): TemplateParamMode {
  const v = (raw ?? "").trim();
  if (!v || v === "positional") return { kind: "positional" };
  if (v === "none") return { kind: "none" };
  if (v.startsWith("named:")) {
    const names = v.slice(6).split(",").map((s) => s.trim()).filter(Boolean);
    if (names.length) return { kind: "named", names };
  }
  return { kind: "positional" };
}

export function toWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  return `+${digits}`;
}

export function textBody(to: string, text: string) {
  return {
    messaging_product: "whatsapp", recipient_type: "individual", to: toWhatsAppNumber(to), type: "text",
    text: { preview_url: false, body: text.slice(0, 4096) },
  };
}

export function templateBody(to: string, name: string, language: string, params: string[], mode: TemplateParamMode) {
  const template: Record<string, unknown> = { name, language: { code: language } };
  if (mode.kind === "positional" && params.length) {
    template.components = [{ type: "body", parameters: params.map((p) => ({ type: "text", text: p || "-" })) }];
  } else if (mode.kind === "named") {
    template.components = [{
      type: "body",
      parameters: mode.names.map((n, i) => ({ type: "text", parameter_name: n, text: params[i] || "-" })),
    }];
  }
  return { messaging_product: "whatsapp", recipient_type: "individual", to: toWhatsAppNumber(to), type: "template", template };
}

export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(header), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface InboundWa { id: string; from: string; text?: string; location?: { lat: number; lng: number; name?: string } }
export interface StatusWa { id: string; status: string; timestamp: string | null; recipient: string | null; error: string | null }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseWebhook(body: any): { messages: InboundWa[]; statuses: StatusWa[] } {
  const values = (body?.entry ?? []).flatMap((e: any) => e?.changes ?? []).map((c: any) => c?.value ?? {});
  const messages: InboundWa[] = [];
  const statuses: StatusWa[] = [];
  for (const v of values) {
    for (const m of v.messages ?? []) {
      if (!m?.id || !m?.from) continue;
      const from = m.from.startsWith("+") ? m.from : `+${m.from}`;
      const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
      const location = m.location ? { lat: Number(m.location.latitude), lng: Number(m.location.longitude), name: m.location.name } : undefined;
      if (!text && !location) continue; // images, stickers, etc. are ignored
      messages.push({ id: m.id, from, text, location });
    }
    for (const s of v.statuses ?? []) {
      if (!s?.id) continue;
      const err = s.errors?.[0];
      statuses.push({
        id: s.id, status: String(s.status ?? ""), timestamp: s.timestamp ? new Date(Number(s.timestamp) * 1000).toISOString() : null,
        recipient: s.recipient_id ?? null, error: err ? `${err.code ?? ""} ${err.title ?? ""}${err.error_data?.details ? ` — ${err.error_data.details}` : ""}`.trim() : null,
      });
    }
  }
  return { messages, statuses };
}
