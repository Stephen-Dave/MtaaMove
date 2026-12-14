"use client";
import { useState } from "react";
import { useLiveData } from "@/components/live";
import { Card, PageHeader } from "@/components/ui";
import { api, fmtDateTime } from "@/lib/client";

interface SettingsResp {
  mode: string;
  integrations: {
    googleRouting: { configured: boolean; note: string };
    googleMapsBrowser: { configured: boolean; note: string };
    whatsapp: { mode: string; configured: boolean; webhookSecretSet: boolean; verifyTokenSet: boolean; templates: { warning: boolean; critical: boolean; recovery: boolean } };
    sensorKeys: { secretConfigured: boolean };
  };
  settings: { whatsappFailRate: number };
  users: { id: string; email: string; name: string; role: string; created_at: string }[];
  events: { id: number; type: string; severity: string; source: string; message: string; created_at: string }[];
  you: { email: string; role: string };
}

function Row({ name, ok, children }: { name: string; ok: boolean | "partial"; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-slate-100 py-3 last:border-0">
      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${ok === true ? "bg-ok" : ok === "partial" ? "bg-warn" : "bg-slate-300"}`} />
      <div><div className="text-sm font-medium text-navy-900">{name}</div><div className="text-xs text-slate-600">{children}</div></div>
    </div>
  );
}

function WhatsAppCard({ mode, configured }: { mode: string; configured: boolean }) {
  const [res, setRes] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(body: Record<string, unknown>) {
    setBusy(true); setRes(null);
    try {
      const r = await api<{ ok: boolean; error?: string; displayPhoneNumber?: string; verifiedName?: string; qualityRating?: string; messageId?: string }>("/api/settings/whatsapp", { body });
      setOk(r.ok);
      setRes(r.ok ? (body.action === "check" ? `Connected to Meta: ${r.verifiedName ?? "business"} (${r.displayPhoneNumber ?? "number"}), quality ${r.qualityRating ?? "n/a"}.` : `Accepted by Meta (message id ${r.messageId}). Check the phone — delivery receipts appear on the WhatsApp page.`) : r.error ?? "Failed");
    } catch (e) { setOk(false); setRes((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Card title="WhatsApp Cloud API">
      <p className="text-sm text-slate-600">Mode: <b>{mode === "cloud" ? "Meta Cloud API (real WhatsApp)" : "in-app simulator"}</b>{mode === "cloud" && !configured ? " — credentials missing in .env.local" : ""}. Credentials are read from <span className="mono">.env.local</span> and never shown here.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn-ghost" disabled={busy} onClick={() => run({ action: "check" })}>Check connection</button>
        <input className="input w-56" placeholder="+2547… (a test recipient)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Test recipient phone number" />
        <button className="btn-primary" disabled={busy || !phone.trim()} onClick={() => run({ action: "test", phone })}>Send test message</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">The test sends Meta’s sample <span className="mono">hello_world</span> template. While your Meta app is in development mode, the number must be added as a test recipient in the Meta dashboard.</p>
      {res && <p className={`mt-2 text-sm ${ok ? "text-ok" : "text-crit"}`}>{res}</p>}
    </Card>
  );
}

export default function SettingsPage() {
  const { data, reload } = useLiveData<SettingsResp>("/api/settings", ["event"], 3000);
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return <div className="text-sm text-slate-500">Loading…</div>;
  const i = data.integrations;
  const isAdmin = data.you.role === "ADMIN";
  async function setFail(v: number) {
    try { await api("/api/settings", { method: "PATCH", body: { whatsappFailRate: v } }); setMsg(null); reload(); } catch (e) { setMsg((e as Error).message); }
  }
  return (
    <div>
      <PageHeader title="System settings" subtitle={`Signed in as ${data.you.email} (${data.you.role}). Secrets are read from environment variables and never sent to the browser.`} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Operating mode & integrations">
          <Row name={`System mode: ${data.mode === "simulation" ? "SIMULATION" : "LIVE"}`} ok={true}>
            {data.mode === "simulation" ? "Only virtual sensors (simulation_mode=true) are accepted, and every reading, alert and message is labelled simulated. Set SYSTEM_MODE=live to reject simulated readings." : "Simulated readings are rejected. The simulator and demo controls are disabled."}
          </Row>
          <Row name="Google Routes & Geocoding (server key)" ok={i.googleRouting.configured}>{i.googleRouting.note}</Row>
          <Row name="Google Maps JavaScript API (browser key)" ok={i.googleMapsBrowser.configured}>{i.googleMapsBrowser.note}</Row>
          <Row name={`WhatsApp delivery: ${i.whatsapp.mode === "cloud" ? "Meta Cloud API" : "in-app simulator"}`} ok={i.whatsapp.mode === "cloud" ? (i.whatsapp.configured ? true : "partial") : true}>
            {i.whatsapp.mode === "cloud"
              ? <>Credentials {i.whatsapp.configured ? "present" : "MISSING"} · webhook secret {i.whatsapp.webhookSecretSet ? "set" : "missing"} · verify token {i.whatsapp.verifyTokenSet ? "set" : "missing"} · templates: L1 {i.whatsapp.templates.warning ? "✓" : "✗"} L2 {i.whatsapp.templates.critical ? "✓" : "✗"} recovery {i.whatsapp.templates.recovery ? "✓" : "✗"} (required for messages outside Meta’s 24-hour window).</>
              : "Alerts and chatbot replies are delivered to the WhatsApp simulator. Set WHATSAPP_MODE=cloud plus credentials to use the real API (untested in this build)."}
          </Row>
          <Row name="Sensor authentication" ok={i.sensorKeys.secretConfigured ? true : "partial"}>
            Per-sensor API keys (hash stored). {i.sensorKeys.secretConfigured ? "SENSOR_KEY_SECRET is set." : "Using the development SENSOR_KEY_SECRET — set your own before any shared deployment."}
          </Row>
        </Card>

        {isAdmin && <WhatsAppCard mode={i.whatsapp.mode} configured={i.whatsapp.configured} />}

        <Card title="Failure injection (testing fail-safe behaviour)">
          <p className="text-sm text-slate-600">Simulate WhatsApp delivery failures for automated alerts. Failed deliveries are recorded, logged and shown on the alerts page — never silently dropped.</p>
          <div className="mt-3 flex items-center gap-3">
            <input type="range" min={0} max={1} step={0.1} value={data.settings.whatsappFailRate} disabled={!isAdmin} onChange={(e) => setFail(Number(e.target.value))} aria-label="Delivery failure rate" />
            <b className="tabular-nums">{Math.round(data.settings.whatsappFailRate * 100)}%</b> of alert messages fail
          </div>
          {!isAdmin && <p className="mt-2 text-xs text-slate-500">Administrator role required.</p>}
          {msg && <p className="mt-2 text-sm text-crit">{msg}</p>}
          <p className="mt-4 text-sm text-slate-600">Other failure drills: disconnect a device or enable “Sensor error” in the Simulation centre (stations become <i>offline/unknown</i>, never “normal”); stop the server to see the dashboard’s disconnected banner.</p>
        </Card>

        {isAdmin && (
          <Card title="Dashboard users (role-based access)" bodyClass="p-0">
            <table className="tbl"><thead><tr><th>User</th><th>Role</th><th>Can</th></tr></thead>
              <tbody>{data.users.map((u) => (
                <tr key={u.id}><td><div className="font-medium">{u.name}</div><div className="text-xs text-slate-500">{u.email}</div></td><td>{u.role}</td>
                  <td className="text-xs text-slate-600">{u.role === "ADMIN" ? "Everything, incl. thresholds, keys, settings, deleting subscribers" : u.role === "OPERATOR" ? "Run simulations, chatbot simulator, manage subscribers" : "Read-only; subscriber numbers masked"}</td></tr>
              ))}</tbody></table>
          </Card>
        )}

        <Card title="System event log" bodyClass="p-0" className={isAdmin ? "" : "xl:col-span-2"}>
          <ul className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto text-xs">
            {data.events.map((e) => (
              <li key={e.id} className="flex gap-3 px-4 py-2">
                <span className="w-32 shrink-0 tabular-nums text-slate-400">{fmtDateTime(e.created_at)}</span>
                <span className={`w-14 shrink-0 font-semibold uppercase ${e.severity === "error" ? "text-crit" : e.severity === "warning" ? "text-warn" : "text-slate-400"}`}>{e.severity}</span>
                <span className="text-slate-700">{e.message}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
