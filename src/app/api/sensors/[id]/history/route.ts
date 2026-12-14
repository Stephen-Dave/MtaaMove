import { readingHistory } from "@/server/repo";
import { guard, json } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const { id } = await ctx.params;
  const minutes = Math.min(7 * 24 * 60, Math.max(1, Number(new URL(req.url).searchParams.get("minutes") ?? 30)));
  return json({ points: readingHistory(id, new Date(Date.now() - minutes * 60000).toISOString()) });
}
