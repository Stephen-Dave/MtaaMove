"use client";
import { useState } from "react";
import { Logo } from "@/components/Logo";

export default function LoginPage() {
  const [email, setEmail] = useState("admin@mtaamove.local");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    setBusy(false);
    if (r.ok) { const next = new URLSearchParams(location.search).get("next"); location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/"; }
    else setError(r.status === 429 ? "Too many attempts — wait a minute." : "Incorrect email or password.");
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-navy-950 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Logo dark /></div>
        <form onSubmit={submit} className="rounded-2xl bg-white p-6 shadow-xl">
          <h1 className="text-lg font-semibold text-slate-900">Operations console sign-in</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">Flood monitoring for the Nairobi Metropolitan Area.</p>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input mb-3" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label className="label" htmlFor="pw">Password</label>
          <input id="pw" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <p className="mt-3 text-sm text-crit">{error}</p>}
          <button className="btn-primary mt-5 w-full py-2" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-700">Demo accounts (simulation mode)</p>
            <p className="mono mt-1">admin@mtaamove.local / mtaamove-admin</p>
            <p className="mono">operator@mtaamove.local / mtaamove-operator</p>
            <p className="mono">viewer@mtaamove.local / mtaamove-viewer</p>
          </div>
        </form>
      </div>
    </main>
  );
}
