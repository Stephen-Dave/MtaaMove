// Central, server-only configuration. Never import this from client components.
import crypto from "node:crypto";

export type SystemMode = "simulation" | "live";

const g = globalThis as unknown as { __mtaaEphemeral?: string; __mtaaWarned?: Set<string> };
function warnOnce(key: string, msg: string) {
  g.__mtaaWarned ??= new Set();
  if (!g.__mtaaWarned.has(key)) { g.__mtaaWarned.add(key); console.warn(`[mtaamove] ${msg}`); }
}

export const config = {
  get systemMode(): SystemMode {
    return process.env.SYSTEM_MODE === "live" ? "live" : "simulation";
  },
  get appUrl(): string {
    return process.env.APP_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
  },
  get sessionSecret(): string {
    if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
    if (config.systemMode === "live") throw new Error("SESSION_SECRET must be set in live mode");
    g.__mtaaEphemeral ??= crypto.randomBytes(32).toString("hex");
    warnOnce("session", "SESSION_SECRET not set — using an ephemeral secret (sessions reset on restart).");
    return g.__mtaaEphemeral;
  },
  get sensorKeySecret(): string {
    if (process.env.SENSOR_KEY_SECRET) return process.env.SENSOR_KEY_SECRET;
    if (config.systemMode === "live") throw new Error("SENSOR_KEY_SECRET must be set in live mode");
    warnOnce("sensor", "SENSOR_KEY_SECRET not set — using the development default (simulation only).");
    return "mtaamove-dev-sensor-secret";
  },
  google: {
    get serverKey(): string | null { return process.env.GOOGLE_MAPS_SERVER_KEY || null; },
    get browserKeyConfigured(): boolean { return !!process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY; },
  },
  whatsapp: {
    get mode(): "simulator" | "cloud" { return process.env.WHATSAPP_MODE === "cloud" ? "cloud" : "simulator"; },
    get token() { return process.env.WHATSAPP_TOKEN || ""; },
    get phoneNumberId() { return process.env.WHATSAPP_PHONE_NUMBER_ID || ""; },
    get verifyToken() { return process.env.WHATSAPP_VERIFY_TOKEN || ""; },
    get appSecret() { return process.env.WHATSAPP_APP_SECRET || ""; },
    get graphVersion() { return process.env.WHATSAPP_GRAPH_VERSION || "v26.0"; },
    get templateLanguage() { return process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en"; },
    get templateParams() { return process.env.WHATSAPP_TEMPLATE_PARAMS || "positional"; },
    get templateWarning() { return process.env.WHATSAPP_TEMPLATE_WARNING || ""; },
    get templateCritical() { return process.env.WHATSAPP_TEMPLATE_CRITICAL || ""; },
    get templateRecovery() { return process.env.WHATSAPP_TEMPLATE_RECOVERY || ""; },
    get configured(): boolean { return !!(this.token && this.phoneNumberId); },
  },
};
