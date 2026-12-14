// Helpers shared by API route handlers: auth/RBAC, same-origin checks, rate limiting, JSON responses.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession, rateLimit, type Session } from "./security";
import type { Role } from "@/lib/types";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
export function err(status: number, error: string, extra: Record<string, unknown> = {}) {
  return json({ error, ...extra }, status);
}

export async function currentSession(): Promise<Session | null> {
  const c = await cookies();
  return verifySession(c.get(SESSION_COOKIE)?.value);
}

const RANK: Record<Role, number> = { VIEWER: 1, OPERATOR: 2, ADMIN: 3 };

/** Returns the session, or a Response to return immediately (401/403/429). */
export async function guard(req: Request, minRole: Role, opts: { rate?: [number, number] } = {}): Promise<Session | Response> {
  const s = await currentSession();
  if (!s) return err(401, "unauthenticated");
  if (RANK[s.role] < RANK[minRole]) return err(403, "forbidden", { required: minRole });
  if (req.method !== "GET" && req.method !== "HEAD") {
    // CSRF defence in depth (cookie is SameSite=Lax): reject cross-site state-changing requests.
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin && host && new URL(origin).host !== host) return err(403, "cross_origin_request_blocked");
  }
  if (opts.rate && !rateLimit(`u:${s.uid}:${new URL(req.url).pathname}`, opts.rate[0], opts.rate[1])) return err(429, "rate_limited");
  return s;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}
