import { z } from "zod";
import * as repo from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { maskPhone } from "@/server/security";
export const dynamic = "force-dynamic";

const Patch = z.object({
  name: z.string().max(80).nullable().optional(),
  status: z.enum(["ACTIVE", "UNSUBSCRIBED"]).optional(),
  areas: z.array(z.string()).optional(),
  prefs: z.object({ warnings: z.boolean(), critical: z.boolean(), recovery: z.boolean() }).partial().optional(),
  consent: z.boolean().optional(),
}).strict();

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "OPERATOR", { rate: [30, 1] }); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  const cur = repo.getSubscriber(id);
  if (!cur) return err(404, "not_found");
  const p = Patch.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(400, "invalid_request");
  // Re-activation requires fresh, explicit consent.
  if (p.data.status === "ACTIVE" && cur.status !== "ACTIVE" && p.data.consent !== true) return err(400, "consent_required_to_reactivate");
  const sub = repo.upsertSubscriber({ phone: cur.phone, name: p.data.name, status: p.data.status ?? cur.status, areas: p.data.areas, prefs: p.data.prefs, consentMethod: `dashboard re-activation by ${s.email} (consent confirmed)` });
  repo.logEvent("subscriber_updated", "info", "admin", `${s.email} updated ${maskPhone(cur.phone)}`);
  return json({ subscriber: sub });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "ADMIN"); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  const cur = repo.getSubscriber(id);
  if (!cur) return err(404, "not_found");
  repo.deleteSubscriber(id);
  repo.logEvent("subscriber_deleted", "warning", "admin", `${s.email} deleted subscriber ${maskPhone(cur.phone)} and their delivery history`);
  return json({ ok: true });
}
