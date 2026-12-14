"use client";
import { useEffect, useState } from "react";
import { useLiveData } from "@/components/live";
import { SensorPanel } from "@/components/SensorPanel";
import { Card, ErrorNote, Modal, PageHeader, SimTag, StateBadge } from "@/components/ui";
import { ago, api, fmtNum } from "@/lib/client";
import type { SensorThresholds, SensorView } from "@/lib/types";

const FIELDS: [keyof SensorThresholds, string, string][] = [
  ["warningCm", "Warning level", "cm"], ["criticalCm", "Critical level", "cm"], ["rateThresholdCmMin", "Rate-of-rise trigger", "cm/min"],
  ["avgWindow", "Averaging window", "readings"], ["hysteresisCm", "Hysteresis margin", "cm"], ["cooldownS", "Alert cooldown", "s"],
  ["staleTimeoutS", "Stale-data timeout", "s"], ["hazardRadiusM", "Hazard buffer (driving)", "m"], ["pedestrianBufferM", "Hazard buffer (walking)", "m"],
];

export default function SensorsPage() {
  const { data, error, reload } = useLiveData<{ sensors: SensorView[] }>("/api/sensors", ["reading", "state", "sensor"], 2000);
  const me = useLiveData<{ user: { role: string } }>("/api/auth/me", []).data;
  const [edit, setEdit] = useState<SensorView | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const isAdmin = me?.user.role === "ADMIN";
  return (
    <div>
      <ErrorNote error={error} />
      <PageHeader title="Sensor management" subtitle="Virtual ESP32 monitoring stations. Thresholds are illustrative and editable; real values require a site engineering assessment." />
      <Card bodyClass="overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>Station</th><th>Status</th><th className="text-right">Avg level</th><th className="text-right">Warn / crit</th><th className="text-right">Rate</th><th>Link</th><th className="text-right">Battery</th><th>Last seen</th><th /></tr></thead>
          <tbody>
            {(data?.sensors ?? []).map((s) => (
              <tr key={s.id}>
                <td>
                  <button className="text-left" onClick={() => setDetail(s.id)}>
                    <div className="flex items-center gap-2 font-medium text-navy-900">{s.name}{s.isVirtual && <SimTag />}</div>
                    <div className="mono text-[11px] text-slate-500">{s.id} · {s.areaName}</div>
                  </button>
                </td>
                <td><StateBadge state={s.state} short /></td>
                <td className="text-right tabular-nums">{fmtNum(s.lastAvgCm)} cm</td>
                <td className="text-right tabular-nums text-slate-600">{s.thresholds.warningCm} / {s.thresholds.criticalCm}</td>
                <td className="text-right tabular-nums">{fmtNum(s.lastRateCmMin)}</td>
                <td className="text-slate-600">{s.connectivity}</td>
                <td className="text-right tabular-nums">{s.battery !== null ? `${Math.round(s.battery)}%` : "—"}</td>
                <td className="whitespace-nowrap text-slate-500">{ago(s.lastSeenAt)}</td>
                <td className="whitespace-nowrap text-right">
                  <button className="btn-ghost btn-xs" onClick={() => setDetail(s.id)}>History</button>{" "}
                  {isAdmin && <button className="btn-ghost btn-xs" onClick={() => setEdit(s)}>Configure</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-xs text-slate-500">Each station has its own API key (only a hash is stored). Physical ESP32 devices post to <span className="mono">POST /api/v1/readings</span> exactly like the virtual devices — see the README.</p>
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Station history" wide>{detail && <SensorPanel sensorId={detail} />}</Modal>
      {edit && <ConfigModal sensor={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function ConfigModal({ sensor, onClose, onSaved }: { sensor: SensorView; onClose: () => void; onSaved: () => void }) {
  const [t, setT] = useState<SensorThresholds>(sensor.thresholds);
  const [name, setName] = useState(sensor.name);
  const [interval, setInterval_] = useState(sensor.measurementIntervalS);
  const [ref, setRef] = useState(sensor.referenceHeightCm);
  const [msg, setMsg] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => setT(sensor.thresholds), [sensor]);
  async function save() {
    setMsg(null);
    try {
      await api(`/api/sensors/${sensor.id}`, { method: "PATCH", body: { name, measurementIntervalS: interval, referenceHeightCm: ref, thresholds: t } });
      onSaved();
    } catch (e) { setMsg((e as Error).message); }
  }
  async function rotate(reset = false) {
    if (!reset && !confirm(`Generate a new API key for ${sensor.id}? The current key (and the virtual device) will stop working.`)) return;
    try {
      const r = await api<{ apiKey?: string }>(`/api/sensors/${sensor.id}/rotate-key${reset ? "?reset=virtual" : ""}`, { method: "POST", body: {} });
      setKey(r.apiKey ?? null);
      setMsg(reset ? "Virtual-device key restored." : null);
    } catch (e) { setMsg((e as Error).message); }
  }
  return (
    <Modal open onClose={onClose} title={`Configure ${sensor.id}`} wide>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3"><label className="label">Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label">Measurement interval (s)</label><input className="input" type="number" value={interval} onChange={(e) => setInterval_(Number(e.target.value))} /></div>
        <div><label className="label">Reference height (cm)</label><input className="input" type="number" value={ref} onChange={(e) => setRef(Number(e.target.value))} /></div>
        <div />
        {FIELDS.map(([k, label, unit]) => (
          <div key={k}><label className="label">{label} ({unit})</label><input className="input" type="number" step="any" value={t[k]} onChange={(e) => setT({ ...t, [k]: Number(e.target.value) })} /></div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">Saving re-classifies the station immediately with the new thresholds. Changes are logged.</p>
      {msg && <p className="mt-2 text-sm text-crit">{msg}</p>}
      {key && <div className="mt-3 rounded-md bg-amber-50 p-3 text-xs"><b>New API key (shown once):</b><div className="mono mt-1 break-all">{key}</div></div>}
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <div className="flex gap-2"><button className="btn-ghost btn-xs" onClick={() => rotate(false)}>Rotate API key</button>{sensor.isVirtual && <button className="btn-ghost btn-xs" onClick={() => rotate(true)}>Restore virtual key</button>}</div>
        <div className="flex gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save configuration</button></div>
      </div>
    </Modal>
  );
}
