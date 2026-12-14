"use client";
import { useEffect, useState } from "react";
import { useLive, useLiveData } from "@/components/live";
import { Card, PageHeader, StateBadge, Toggle } from "@/components/ui";
import { api, fmtTime } from "@/lib/client";
import type { NetworkStatus, DeviceStatus } from "@/simulator/virtual-network.mjs";
import type { SensorView } from "@/lib/types";

interface SimResp { status: NetworkStatus; scenarios: Record<string, { label: string; description: string }>; mode: string }
interface DemoResp { status: { running: boolean; stage: number; stageTitle: string; log: { at: string; text: string }[]; error: string | null; finishedAt: string | null; speed: number }; stages: { n: number; title: string; detail: string }[]; target: string }

export default function SimulatorPage() {
  const { sim: liveSim } = useLive();
  const initial = useLiveData<SimResp>("/api/sim", []).data;
  const sensors = useLiveData<{ sensors: SensorView[] }>("/api/sensors", ["state", "reading"], 1500).data?.sensors ?? [];
  const demo = useLiveData<DemoResp>("/api/demo", ["demo"], 300).data;
  const [msg, setMsg] = useState<string | null>(null);
  const [demoSpeed, setDemoSpeed] = useState(2);
  const sim = liveSim ?? initial?.status ?? null;
  const scenarios = initial?.scenarios ?? {};

  async function ctl(body: Record<string, unknown>) {
    setMsg(null);
    try { await api("/api/sim", { body }); } catch (e) { setMsg((e as Error).message); }
  }
  async function demoCtl(action: "start" | "stop") {
    setMsg(null);
    try { await api("/api/demo", { body: { action, speed: demoSpeed } }); } catch (e) { setMsg((e as Error).message); }
  }
  if (initial?.mode === "live") return <div><PageHeader title="Simulation centre" /><Card>The simulator is disabled in live mode.</Card></div>;
  const state = (id: string) => sensors.find((s) => s.id === id);

  return (
    <div>
      <PageHeader title="Simulation control centre" subtitle="Drive the virtual ESP32 network. Devices post to the same ingestion API as physical hardware; every reading is labelled simulated."
        actions={sim && <>
          <button className="btn-primary" onClick={() => ctl({ action: "start" })} disabled={sim.running && sim.devices.every((d) => d.running)}>▶ Start all sensors</button>
          <button className="btn-ghost" onClick={() => ctl({ action: "stop" })} disabled={!sim.running}>■ Stop all</button>
          <button className="btn-ghost" onClick={() => ctl({ action: "reset" })}>Reset levels</button>
          <button className="btn-ghost" onClick={() => { if (confirm("Clear all simulated readings, alerts, incidents, chats and route requests? Subscribers are kept.")) ctl({ action: "clear_data" }); }}>Reset environment</button>
        </>} />
      {msg && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{msg}</div>}

      <div className="grid gap-4 xl:grid-cols-[1fr,420px]">
        <Card title="Nairobi heavy rainfall simulation (end-to-end demo)" actions={
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-600">Speed
              <select className="input ml-1 inline w-auto py-0.5 text-xs" value={demoSpeed} onChange={(e) => setDemoSpeed(Number(e.target.value))} disabled={demo?.status.running}>
                {[1, 2, 3, 5].map((x) => <option key={x} value={x}>{x}×</option>)}
              </select>
            </label>
            {demo?.status.running ? <button className="btn-danger" onClick={() => demoCtl("stop")}>Stop demo</button> : <button className="btn-primary" onClick={() => demoCtl("start")}>▶ Run demo</button>}
          </div>
        }>
          <ol className="grid gap-2 md:grid-cols-3">
            {(demo?.stages ?? []).map((s) => {
              const cur = demo?.status.stage ?? 0;
              const done = cur > s.n || (!demo?.status.running && !!demo?.status.finishedAt && !demo.status.error && cur >= s.n);
              const active = cur === s.n && demo?.status.running;
              return (
                <li key={s.n} className={`rounded-lg border p-3 ${active ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : done ? "border-teal-500/40 bg-teal-500/5" : "border-slate-200"}`}>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${active ? "bg-brand-600 text-white" : done ? "bg-teal-600 text-white" : "bg-slate-200 text-slate-600"}`}>{done ? "✓" : s.n}</span>Stage {s.n}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-navy-900">{s.title}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{s.detail}</div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs text-slate-500">Stages advance on real engine state (readings → classification → alerts), not timers. Open the <a href="/map" className="underline">map</a> and <a href="/chat" className="underline">WhatsApp simulator</a> in other tabs to watch alerts arrive. At speeds above 1× the hydrology runs faster than real time, so measured rates of rise are proportionally higher.</p>
        </Card>
        <Card title="Demo log" bodyClass="p-0">
          <ul className="max-h-[300px] space-y-1 overflow-y-auto p-4 text-xs">
            {(demo?.status.log ?? []).map((l, i) => <li key={i} className={l.text.startsWith("Stage") ? "pt-1 font-semibold text-navy-900" : "text-slate-600"}><span className="tabular-nums text-slate-400">{fmtTime(l.at)}</span> {l.text}</li>)}
            {!demo?.status.log.length && <li className="text-slate-500">Press “Run demo” to start the scripted scenario. You can repeat it as often as you like.</li>}
            {demo?.status.error && <li className="font-semibold text-crit">{demo.status.error}</li>}
          </ul>
        </Card>
      </div>

      <Card className="mt-4" title="Weather scenarios & network controls" actions={sim && (
        <label className="flex items-center gap-2 text-xs text-slate-600">Simulation speed <b className="w-8 tabular-nums">{sim.speed}×</b>
          <input type="range" min={0.5} max={10} step={0.5} value={sim.speed} onChange={(e) => ctl({ action: "speed", value: Number(e.target.value) })} aria-label="Simulation speed" />
        </label>
      )}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {Object.entries(scenarios).map(([k, s]) => (
            <button key={k} onClick={() => ctl({ action: "scenario", scenario: k })} className={`rounded-lg border p-3 text-left transition-colors hover:border-brand-500 ${sim?.scenario === k ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white"}`}>
              <div className="text-sm font-semibold text-navy-900">{s.label}</div>
              <div className="mt-0.5 text-xs text-slate-500">{s.description}</div>
            </button>
          ))}
        </div>
      </Card>

      <Card className="mt-4" title="Virtual devices" bodyClass="overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>Device</th><th>Engine status</th><th className="text-right">True level</th><th className="text-right">Rain</th><th>Manual controls</th><th>Faults</th><th>Telemetry</th></tr></thead>
          <tbody>{(sim?.devices ?? []).map((d) => <DeviceRow key={d.id} d={d} sensor={state(d.id)} ctl={ctl} />)}</tbody>
        </table>
      </Card>
    </div>
  );
}

function DeviceRow({ d, sensor, ctl }: { d: DeviceStatus; sensor?: SensorView; ctl: (b: Record<string, unknown>) => void }) {
  const [rate, setRate] = useState(String(d.manualRateCmMin));
  const [rain, setRain] = useState(d.rainOverride === null ? "" : String(d.rainOverride));
  useEffect(() => setRate(String(d.manualRateCmMin)), [d.manualRateCmMin]);
  useEffect(() => setRain(d.rainOverride === null ? "" : String(d.rainOverride)), [d.rainOverride]);
  const pct = sensor ? Math.min(100, (d.levelCm / (sensor.thresholds.criticalCm * 1.3)) * 100) : 0;
  return (
    <tr className="align-top">
      <td>
        <div className="flex items-center gap-2">
          <button className={`btn-xs btn ${d.running ? "bg-teal-600 text-white" : "border border-slate-300 text-slate-600"}`} onClick={() => ctl({ action: d.running ? "stop" : "start", id: d.id })} title={d.running ? "Stop this device" : "Start this device"}>{d.running ? "On" : "Off"}</button>
          <div><div className="font-medium text-navy-900">{d.name}</div><div className="mono text-[11px] text-slate-500">{d.id} · every {d.intervalS}s</div></div>
        </div>
      </td>
      <td>{sensor ? <StateBadge state={sensor.state} short /> : "—"}</td>
      <td className="min-w-[130px] text-right">
        <div className="tabular-nums">{d.levelCm.toFixed(1)} cm</div>
        {sensor && <div className="relative mt-1 h-1.5 rounded bg-slate-100"><div className="absolute inset-y-0 left-0 rounded bg-brand-500" style={{ width: `${pct}%` }} />
          <div className="absolute inset-y-[-2px] w-px bg-warn" style={{ left: `${(sensor.thresholds.warningCm / (sensor.thresholds.criticalCm * 1.3)) * 100}%` }} />
          <div className="absolute inset-y-[-2px] w-px bg-crit" style={{ left: `${(1 / 1.3) * 100}%` }} /></div>}
      </td>
      <td className="text-right tabular-nums">{d.rainMmH.toFixed(0)} mm/h</td>
      <td>
        <div className="flex flex-wrap items-center gap-1">
          <button className="btn-ghost btn-xs" onClick={() => ctl({ action: "nudge", id: d.id, value: -5 })} aria-label="Lower water 5 cm">−5</button>
          <button className="btn-ghost btn-xs" onClick={() => ctl({ action: "nudge", id: d.id, value: 5 })} aria-label="Raise water 5 cm">+5</button>
          <button className="btn-ghost btn-xs" onClick={() => ctl({ action: "surge", id: d.id, value: 35 })} title="Sudden flooding: +35 cm">Surge</button>
          <input className="input w-16 py-0.5 text-xs" value={rate} onChange={(e) => setRate(e.target.value)} onBlur={() => ctl({ action: "rate", id: d.id, value: Number(rate) || 0 })} title="Extra growth rate (cm/min)" aria-label="Growth rate cm/min" />
          <input className="input w-16 py-0.5 text-xs" value={rain} placeholder="rain" onChange={(e) => setRain(e.target.value)} onBlur={() => ctl({ action: "rain", id: d.id, value: rain === "" ? null : Number(rain) })} title="Rainfall override (mm/h); empty = follow scenario" aria-label="Rainfall override mm/h" />
        </div>
        <div className="mt-1 flex flex-wrap gap-3">
          <Toggle checked={d.blocked} onChange={(v) => ctl({ action: "blocked", id: d.id, value: v })} label="Blocked drain" />
          <Toggle checked={d.fluctuating} onChange={(v) => ctl({ action: "fluctuating", id: d.id, value: v })} label="Fluctuating" />
        </div>
      </td>
      <td>
        <div className="flex flex-col gap-1">
          <Toggle checked={d.faultMode} onChange={(v) => ctl({ action: "fault", id: d.id, value: v })} label="Sensor error" />
          <Toggle checked={d.interruption} onChange={(v) => ctl({ action: "interruption", id: d.id, value: v })} label="Packet loss" />
          {d.connected ? <button className="btn-ghost btn-xs" onClick={() => ctl({ action: "disconnect", id: d.id })}>Disconnect</button> : <button className="btn-xs btn bg-amber-500 text-white" onClick={() => ctl({ action: "reconnect", id: d.id })}>Reconnect</button>}
        </div>
      </td>
      <td className="text-xs text-slate-600">
        <div>sent {d.stats.sent} · ok {d.stats.accepted}{d.stats.rejected ? <b className="text-crit"> · rej {d.stats.rejected}</b> : ""}{d.stats.dropped ? ` · lost ${d.stats.dropped}` : ""}{d.stats.queued ? ` · queued ${d.stats.queued}` : ""}</div>
        <div>battery {d.battery}% · {d.connected ? "radio up" : <b className="text-crit">radio down</b>}</div>
        {d.stats.lastError && <div className="text-crit">{d.stats.lastError}</div>}
      </td>
    </tr>
  );
}
