import { listChatMessages } from "@/server/repo";
import { guard, json, err } from "@/server/http";
import { normalizePhone } from "@/server/security";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await guard(req, "VIEWER"); if (s instanceof Response) return s;
  const phone = normalizePhone(new URL(req.url).searchParams.get("phone") ?? "");
  if (!phone) return err(400, "invalid_phone");
  return json({ phone, messages: listChatMessages(phone) });
}
