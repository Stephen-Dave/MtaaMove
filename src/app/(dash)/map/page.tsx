"use client";
import { useState } from "react";
import { useLiveData } from "@/components/live";
import { FloodMap } from "@/components/FloodMap";
import { SensorPanel } from "@/components/SensorPanel";
import { Legend } from "@/components/Legend";
import { Card, ErrorNote, PageHeader, StateDot, Toggle } from "@/components/ui";
import { fmtNum } from "@/lib/client";
import type { OverviewData } from "@/lib/client-types";

export default function MapPage() {
  const { data, error } = useLiveData<OverviewData>("/api/overview", ["reading", "state", "alert", "sensor"], 1500);
  const [selected, setSelected] = useState<string | null>(null);
  const [zones, setZones] = useState<"driving" | "walking" | "off">("driving");
  const [roads, setRoads] = useState(true);
  const [stateFilter, setStateFilter] = useState<string>("ALL");
  if (!data) return <div className="text-sm text-slate-500">{error ?? "Loading map…"}</div>;
  const sensors = data.sensors.filter((s) => stateFilter === "ALL" || (stateFilter === "OFFLINE" ? ["FAULT", "STALE", "UNKNOWN"].includes(s.state) : s.state === stateFilter));
  return (
    <div>
      <ErrorNote error={error} />
      <PageHeader title="Live monitoring map" subtitle="Click a station for details. Hazard zones are estimated buffers around stations until actual flood extents are mapped." />
      <div className="grid gap-4 xl:grid-cols-[1fr,400px]">
        <Card bodyClass="p-2" title="Nairobi Metropolitan Area" actions={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-slate-600">Hazard zones
              <select className="input w-auto py-0.5 text-xs" value={zones} onChange={(e) => setZones(e.target.value as typeof zones)}>
                <option value="driving">Driving buffers</option><option value="walking">Pedestrian buffers (wider)</option><option value="off">Hidden</option>
              </select>
            </label>
            <Toggle checked={roads} onChange={setRoads} label="Affected road sections" />
            <select className="input w-auto py-0.5 text-xs" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} aria-label="Filter stations">
              <option value="ALL">All stations</option><option value="CRITICAL">Critical</option><option value="WARNING">Warning</option><option value="NORMAL">Normal</option><option value="OFFLINE">Offline / fault</option>
            </select>
          </div>
        }>
          <FloodMap sensors={sensors} zones={zones === "off" ? [] : data.zones[zones]} showRoads={roads} selectedId={selected} onSelect={setSelected} className="h-[calc(100vh-230px)] min-h-[420px]" />
          <Legend />
        </Card>
        <Card bodyClass="p-0" title={selected ? "Station details" : "Stations"}>
          {selected ? <SensorPanel sensorId={selected} onClose={() => setSelected(null)} /> : (
            <ul className="divide-y divide-slate-100">
              {[...data.sensors].sort((a, b) => rank(b.state) - rank(a.state)).map((s) => (
                <li key={s.id}>
                  <button className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setSelected(s.id)}>
                    <StateDot state={s.state} size={11} />
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-navy-900">{s.name}</div><div className="truncate text-xs text-slate-500">{s.id} · {s.roadName}</div></div>
                    <div className="text-right text-sm tabular-nums">{fmtNum(s.lastAvgCm)}<span className="text-xs text-slate-400"> cm</span></div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
const rank = (s: string) => ({ CRITICAL: 5, WARNING: 4, FAULT: 3, STALE: 2, UNKNOWN: 1, NORMAL: 0 })[s] ?? 0;
