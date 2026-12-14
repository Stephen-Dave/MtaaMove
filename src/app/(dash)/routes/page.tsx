"use client";
import { useState } from "react";
import { useLiveData } from "@/components/live";
import { FloodMap } from "@/components/FloodMap";
import { Card, Empty, PageHeader } from "@/components/ui";
import { api, fmtDateTime } from "@/lib/client";
import type { RouteResult, TravelMode } from "@/lib/types";
import type { OverviewData } from "@/lib/client-types";

const PRESETS: [string, string][] = [["Kenyatta Avenue", "South C"], ["Westlands", "Kenyatta Avenue"], ["Upper Hill", "Industrial Area"], ["Adams Arcade", "Nyayo"]];

export default function RoutesPage() {
  const ov = useLiveData<OverviewData>("/api/overview", ["state"], 2000).data;
  const recent = useLiveData<{ requests: { id: string; phone: string | null; origin_json: string; destination_json: string; mode: string; provider: string; candidates: number; passed: number; rejected: number; error: string | null; created_at: string }[] }>("/api/routes", ["chat"], 2000).data;
  const [origin, setOrigin] = useState("Kenyatta Avenue");
  const [dest, setDest] = useState("South C");
  const [mode, setMode] = useState<TravelMode>("driving");
  const [res, setRes] = useState<RouteResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hl, setHl] = useState<string | null>(null);

  async function plan(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setErr(null);
    try { const r = await api<{ result: RouteResult }>("/api/routes", { body: { origin, destination: dest, mode } }); setRes(r.result); setHl(r.result.recommended[0]?.id ?? null); }
    catch (x) { setErr((x as Error).message.replace(/_/g, " ")); setRes(null); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <PageHeader title="Hazard-aware route planner" subtitle="Candidate routes from the routing provider are checked against MtaaMove hazard zones before they are offered. No route is ever labelled “safe”." />
      <div className="grid gap-4 xl:grid-cols-[380px,1fr]">
        <div className="space-y-4">
          <Card title="Plan a route">
            <form onSubmit={plan} className="space-y-3">
              <div><label className="label" htmlFor="o">Origin</label><input id="o" className="input" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Place name or lat,lng" /></div>
              <div><label className="label" htmlFor="d">Destination</label><input id="d" className="input" value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Place name or lat,lng" /></div>
              <div className="flex gap-2">{(["driving", "walking"] as const).map((m) => <button type="button" key={m} onClick={() => setMode(m)} className={`btn flex-1 border ${mode === m ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 bg-white text-slate-600"}`}>{m === "driving" ? "🚗 Driving" : "🚶 Walking"}</button>)}</div>
              <button className="btn-primary w-full" disabled={busy}>{busy ? "Checking routes…" : "Find hazard-checked routes"}</button>
              <div className="flex flex-wrap gap-1.5">{PRESETS.map(([a, b]) => <button type="button" key={a + b} className="btn-ghost btn-xs" onClick={() => { setOrigin(a); setDest(b); }}>{a} → {b}</button>)}</div>
            </form>
            {err && <p className="mt-3 text-sm text-crit">{err}</p>}
          </Card>
          {res && (
            <Card title={`Results · ${res.provider === "google" ? "Google Routes API" : "Simulated routing"}`} bodyClass="p-0">
              <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-600">{res.origin.label} → {res.destination.label} · {res.mode} · checked {fmtDateTime(res.generatedAt)}</div>
              {!res.ok && <div className="p-4 text-sm font-medium text-crit">❌ {res.error}</div>}
              {res.ok && res.recommended.length === 0 && (
                <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><b>No verified safe route is available.</b> Every route returned by the provider ({res.assessed.length}) passes through an active critical flood zone.</div>
              )}
              <ul className="divide-y divide-slate-100">
                {[...res.recommended, ...res.assessed.filter((a) => a.verdict === "REJECTED")].map((a) => {
                  const idx = res.recommended.indexOf(a);
                  return (
                    <li key={a.id}>
                      <button className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${hl === a.id ? "bg-brand-50/60" : ""}`} onClick={() => setHl(a.id)}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold uppercase tracking-wide ${a.verdict === "REJECTED" ? "text-crit" : a.verdict === "PASSED_WITH_CAUTION" ? "text-warn" : "text-teal-600"}`}>
                            {a.verdict === "REJECTED" ? "Rejected — critical flood zone" : a.verdict === "PASSED_WITH_CAUTION" ? `Option ${idx + 1} · passed with caution` : `Option ${idx + 1} · no active hazard zones`}
                          </span>
                          <span className="text-xs tabular-nums text-slate-500">{(a.distanceM / 1000).toFixed(1)} km · {Math.round(a.durationS / 60)} min</span>
                        </div>
                        <div className="mt-0.5 text-sm text-navy-900">{a.summary}</div>
                        <ul className="mt-1 list-disc pl-4 text-xs text-slate-600">{a.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                        {a.navigationUrl && <a href={a.navigationUrl} target="_blank" rel="noreferrer noopener" className="mt-1 inline-block text-xs font-medium text-brand-600 underline" onClick={(e) => e.stopPropagation()}>Open in Google Maps ↗</a>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Based on available MtaaMove monitoring data and {res.provider === "google" ? "Google" : "simulated (illustrative offline)"} routing information. Conditions can change during travel; never drive or walk through floodwater.</p>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card bodyClass="p-2" title="Route map">
            <FloodMap sensors={ov?.sensors ?? []} zones={ov ? ov.zones[mode] : []} routes={res?.assessed ?? []} routeEnds={res ? { origin: res.origin.point, destination: res.destination.point } : null} highlightRouteId={hl} className="h-[520px]" />
            <div className="flex flex-wrap gap-4 px-2 pb-1 pt-2 text-xs text-slate-600">
              <span className="flex items-center gap-1.5"><span className="h-1 w-6 rounded bg-teal-600" />Passed hazard check</span>
              <span className="flex items-center gap-1.5"><span className="h-1 w-6 rounded bg-warn" />Passed with caution</span>
              <span className="flex items-center gap-1.5"><span className="h-0 w-6 border-t-2 border-dashed border-crit" />Rejected</span>
            </div>
          </Card>
          <Card title="Recent route requests (dashboard + chatbot)" bodyClass="overflow-x-auto p-0">
            {!recent?.requests.length ? <div className="p-4"><Empty>No route requests yet.</Empty></div> : (
              <table className="tbl"><thead><tr><th>Time</th><th>From → to</th><th>Mode</th><th>Source</th><th className="text-right">Candidates</th><th className="text-right">Passed</th><th className="text-right">Rejected</th></tr></thead>
                <tbody>{recent.requests.slice(0, 12).map((r) => (
                  <tr key={r.id}><td className="whitespace-nowrap tabular-nums text-slate-600">{fmtDateTime(r.created_at)}</td>
                    <td>{JSON.parse(r.origin_json).label} → {JSON.parse(r.destination_json).label}</td><td>{r.mode}</td><td className="text-xs text-slate-500">{r.phone ? "WhatsApp" : "Dashboard"} · {r.provider}</td>
                    <td className="text-right tabular-nums">{r.candidates}</td><td className="text-right tabular-nums text-ok">{r.passed}</td><td className="text-right tabular-nums text-crit">{r.rejected}</td></tr>
                ))}</tbody></table>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
