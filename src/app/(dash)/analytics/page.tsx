"use client";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend as RLegend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLiveData } from "@/components/live";
import { Card, ErrorNote, Kpi, PageHeader, Empty } from "@/components/ui";
import { fmtDateTime, fmtNum, fmtTime } from "@/lib/client";

interface AnalyticsData {
  filter: { from: string; to: string };
  bucketS: number;
  byLevel: { level: string; n: number; broadcast: number }[];
  overTime: { bucket: number; level: string; n: number }[];
  deliveries: { status: string; n: number }[];
  latency: { avg_s: number | null; min_s: number | null; max_s: number | null; n: number };
  incidents: { day: string; n: number; critical: number }[];
  incidentsBySensor: { sensor_id: string; name: string; n: number }[];
  series: { sensorId: string; name: string; warningCm: number; criticalCm: number; points: { bucket: number; level: number; simulated: number }[] }[];
  readingStats: { total: number; valid: number; simulated: number };
  sensorStatus: { total: number; operational: number; offline: number; critical: string[] };
  areas: { id: string; name: string }[];
  sensors: { id: string; name: string }[];
}

const PALETTE = ["#0e8fb5", "#14a39a", "#7c3aed", "#db2777", "#ea580c", "#65a30d", "#0891b2", "#4f46e5", "#be123c", "#a16207"];
const RANGES: [string, number][] = [["Last 30 min", 30], ["Last 2 h", 120], ["Last 6 h", 360], ["Last 24 h", 1440], ["Last 7 days", 10080]];

export default function AnalyticsPage() {
  const [range, setRange] = useState(120);
  const [area, setArea] = useState("");
  const [sensor, setSensor] = useState("");
  const [severity, setSeverity] = useState("");
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState<number | null>(null); // set on the client only (avoids SSR/client time mismatch)
  useEffect(() => setNow(Date.now()), [range, area, sensor, severity, tick]);
  const qs = useMemo(() => {
    if (now === null) return "";
    const to = new Date(now), from = new Date(now - range * 60000);
    return new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), ...(area && { area }), ...(sensor && { sensor }), ...(severity && { severity }) }).toString();
  }, [now, range, area, sensor, severity]);
  const { data, error } = useLiveData<AnalyticsData>(qs ? `/api/analytics?${qs}` : null, ["alert", "delivery"], 5000);

  const levelSeries = useMemo(() => {
    if (!data) return [];
    const m = new Map<number, Record<string, number>>();
    for (const r of data.overTime) { const row = m.get(r.bucket) ?? { t: r.bucket * 1000 }; row[r.level] = r.n; m.set(r.bucket, row); }
    return [...m.values()];
  }, [data]);
  const waterSeries = useMemo(() => {
    if (!data) return [];
    const m = new Map<number, Record<string, number>>();
    for (const s of data.series) for (const p of s.points) { const row = m.get(p.bucket) ?? { t: p.bucket * 1000 }; row[s.sensorId] = Math.round(p.level * 10) / 10; m.set(p.bucket, row); }
    return [...m.values()].sort((a, b) => a.t - b.t);
  }, [data]);

  const count = (lvl: string) => data?.byLevel.find((x) => x.level === lvl)?.n ?? 0;
  const dl = (st: string) => data?.deliveries.find((x) => x.status === st)?.n ?? 0;
  const dTotal = (data?.deliveries ?? []).reduce((n, x) => n + x.n, 0);
  const simShare = data && data.readingStats.total ? Math.round((data.readingStats.simulated / data.readingStats.total) * 100) : 0;

  return (
    <div>
      <ErrorNote error={error} />
      <PageHeader title="Historical analytics" subtitle={data ? `${fmtDateTime(data.filter.from)} → ${fmtDateTime(data.filter.to)} (EAT)` : undefined}
        actions={<>
          <select className="input w-auto" value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label="Date range">{RANGES.map(([l, v]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="input w-auto" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area"><option value="">All areas</option>{data?.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <select className="input w-auto" value={sensor} onChange={(e) => setSensor(e.target.value)} aria-label="Sensor"><option value="">All sensors</option>{data?.sensors.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.name}</option>)}</select>
          <select className="input w-auto" value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity"><option value="">All severities</option><option value="L2_CRITICAL">Level 2</option><option value="L1_WARNING">Level 1</option><option value="RECOVERY">Recovery</option></select>
          <button className="btn-ghost" onClick={() => setTick((x) => x + 1)}>Refresh</button>
        </>} />

      {data && (
        <div className="mb-4 rounded-lg border border-dashed border-violet-300 bg-violet-50 px-3 py-2 text-xs text-violet-900">
          Data provenance: {data.readingStats.total.toLocaleString()} readings in range, <b>{simShare}% simulated</b> (virtual sensors), {100 - simShare}% measured. Hazard zones and route risk are <b>estimated</b> from station buffers.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi label="Operational sensors" value={data ? `${data.sensorStatus.operational}/${data.sensorStatus.total}` : "—"} />
        <Kpi label="Offline / no data" value={data?.sensorStatus.offline ?? "—"} tone={data?.sensorStatus.offline ? "muted" : "default"} />
        <Kpi label="Level 1 alerts" value={count("L1_WARNING")} tone={count("L1_WARNING") ? "warn" : "default"} />
        <Kpi label="Level 2 alerts" value={count("L2_CRITICAL")} tone={count("L2_CRITICAL") ? "crit" : "default"} />
        <Kpi label="Flood events" value={(data?.incidents ?? []).reduce((n, x) => n + x.n, 0)} hint="incidents opened" />
        <Kpi label="Deliveries sent" value={`${dl("SENT")}/${dTotal}`} hint={dl("FAILED") ? <span className="text-crit">{dl("FAILED")} failed</span> : undefined} />
        <Kpi label="Detection → notification" value={data?.latency.avg_s !== null && data?.latency.avg_s !== undefined ? `${fmtNum(data.latency.avg_s, 2)} s` : "—"} hint={data?.latency.n ? `avg over ${data.latency.n} msgs` : "no deliveries"} />
        <Kpi label="Critical now" value={data?.sensorStatus.critical.length ?? 0} tone={data?.sensorStatus.critical.length ? "crit" : "default"} hint={data?.sensorStatus.critical.join(", ") || undefined} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="Water levels over time (cm, bucketed averages)" className="xl:col-span-2">
          {waterSeries.length === 0 ? <Empty>No readings in this range.</Empty> : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={waterSeries} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#eef2f6" vertical={false} />
                <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => fmtTime(new Date(t).toISOString()).slice(0, 5)} tick={{ fontSize: 11 }} stroke="#cbd5e1" />
                <YAxis tick={{ fontSize: 11 }} stroke="#cbd5e1" unit=" cm" width={56} />
                <Tooltip labelFormatter={(t) => fmtDateTime(new Date(Number(t)).toISOString())} />
                <RLegend wrapperStyle={{ fontSize: 12 }} />
                {data!.series.map((s, i) => <Line key={s.sensorId} dataKey={s.sensorId} name={`${s.sensorId} ${s.name}`} stroke={PALETTE[i % PALETTE.length]} dot={false} strokeWidth={1.8} isAnimationActive={false} connectNulls />)}
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="Alerts generated over time">
          {levelSeries.length === 0 ? <Empty>No alerts in this range.</Empty> : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={levelSeries} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
                <CartesianGrid stroke="#eef2f6" vertical={false} />
                <XAxis dataKey="t" tickFormatter={(t) => fmtTime(new Date(t).toISOString()).slice(0, 5)} tick={{ fontSize: 11 }} stroke="#cbd5e1" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#cbd5e1" />
                <Tooltip labelFormatter={(t) => fmtDateTime(new Date(Number(t)).toISOString())} />
                <RLegend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="L1_WARNING" name="Level 1" stackId="a" fill="#d97706" />
                <Bar dataKey="L2_CRITICAL" name="Level 2" stackId="a" fill="#dc2626" />
                <Bar dataKey="RECOVERY" name="Recovery" stackId="a" fill="#16a34a" />
                <Bar dataKey="SENSOR_FAULT" name="Sensor fault" stackId="a" fill="#6b7280" />
                <Bar dataKey="SENSOR_STALE" name="Sensor offline" stackId="a" fill="#9ca3af" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="Flood event frequency by station">
          {(data?.incidentsBySensor ?? []).length === 0 ? <Empty>No flood events in this range.</Empty> : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data!.incidentsBySensor} layout="vertical" margin={{ top: 5, right: 20, bottom: 0, left: 20 }}>
                <CartesianGrid stroke="#eef2f6" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} stroke="#cbd5e1" />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} stroke="#cbd5e1" />
                <Tooltip />
                <Bar dataKey="n" name="Flood events" fill="#0e8fb5" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <Card title="Download reports (CSV)" className="mt-4">
        <p className="mb-3 text-sm text-slate-600">Exports use the filters above. Every row includes a <span className="mono">data_origin</span> column (SIMULATED or MEASURED); subscriber numbers are masked.</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn-ghost" href={`/api/export?type=readings&${qs}`}>Sensor readings</a>
          <a className="btn-ghost" href={`/api/export?type=alerts&${qs}`}>Alerts</a>
          <a className="btn-ghost" href={`/api/export?type=deliveries&${qs}`}>Alert deliveries</a>
        </div>
      </Card>
    </div>
  );
}
