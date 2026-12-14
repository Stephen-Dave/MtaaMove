import { currentSession, json, err } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET() {
  const s = await currentSession();
  return s ? json({ user: { email: s.email, name: s.name, role: s.role } }) : err(401, "unauthenticated");
}
