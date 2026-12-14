"use client";
import { useState } from "react";
import { useLiveData } from "@/components/live";
import { Card, ErrorNote, Modal, PageHeader, Toggle } from "@/components/ui";
import { api, fmtDateTime } from "@/lib/client";

interface Sub { id: string; phone: string; name: string | null; status: string; consent_at: string | null; consent_method: string | null; areas: string[]; prefs: { warnings: boolean; critical: boolean; recovery: boolean }; is_demo: number; last_inbound_at: string | null }
interface Resp { subscribers: Sub[]; areas: { id: string; name: string }[] }

export default function SubscribersPage() {
  const { data, error, reload } = useLiveData<Resp>("/api/subscribers", ["chat"], 2000);
  const me = useLiveData<{ user: { role: string } }>("/api/auth/me", []).data?.user.role;
  const [edit, setEdit] = useState<Sub | "new" | null>(null);
  const areaName = (id: string) => (id === "ALL" ? "All areas" : data?.areas.find((a) => a.id === id)?.name ?? id);
  const canEdit = me === "ADMIN" || me === "OPERATOR";
  return (
    <div>
      <ErrorNote error={error} />
      <PageHeader title="Users & subscribers" subtitle="Alerts are only ever sent to subscribers who explicitly opted in. Demo subscribers use fictitious numbers."
        actions={canEdit && <button className="btn-primary" onClick={() => setEdit("new")}>Register subscriber</button>} />
      <Card bodyClass="overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>Subscriber</th><th>Status</th><th>Alert areas</th><th>Notifications</th><th>Consent record</th><th /></tr></thead>
          <tbody>
            {(data?.subscribers ?? []).map((s) => (
              <tr key={s.id}>
                <td><div className="font-medium text-navy-900">{s.name ?? "—"}</div><div className="mono text-[11px] text-slate-500">{s.phone}{s.is_demo ? " · demo" : ""}</div></td>
                <td><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s.status === "ACTIVE" ? "bg-green-50 text-green-700" : s.status === "PENDING" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{s.status.toLowerCase()}</span></td>
                <td className="max-w-[260px] text-xs text-slate-600">{s.areas.map(areaName).join(", ") || "—"}</td>
                <td className="text-xs text-slate-600">{[s.prefs.warnings && "Level 1", s.prefs.critical && "Level 2", s.prefs.recovery && "Recovery"].filter(Boolean).join(" · ")}</td>
                <td className="text-xs text-slate-500">{s.consent_at ? <>{fmtDateTime(s.consent_at)}<div>{s.consent_method}</div></> : "No consent recorded"}</td>
                <td className="text-right">{canEdit && <button className="btn-ghost btn-xs" onClick={() => setEdit(s)}>Edit</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {edit && data && <SubModal sub={edit === "new" ? null : edit} areas={data.areas} isAdmin={me === "ADMIN"} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function SubModal({ sub, areas, isAdmin, onClose, onSaved }: { sub: Sub | null; areas: { id: string; name: string }[]; isAdmin: boolean; onClose: () => void; onSaved: () => void }) {
  const [phone, setPhone] = useState(sub?.phone ?? "");
  const [name, setName] = useState(sub?.name ?? "");
  const [sel, setSel] = useState<string[]>(sub?.areas ?? []);
  const [prefs, setPrefs] = useState(sub?.prefs ?? { warnings: true, critical: true, recovery: true });
  const [status, setStatus] = useState(sub?.status ?? "ACTIVE");
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const needsConsent = !sub || (status === "ACTIVE" && sub.status !== "ACTIVE");
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  async function save() {
    setErr(null);
    try {
      if (!sub) await api("/api/subscribers", { body: { phone, name: name || undefined, areas: sel, prefs, consent } });
      else await api(`/api/subscribers/${sub.id}`, { method: "PATCH", body: { name: name || null, areas: sel, prefs, status, ...(needsConsent ? { consent } : {}) } });
      onSaved();
    } catch (e) { setErr((e as Error).message.replace(/_/g, " ")); }
  }
  async function del() {
    if (!sub || !confirm("Delete this subscriber and their delivery history?")) return;
    try { await api(`/api/subscribers/${sub.id}`, { method: "DELETE" }); onSaved(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal open onClose={onClose} title={sub ? "Edit subscriber" : "Register subscriber"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">WhatsApp number</label><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!!sub} placeholder="+2547…" /></div>
        <div><label className="label">Name (optional)</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
      </div>
      <div className="mt-3"><span className="label">Alert areas</span>
        <div className="flex flex-wrap gap-1.5">{[{ id: "ALL", name: "All areas" }, ...areas].map((a) => (
          <button type="button" key={a.id} onClick={() => toggle(a.id)} className={`rounded-full border px-2.5 py-0.5 text-xs ${sel.includes(a.id) ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-600"}`}>{a.name}</button>
        ))}</div>
      </div>
      <div className="mt-3 flex flex-wrap gap-4">
        <Toggle checked={prefs.warnings} onChange={(v) => setPrefs({ ...prefs, warnings: v })} label="Level 1 warnings" />
        <Toggle checked={prefs.critical} onChange={(v) => setPrefs({ ...prefs, critical: v })} label="Level 2 critical alerts" />
        <Toggle checked={prefs.recovery} onChange={(v) => setPrefs({ ...prefs, recovery: v })} label="Recovery updates" />
      </div>
      {sub && <div className="mt-3"><label className="label">Status</label><select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="ACTIVE">Active</option><option value="UNSUBSCRIBED">Unsubscribed</option></select></div>}
      {needsConsent && (
        <label className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          I confirm this person has explicitly agreed to receive MtaaMove flood alerts on WhatsApp for the selected areas and knows they can reply STOP at any time.
        </label>
      )}
      {err && <p className="mt-2 text-sm text-crit">{err}</p>}
      <div className="mt-4 flex justify-between gap-2">
        <div>{sub && isAdmin && <button className="btn-ghost text-crit" onClick={del}>Delete</button>}</div>
        <div className="flex gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save} disabled={!sel.length || (needsConsent && !consent)}>Save</button></div>
      </div>
    </Modal>
  );
}
