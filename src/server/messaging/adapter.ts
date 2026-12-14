// WhatsApp messaging adapters. The chatbot engine and alert engine only depend on `MessagingAdapter`.
//  - SimulatorAdapter: delivers into the in-app WhatsApp simulator (no external calls).
//  - CloudApiAdapter: Meta WhatsApp Cloud API (Graph API). Requires credentials; NOT tested in this build.
import { config } from "../config";
import { getSetting, getSubscriberByPhone, insertChatMessage, logEvent } from "../repo";
import type { AlertLevel } from "@/lib/types";
import { parseTemplateParamMode, templateBody, textBody } from "./whatsapp";

export interface OutboundMessage {
  text: string;
  kind?: "text" | "alert";
  alertLevel?: AlertLevel;
  templateParams?: string[]; // used only for business-initiated template messages (Cloud API)
  meta?: Record<string, unknown>;
}
export interface SendResult { ok: boolean; providerMessageId: string | null; error: string | null }
export interface MessagingAdapter {
  readonly channel: "simulator" | "whatsapp";
  send(to: string, msg: OutboundMessage): Promise<SendResult>;
}

export class SimulatorAdapter implements MessagingAdapter {
  readonly channel = "simulator" as const;
  async send(to: string, msg: OutboundMessage): Promise<SendResult> {
    // Optional failure injection to demonstrate fail-safe delivery handling.
    const failRate = getSetting<number>("sim.whatsappFailRate", 0);
    if (msg.kind === "alert" && failRate > 0 && Math.random() < failRate) {
      return { ok: false, providerMessageId: null, error: "Simulated delivery failure (failure injection enabled in Settings)" };
    }
    const row = insertChatMessage({ phone: to, direction: "OUT", kind: msg.kind ?? "text", body: msg.text, meta: { ...msg.meta, alertLevel: msg.alertLevel ?? null }, channel: "simulator", status: "delivered (simulated)" });
    return { ok: true, providerMessageId: `sim-${row.id}`, error: null };
  }
}

const WINDOW_MS = 24 * 60 * 60 * 1000;

export class CloudApiAdapter implements MessagingAdapter {
  readonly channel = "whatsapp" as const;
  private templateFor(level?: AlertLevel): string {
    if (level === "L1_WARNING") return config.whatsapp.templateWarning;
    if (level === "L2_CRITICAL") return config.whatsapp.templateCritical;
    if (level === "RECOVERY") return config.whatsapp.templateRecovery;
    return "";
  }
  async send(to: string, msg: OutboundMessage): Promise<SendResult> {
    if (!config.whatsapp.configured) return { ok: false, providerMessageId: null, error: "WhatsApp Cloud API credentials are not configured" };
    // Meta allows free-form messages only within 24h of the user's last message to the business.
    // Outside that window, business-initiated messages (our alerts) must use a pre-approved template.
    const sub = getSubscriberByPhone(to);
    const inWindow = !!sub?.last_inbound_at && Date.now() - Date.parse(sub.last_inbound_at) < WINDOW_MS;
    let body: Record<string, unknown>;
    let shown = msg.text;
    if (inWindow || msg.kind !== "alert") {
      body = textBody(to, msg.text);
    } else {
      const name = this.templateFor(msg.alertLevel);
      if (!name) return { ok: false, providerMessageId: null, error: "Recipient has not messaged MtaaMove in the last 24 hours and no approved template is configured for this alert level" };
      body = templateBody(to, name, config.whatsapp.templateLanguage, msg.templateParams ?? [], parseTemplateParamMode(config.whatsapp.templateParams));
      shown = `[template ${name}] ${(msg.templateParams ?? []).join(" · ")}`;
    }
    const r = await graph(`/${config.whatsapp.phoneNumberId}/messages`, body);
    if (!r.ok) {
      logEvent("whatsapp_send_failed", "error", "whatsapp", `Send to ${to.slice(0, 7)}… failed: ${r.error}`);
      return { ok: false, providerMessageId: null, error: r.error };
    }
    const id = (r.json as { messages?: { id: string }[] }).messages?.[0]?.id ?? null;
    insertChatMessage({ phone: to, direction: "OUT", kind: msg.kind ?? "text", body: shown, meta: { ...msg.meta, alertLevel: msg.alertLevel ?? null, wamid: id }, channel: "whatsapp", status: "accepted by Meta" });
    return { ok: true, providerMessageId: id, error: null };
  }
}

/** Call the Graph API. Never logs the token. */
export async function graph(path: string, body?: unknown): Promise<{ ok: boolean; status: number; json: unknown; error: string | null }> {
  try {
    const res = await fetch(`https://graph.facebook.com/${config.whatsapp.graphVersion}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${config.whatsapp.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_data?: { details?: string } } };
    if (!res.ok) {
      const e = json.error;
      return { ok: false, status: res.status, json, error: e ? `${e.message ?? "error"}${e.code ? ` (code ${e.code})` : ""}${e.error_data?.details ? ` — ${e.error_data.details}` : ""}` : `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, json, error: null };
  } catch (e) {
    return { ok: false, status: 0, json: null, error: `Could not reach Meta: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Settings → "Check connection": confirms the token and phone number ID work. */
export async function checkWhatsAppConnection() {
  if (!config.whatsapp.configured) return { ok: false, error: "WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not set in .env.local" };
  const r = await graph(`/${config.whatsapp.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`);
  if (!r.ok) return { ok: false, error: r.error };
  const j = r.json as { display_phone_number?: string; verified_name?: string; quality_rating?: string };
  return { ok: true, displayPhoneNumber: j.display_phone_number ?? null, verifiedName: j.verified_name ?? null, qualityRating: j.quality_rating ?? null };
}

/** Settings → "Send test message": sends Meta's sample template (default hello_world, en_US) to one number. */
export async function sendWhatsAppTest(to: string, template = "hello_world", language = "en_US") {
  if (!config.whatsapp.configured) return { ok: false, error: "WhatsApp credentials are not configured" };
  const r = await graph(`/${config.whatsapp.phoneNumberId}/messages`, templateBody(to, template, language, [], { kind: "none" }));
  if (!r.ok) return { ok: false, error: r.error };
  const id = (r.json as { messages?: { id: string }[] }).messages?.[0]?.id ?? null;
  insertChatMessage({ phone: to, direction: "OUT", kind: "text", body: `[test template ${template}]`, meta: { wamid: id }, channel: "whatsapp", status: "accepted by Meta" });
  logEvent("whatsapp_test_sent", "info", "whatsapp", `Test template ${template} accepted by Meta for ${to.slice(0, 7)}…`);
  return { ok: true, messageId: id };
}

let simulator: SimulatorAdapter | null = null;
let cloud: CloudApiAdapter | null = null;
export function simulatorAdapter() { return (simulator ??= new SimulatorAdapter()); }
/** Adapter used for alert broadcasts, chosen by WHATSAPP_MODE. */
export function alertAdapter(): MessagingAdapter {
  return config.whatsapp.mode === "cloud" ? (cloud ??= new CloudApiAdapter()) : simulatorAdapter();
}
export function cloudAdapter() { return (cloud ??= new CloudApiAdapter()); }
