import { redirect } from "next/navigation";
import { currentSession } from "@/server/http";
import { config } from "@/server/config";
import { Shell } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const s = await currentSession();
  if (!s) redirect("/login");
  return <Shell user={{ name: s.name, role: s.role }} mode={config.systemMode}>{children}</Shell>;
}
