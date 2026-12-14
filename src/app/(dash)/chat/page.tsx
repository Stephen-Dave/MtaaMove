"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveData } from "@/components/live";
import { Card, PageHeader } from "@/components/ui";
import { api, fmtTime } from "@/lib/client";
import { NODES } from "@/lib/nairobi-data";

interface Msg { id: number; phone: string; direction: "IN" | "OUT"; kind: string; body: string; channel: string; status: string | null; created_at: string; meta: { alertLevel?: string | null } | null }
interface Thread { phone: string; n: number; last_at: string; name: string | null; status: string | null }
interface Sub { id: string; phone: string; name: string | null; status: string }

const QUICK = ["Hi", "1", "2", "3", "4", "5", "STOP", "route from Westlands to Kenyatta Avenue by car", "check Nyayo"];

function linkify(text: string) {
  const parts = text.split(/(https?:\/\/\S+)/g);
  return parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="break-all text-sky-700 underline">{p.length > 60 ? p.slice(0, 57) + "…" : p}</a> : <span key={i}>{p}</span>));
}

export default function ChatPage() {
  const subs = useLiveData<{ subscribers: Sub[] }>("/api/subscribers", []).data?.subscribers ?? [];
  const waMode = useLiveData<{ integrations: { whatsapp: { mode: string } } }>("/api/settings", []).data?.integrations.whatsapp.mode;
  const threads = useLiveData<{ threads: Thread[] }>("/api/chat/simulate", ["chat"], 1500).data?.threads ?? [];
  const [phone, setPhone] = useState("+254700000101");
  const [custom, setCustom] = useState("");
  const { data } = useLiveData<{ messages: Msg[] }>(`/api/chat/messages?phone=${encodeURIComponent(phone)}`, ["chat"], 250);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loc, setLoc] = useState(NODES[0].id);
  const bottom = useRef<HTMLDivElement>(null);
  const msgs = data?.messages ?? [];
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length]);

  const contacts = useMemo(() => {
    const m = new Map<string, { phone: string; name: string | null; status: string | null; last?: string }>();
    for (const s of subs) m.set(s.phone, { phone: s.phone, name: s.name, status: s.status });
    for (const t of threads) m.set(t.phone, { ...(m.get(t.phone) ?? { phone: t.phone, name: t.name, status: t.status }), last: t.last_at });
    return [...m.values()].sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""));
  }, [subs, threads]);
  const current = contacts.find((c) => c.phone === phone);

  async function send(body: { text?: string; location?: { lat: number; lng: number; name?: string } }) {
    setBusy(true); setErr(null);
    try { await api("/api/chat/simulate", { body: { phone, ...body } }); setText(""); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <PageHeader title="WhatsApp simulator" subtitle="Messages go through the same chatbot engine as the real WhatsApp Cloud API webhook. Automated alerts to subscribers appear here when they are generated." />
      {waMode === "cloud" && (
        <div className="mb-4 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Real WhatsApp is on. Conversations with real numbers appear in this list with Meta’s delivery status. Messages you type here still go only to the in-app simulator, never to real phones.
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[300px,1fr]">
        <Card title="Simulated contacts" bodyClass="p-0">
          <div className="border-b border-slate-100 p-3">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { setPhone(custom.trim().replace(/^0/, "+254")); setCustom(""); } }}>
              <input className="input py-1 text-xs" placeholder="New number e.g. +254700000150" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="New simulated phone number" />
              <button className="btn-ghost btn-xs">Open</button>
            </form>
            <p className="mt-1.5 text-[11px] text-slate-500">Use fictitious numbers only — nothing is sent to real phones in simulator mode.</p>
          </div>
          <ul className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
            {contacts.map((c) => (
              <li key={c.phone}>
                <button className={`flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 ${c.phone === phone ? "bg-emerald-50" : ""}`} onClick={() => setPhone(c.phone)}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-600">{(c.name ?? "#").slice(0, 2).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-navy-900">{c.name ?? c.phone}</div>
                    <div className="truncate text-xs text-slate-500">{c.phone} · {c.status ? c.status.toLowerCase() : "not subscribed"}</div>
                  </div>
                  {c.last && <span className="text-[10px] text-slate-400">{fmtTime(c.last).slice(0, 5)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <section className="card flex h-[calc(100vh-170px)] min-h-[560px] flex-col overflow-hidden">
          <div className="flex items-center gap-3 bg-[#075e54] px-4 py-2.5 text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">MM</span>
            <div className="leading-tight"><div className="text-sm font-semibold">MtaaMove</div><div className="text-[11px] text-white/80">Chat with {current?.name ?? phone} · {phone}</div></div>
            <span className="ml-auto rounded border border-white/40 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">Simulator</span>
          </div>
          <div className="wa-bg flex-1 space-y-2 overflow-y-auto px-3 py-4 sm:px-6" aria-live="polite">
            {msgs.length === 0 && <div className="mx-auto max-w-sm rounded-lg bg-amber-50 px-3 py-2 text-center text-xs text-amber-900">No messages yet. Say “Hi” to start, or wait for an automated alert if this number is subscribed.</div>}
            {msgs.map((m) => {
              const mine = m.direction === "IN"; // the simulated user's own messages
              const isAlert = m.kind === "alert";
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-lg px-3 py-2 text-[13.5px] leading-snug shadow-sm sm:max-w-[70%] ${mine ? "bg-[#d9fdd3]" : "bg-white"} ${isAlert ? (m.meta?.alertLevel === "L2_CRITICAL" ? "border-l-4 border-crit" : m.meta?.alertLevel === "RECOVERY" ? "border-l-4 border-ok" : "border-l-4 border-warn") : ""}`}>
                    {isAlert && <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Automated alert</div>}
                    <div className="whitespace-pre-wrap break-words text-slate-800">{linkify(m.body)}</div>
                    <div className="mt-1 text-right text-[10px] text-slate-500">{fmtTime(m.created_at).slice(0, 5)}{!mine && m.status ? ` · ${m.status}` : ""}</div>
                  </div>
                </div>
              );
            })}
            <div ref={bottom} />
          </div>
          <div className="border-t border-slate-200 bg-[#f0f2f5] p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK.map((q) => <button key={q} className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => send({ text: q })}>{q.length > 28 ? q.slice(0, 26) + "…" : q}</button>)}
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <select className="input w-auto py-1 text-xs" value={loc} onChange={(e) => setLoc(e.target.value)} aria-label="Location to share">{NODES.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
              <button className="btn-ghost btn-xs" disabled={busy} onClick={() => { const n = NODES.find((x) => x.id === loc)!; send({ location: { lat: n.point.lat + 0.0007, lng: n.point.lng - 0.0005, name: `Near ${n.name}` } }); }}>📍 Share location</button>
              {err && <span className="text-xs text-crit">{err}</span>}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ text }); }}>
              <input className="input flex-1 rounded-full" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" />
              <button className="btn rounded-full bg-[#00a884] px-4 text-white hover:bg-[#008f72]" disabled={busy || !text.trim()}>Send</button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
