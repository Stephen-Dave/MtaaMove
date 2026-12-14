import { getAlert, listDeliveries } from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { maskPhone } from "@/server/security";
export const dynamic = "force-dynamic";
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  const alert = getAlert(id);
  if (!alert) return err(404, "not_found");
  const deliveries = listDeliveries(id).map((d) => ({ ...d, phone: s.role === "ADMIN" ? d.phone : maskPhone(d.phone) }));
  return json({ alert, deliveries });
}
