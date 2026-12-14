"use client";
import { Fragment, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLiveData } from "./live";
import { LevelBadge, SimTag, StateBadge } from "./ui";
import { ago, fmtDateTime, fmtNum, fmtTime } from "@/lib/client";
import type { AlertView, SensorView } from "@/lib/types";

interface Point { ts: string; water_level_cm: number | null; rainfall_mm: number | null; is_valid: number; is_simulated: number }

export function LevelChart({ sensorId, warning, critical, minutes = 30, height = 200 }: { sensorId: string; warning: number; critical: number; minutes?: number; height?: number }) {
  const { data } = useLiveData<{ points: Point[] }>(`/api/sensors/${sensorId}/history?minutes=${minutes}`, ["reading"], 2000);
  const pts = (data?.points ?? []).filter((p) => p.is_valid).map((p) => ({ t: Date.parse(p.ts), level: p.water_level_cm }));
  if (!pts.length) return <div className="flex items-center justify-center text-sm text-slate-500" style={{ height }}>No readings in the last {minutes} minutes.</div>;
  const max = Math.max(critical * 1.15, ...pts.map((p) => p.level ?? 0));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={pts} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid stroke="#eef2f6" vertical={false} />
        <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => fmtTime(new Date(t).toISOString()).slice(0, 5)} tick={{ fontSize: 11, fill: "#64748b" }} stroke="#cbd5e1" />
        <YAxis domain={[0, Math.ceil(max / 10) * 10]} tick={{ fontSize: 11, fill: "#64748b" }} stroke="#cbd5e1" unit=" cm" width={58} />
        <Tooltip labelFormatter={(t) => fmtTime(new Date(Number(t)).toISOString())} formatter={(v) => [`${Number(v).toFixed(1)} cm`, "Water level"]} />
        <ReferenceLine y={warning} stroke="#d97706" strokeDasharray="4 3" label={{ value: `Warning ${warning}`, fontSize: 10, fill: "#b45309", position: "insideTopLeft" }} />
        <ReferenceLine y={critical} stroke="#dc2626" strokeDasharray="4 3" label={{ value: `Critical ${critical}`, fontSize: 10, fill: "#b91c1c", position: "insideTopLeft" }} />
        <Line type="monotone" dataKey="level" stroke="#0e8fb5" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SensorPanel({ sensorId, onClose }: { sensorId: string; onClose?: () => void }) {
  const [minutes, setMinutes] = useState(30);
  const { data } = useLiveData<{ sensor: SensorView; alerts: AlertView[]; riskChanges: { id: number; from_state: string; to_state: string; reason: string; created_at: string }[] }>(`/api/sensors/${sensorId}`, ["reading", "state", "alert", "sensor"], 1500);
  const s = data?.sensor;
  if (!s) return <div className="p-4 text-sm text-slate-500">Loading {sensorId}…</div>;
  const rows: [string, React.ReactNode][] = [
    ["Location", s.locationDescription],
    ["Road / area", `${s.roadName} · ${s.areaName}`],
    ["Current level (avg)", <b key="l" className="tabular-nums">{fmtNum(s.lastAvgCm)} cm</b>],
    ["Last raw reading", `${fmtNum(s.lastLevelCm)} cm`],
    ["Rate of change", `${s.lastRateCmMin !== null && s.lastRateCmMin > 0 ? "+" : ""}${fmtNum(s.lastRateCmMin)} cm/min`],
    ["Warning / critical", `${s.thresholds.warningCm} cm / ${s.thresholds.criticalCm} cm (illustrative)`],
    ["Rate-of-rise trigger", `${s.thresholds.rateThresholdCmMin} cm/min`],
    ["Last update", `${fmtTime(s.lastSeenAt)} (${ago(s.lastSeenAt)})`],
    ["Connectivity", `${s.connectivity}${s.battery !== null ? ` · battery ${Math.round(s.battery)}%` : ""}`],
    ["Coordinates", <span key="c" className="mono text-xs">{s.lat.toFixed(5)}, {s.lng.toFixed(5)}</span>],
  ];
  return (
    <div>
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2"><span className="mono text-xs font-semibold text-slate-500">{s.id}</span>{s.isVirtual && <SimTag />}</div>
          <h3 className="mt-0.5 text-base font-semibold text-navy-900">{s.name}</h3>
          <div className="mt-1.5"><StateBadge state={s.state} /></div>
        </div>
        {onClose && <button className="btn-ghost btn-xs" onClick={onClose} aria-label="Close panel">✕</button>}
      </div>
      {(s.state === "STALE" || s.state === "FAULT" || s.state === "UNKNOWN") && (
        <div className="mx-4 mt-3 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-700">Conditions at this station are <b>unknown</b>. A silent or faulty sensor is never treated as “normal”.</div>
      )}
      <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1.5 p-4 text-sm">
        {rows.map(([k, v]) => (<Fragment key={k}><dt className="text-slate-500">{k}</dt><dd className="text-slate-800">{v}</dd></Fragment>))}
      </dl>
      <div className="px-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Water level history</span>
          <select className="input w-auto py-0.5 text-xs" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="History range">
            <option value={15}>15 min</option><option value={30}>30 min</option><option value={120}>2 h</option><option value={1440}>24 h</option>
          </select>
        </div>
        <LevelChart sensorId={s.id} warning={s.thresholds.warningCm} critical={s.thresholds.criticalCm} minutes={minutes} />
      </div>
      <div className="p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent classification changes</div>
        <ul className="space-y-1 text-xs">
          {(data?.riskChanges ?? []).slice(0, 6).map((r) => (
            <li key={r.id} className="flex gap-2"><span className="tabular-nums text-slate-500">{fmtDateTime(r.created_at)}</span><span><b>{r.from_state}</b> → <b>{r.to_state}</b> <span className="text-slate-500">· {r.reason}</span></span></li>
          ))}
          {!data?.riskChanges?.length && <li className="text-slate-500">No changes recorded yet.</li>}
        </ul>
        {!!data?.alerts?.length && (
          <div className="mt-3 flex flex-wrap gap-1.5">{data.alerts.slice(0, 4).map((a) => <LevelBadge key={a.id} level={a.level} />)}</div>
        )}
      </div>
    </div>
  );
}
