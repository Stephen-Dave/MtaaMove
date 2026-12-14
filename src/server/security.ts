import crypto from "node:crypto";
import { config } from "./config";
import type { Role } from "@/lib/types";

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(9).toString("base64url")}`;
}

export function sha256(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

// ---- Passwords (scrypt) ----
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  return safeEqual(crypto.scryptSync(pw, salt, 64).toString("hex"), hash);
}

// ---- Sensor API keys ----
// Virtual sensors derive their key as HMAC(SENSOR_KEY_SECRET, sensorId). Physical devices are
// provisioned with a random key generated from the dashboard ("rotate key"). Only hashes are stored.
export function deriveSensorKey(sensorId: string, secret = config.sensorKeySecret): string {
  return crypto.createHmac("sha256", secret).update(`sensor:${sensorId}`).digest("base64url");
}
export function randomSensorKey(): string {
  return crypto.randomBytes(24).toString("base64url");
}

// ---- Sessions (stateless signed cookie) ----
export const SESSION_COOKIE = "mm_session";
export interface Session { uid: string; email: string; name: string; role: Role; exp: number }

export function signSession(s: Omit<Session, "exp">, ttlS = 60 * 60 * 12): string {
  const payload = Buffer.from(JSON.stringify({ ...s, exp: Date.now() + ttlS * 1000 })).toString("base64url");
  const sig = crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
export function verifySession(token: string | undefined | null): Session | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    return s.exp > Date.now() ? s : null;
  } catch { return null; }
}

// ---- Rate limiting (in-memory token bucket; replace with Redis for multi-instance deployments) ----
const g = globalThis as unknown as { __mtaaBuckets?: Map<string, { tokens: number; ts: number }> };
export function rateLimit(key: string, capacity: number, refillPerSec: number): boolean {
  g.__mtaaBuckets ??= new Map();
  const now = Date.now();
  const b = g.__mtaaBuckets.get(key) ?? { tokens: capacity, ts: now };
  b.tokens = Math.min(capacity, b.tokens + ((now - b.ts) / 1000) * refillPerSec);
  b.ts = now;
  if (b.tokens < 1) { g.__mtaaBuckets.set(key, b); return false; }
  b.tokens -= 1;
  g.__mtaaBuckets.set(key, b);
  return true;
}

export function maskPhone(phone: string): string {
  return phone.length > 6 ? phone.slice(0, 5) + "•••" + phone.slice(-3) : "•••";
}

export function normalizePhone(raw: string): string | null {
  let p = raw.replace(/[\s\-()]/g, "");
  if (/^0[17]\d{8}$/.test(p)) p = "+254" + p.slice(1);
  if (/^254\d{9}$/.test(p)) p = "+" + p;
  if (!/^\+\d{9,15}$/.test(p)) return null;
  return p;
}
