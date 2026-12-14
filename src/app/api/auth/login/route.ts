import { z } from "zod";
import { cookies } from "next/headers";
import { getUserByEmail, logEvent } from "@/server/repo";
import { SESSION_COOKIE, signSession, verifyPassword, rateLimit } from "@/server/security";
import { json, err, clientIp } from "@/server/http";
export const dynamic = "force-dynamic";
const Body = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });
export async function POST(req: Request) {
  if (!rateLimit(`login:${clientIp(req)}`, 8, 0.1)) return err(429, "too_many_attempts");
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  const u = getUserByEmail(p.data.email);
  if (!u || !verifyPassword(p.data.password, u.password_hash)) {
    logEvent("login_failed", "warning", "auth", `Failed login for ${p.data.email}`);
    return err(401, "invalid_credentials");
  }
  const token = signSession({ uid: u.id, email: u.email, name: u.name, role: u.role });
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true", path: "/", maxAge: 60 * 60 * 12 });
  logEvent("login", "info", "auth", `${u.email} signed in`);
  return json({ ok: true, user: { email: u.email, name: u.name, role: u.role } });
}
