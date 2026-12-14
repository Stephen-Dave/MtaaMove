// CSV exports. Every row carries an explicit data_origin column (simulated vs measured).
import { readingsForExport } from "@/server/repo";
import { alertsForExport, deliveriesForExport } from "@/server/repo/analytics";
import { guard, err } from "@/server/http";
import { parseFilter } from "@/server/filters";
export const dynamic = "force-dynamic";

function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "no_data\n";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`; // spreadsheet formula-injection guard
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
}
const origin = (r: Record<string, unknown>) => ({ ...r, data_origin: r.is_simulated ? "SIMULATED" : "MEASURED" });

export async function GET(req: Request) {
  const s = await guard(req, "VIEWER", { rate: [10, 0.2] }); if (s instanceof Response) return s;
  const q = new URL(req.url).searchParams;
  const f = parseFilter(q);
  const type = q.get("type") ?? "readings";
  let rows: Record<string, unknown>[];
  if (type === "readings") rows = readingsForExport({ from: f.from, to: f.to, sensorId: f.sensorId ?? undefined, areaId: f.areaId ?? undefined }).map(origin);
  else if (type === "alerts") rows = alertsForExport(f).map(origin);
  else if (type === "deliveries") rows = deliveriesForExport(f);
  else return err(400, "unknown_export_type");
  const name = `mtaamove-${type}-${f.from.slice(0, 16).replace(/[:T]/g, "")}-${f.to.slice(0, 16).replace(/[:T]/g, "")}.csv`;
  return new Response(csv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
