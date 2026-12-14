"use client";
import Link from "next/link";
import { useState } from "react";
import { useLiveData } from "@/components/live";
import { FloodMap } from "@/components/FloodMap";
import { SensorPanel } from "@/components/SensorPanel";
import { Card, ErrorNote, Kpi, LevelBadge, PageHeader, SimTag, StateBadge, Empty } from "@/components/ui";
import { ago, fmtNum, fmtTime } from "@/lib/client";
import type { OverviewData } from "@/lib/client-types";
import { Legend } from "@/components/Legend";

export default function OverviewPage() {
  const { data, error } = useLiveData<OverviewData>("/api/overview", ["reading", "state", "alert", "delivery", "sim", "demo", "sensor"], 1500);
  const [selected, setSelected] = useState<string | null>(null);
  if (!data) return <div className="text-sm text-slate-500">{error ? `Unable to load: ${error}` : "Loading monitoring data…"}</div>;
  const k = data.kpis;
  const flood = data.activeAlerts.filter((a) => a.level === "L1_WARNING" || a.level === "L2_CRITICAL").sort((a, b) => (a.level === "L2_CRITICAL" ? -1 : 1) - (b.level === "L2_CRITICAL" ? -1 : 1));
  const ops = data.activeAlerts.filter((a) => a.level === "SENSOR_FAULT" || a.level === "SENSOR_STALE");
  return (
    <div>
      <ErrorNote error={error} />
      <PageHeader title="Overview" subtitle="Nairobi Metropolitan Area · real-time flood monitoring"
        actions={data.mode === "simulation" && (
          <>
            {data.demo.running ? <span className="text-sm text-slate-600">Demo running — stage {data.demo.stage}: <b>{data.demo.stageTitle}</b></span>
              : !data.sim.running && <span className="text-sm text-slate-600">Virtual sensor network is stopped.</span>}
            <Link href="/simulator" className="btn-primary">Simulation centre</Link>
          </>
        )} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Operational sensors" value={`${k.operational}/${k.sensors}`} tone={k.operational === k.sensors ? "ok" : "default"} />
        <Kpi label="Offline / no data" value={k.offline + k.faulty} tone={k.offline + k.faulty ? "muted" : "default"} hint={k.faulty ? `${k.faulty} faulty` : undefined} />
        <Kpi label="Active Level 1 warnings" value={k.activeWarnings} tone={k.activeWarnings ? "warn" : "default"} />
        <Kpi label="Active Level 2 alerts" value={k.activeCritical} tone={k.activeCritical ? "crit" : "default"} />
        <Kpi label="Flood alerts (24 h)" value={k.alerts24h} />
        <Kpi label="WhatsApp deliveries (24 h)" value={k.deliveries24h} hint={k.failedDeliveries24h ? <span className="text-crit">{k.failedDeliveries24h} failed</span> : data.integrations.whatsapp === "simulator" ? "via simulator" : "via Cloud API"} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr,380px]">
        <Card title="Live monitoring map" actions={<Link className="text-xs font-medium text-brand-600" href="/map">Full map →</Link>} bodyClass="p-2">
          <FloodMap sensors={data.sensors} zones={data.zones.driving} selectedId={selected} onSelect={setSelected} className="h-[420px]" />
          <Legend />
        </Card>
        <Card title="Active flood alerts" bodyClass="p-0">
          {selected ? <SensorPanel sensorId={selected} onClose={() => setSelected(null)} /> : (
            <div className="max-h-[470px] divide-y divide-slate-100 overflow-y-auto">
              {flood.length === 0 && <div className="p-4"><Empty>No active Level 1 or Level 2 alerts. <br />This does not guarantee that roads are safe — only monitored locations are covered.</Empty></div>}
              {flood.map((a) => (
                <button key={a.id} className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${a.level === "L2_CRITICAL" ? "border-l-4 border-crit" : "border-l-4 border-warn"}`} onClick={() => setSelected(a.sensorId)}>
                  <div className="flex items-center justify-between gap-2"><LevelBadge level={a.level} />{a.isSimulated && <SimTag />}</div>
                  <div className="mt-1 text-sm font-semibold text-navy-900">{a.sensorName}</div>
                  <div className="text-xs text-slate-500">{a.areaName} · {fmtNum(a.waterLevelCm)} cm · since {fmtTime(a.createdAt)}</div>
                  <div className="mt-1 text-xs text-slate-600">WhatsApp: {a.suppressedReason ? <i>{a.suppressedReason}</i> : `${a.deliveries?.sent ?? 0} sent${a.deliveries?.failed ? `, ${a.deliveries.failed} failed` : ""}`}</div>
                </button>
              ))}
              {ops.map((a) => (
                <button key={a.id} className="block w-full border-l-4 border-slate-400 px-4 py-3 text-left hover:bg-slate-50" onClick={() => setSelected(a.sensorId)}>
                  <LevelBadge level={a.level} />
                  <div className="mt-1 text-sm font-semibold text-navy-900">{a.sensorName}</div>
                  <div className="text-xs text-slate-500">Conditions unknown · operator alert only · {ago(a.createdAt)}</div>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr,380px]">
        <Card title="Monitoring stations" bodyClass="overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Station</th><th>Area</th><th>Status</th><th className="text-right">Level</th><th className="text-right">Rate</th><th>Updated</th></tr></thead>
            <tbody>
              {data.sensors.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelected(s.id)}>
                  <td><div className="font-medium text-navy-900">{s.name}</div><div className="mono text-[11px] text-slate-500">{s.id}</div></td>
                  <td className="text-slate-600">{s.areaName}</td>
                  <td><StateBadge state={s.state} short /></td>
                  <td className="text-right tabular-nums">{fmtNum(s.lastAvgCm)} <span className="text-slate-400">/ {s.thresholds.criticalCm}</span></td>
                  <td className="text-right tabular-nums">{s.lastRateCmMin !== null && s.lastRateCmMin > 0 ? "+" : ""}{fmtNum(s.lastRateCmMin)}</td>
                  <td className="whitespace-nowrap text-slate-500">{ago(s.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="System activity" bodyClass="p-0">
          <ul className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto text-xs">
            {data.events.map((e) => (
              <li key={e.id} className="flex gap-2 px-4 py-2">
                <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${e.severity === "error" ? "bg-crit" : e.severity === "warning" ? "bg-warn" : "bg-slate-300"}`} />
                <div><div className="text-slate-700">{e.message}</div><div className="text-slate-400">{fmtTime(e.created_at)} · {e.source}</div></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

