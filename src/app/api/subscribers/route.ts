import { z } from "zod";
import * as repo from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { maskPhone, normalizePhone } from "@/server/security";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const subs = repo.listSubscribers().map((x) => ({ ...x, phone: s.role === "VIEWER" ? maskPhone(x.phone) : x.phone }));
  return json({ subscribers: subs, areas: repo.listAreas().map((a) => ({ id: a.id, name: a.name })) });
}

const Body = z.object({
  phone: z.string().min(9).max(20), name: z.string().max(80).optional(), areas: z.array(z.string()).min(1),
  prefs: z.object({ warnings: z.boolean(), critical: z.boolean(), recovery: z.boolean() }).partial().optional(),
  consent: z.literal(true, { errorMap: () => ({ message: "explicit consent is required" }) }),
});

export async function POST(req: Request) {
  const s = await guard(req, "OPERATOR", { rate: [30, 1] }); if (s instanceof Response) return s;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request", { details: p.error.issues.map((i) => i.message) });
  const phone = normalizePhone(p.data.phone);
  if (!phone) return err(400, "invalid_phone");
  const valid = new Set(["ALL", ...repo.listAreas().map((a) => a.id)]);
  if (!p.data.areas.every((a) => valid.has(a))) return err(400, "unknown_area");
  const sub = repo.upsertSubscriber({ phone, name: p.data.name ?? null, status: "ACTIVE", areas: p.data.areas, prefs: p.data.prefs, consentMethod: `dashboard registration by ${s.email} (consent confirmed)` });
  repo.logEvent("subscriber_registered", "info", "admin", `${s.email} registered ${maskPhone(phone)}`);
  return json({ subscriber: sub }, 201);
}
