"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { LiveProvider, useLive, useLiveData } from "./live";
import type { AlertView, Role } from "@/lib/types";

const NAV: { href: string; label: string; icon: string }[] = [
  { href: "/", label: "Overview", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/map", label: "Live map", icon: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14" },
  { href: "/sensors", label: "Sensors", icon: "M12 3v4m0 10v4M5 12H3m18 0h-2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" },
  { href: "/alerts", label: "Flood alerts", icon: "M12 4 2.5 20h19L12 4zm0 6v4m0 3v.5" },
  { href: "/analytics", label: "Analytics", icon: "M4 20V10m6 10V4m6 16v-7m6 7H2" },
  { href: "/routes", label: "Route planner", icon: "M6 18a2 2 0 1 0 0 .01M18 6a2 2 0 1 0 0 .01M6 16V9a3 3 0 0 1 3-3h7M18 8v7a3 3 0 0 1-3 3H8" },
  { href: "/chat", label: "WhatsApp simulator", icon: "M4 20l1.3-3.9A8 8 0 1 1 8 19.3L4 20z" },
  { href: "/simulator", label: "Simulation centre", icon: "M4 6h10M4 12h6m-6 6h12M17 4v4m-4 4v4m6 0v4" },
  { href: "/subscribers", label: "Subscribers", icon: "M16 19v-1a4 4 0 0 0-8 0v1m4-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7 8v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6" },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.5a7.5 7.5 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.2 1.3l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z" },
];

function Icon({ d }: { d: string }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
}

function CriticalBanner() {
  const { data } = useLiveData<{ alerts: AlertView[] }>("/api/alerts?status=ACTIVE&level=L2_CRITICAL", ["alert", "state"]);
  const crit = data?.alerts ?? [];
  if (!crit.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-crit px-4 py-2 text-sm font-medium text-white lg:px-6" role="alert">
      <span className="rounded bg-white/20 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide">Level 2</span>
      <span>Critical flooding: {crit.map((a) => a.sensorName).join(" · ")}</span>
      <Link href="/map" className="ml-auto underline underline-offset-2">View on map →</Link>
    </div>
  );
}

function TopBar({ user, mode, onMenu }: { user: { name: string; role: Role }; mode: string; onMenu: () => void }) {
  const { connected, sim } = useLive();
  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="flex h-14 items-center gap-3 px-4 lg:px-6">
        <button className="btn-ghost btn-xs lg:hidden" onClick={onMenu} aria-label="Open navigation">☰</button>
        {mode === "simulation" ? (
          <span className="rounded-md border border-dashed border-violet-400 bg-violet-50 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-violet-700" title="All sensor readings come from the virtual sensor network">
            Simulation mode · illustrative sensors
          </span>
        ) : (
          <span className="rounded-md bg-teal-600 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-white">Live mode</span>
        )}
        {sim && mode === "simulation" && (
          <span className="hidden text-xs text-slate-500 md:inline">Virtual network: <b className={sim.running ? "text-ok" : "text-slate-600"}>{sim.running ? "running" : "stopped"}</b> · {sim.scenario.replace(/_/g, " ")} · {sim.speed}×</span>
        )}
        <div className="ml-auto flex items-center gap-4">
          <span className={`flex items-center gap-1.5 text-xs font-medium ${connected ? "text-ok" : "text-crit"}`} title="Real-time connection to the monitoring backend">
            <span className={`h-2 w-2 rounded-full ${connected ? "bg-ok" : "bg-crit"}`} />{connected ? "Live" : "Disconnected — data may be stale"}
          </span>
          <div className="hidden text-right text-xs leading-tight sm:block"><div className="font-semibold text-slate-700">{user.name}</div><div className="text-slate-500">{user.role}</div></div>
          <button className="btn-ghost btn-xs" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); location.href = "/login"; }}>Sign out</button>
        </div>
      </div>
    </header>
  );
}

export function Shell({ user, mode, children }: { user: { name: string; role: Role }; mode: string; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <LiveProvider>
      <div className="flex min-h-screen">
        <aside className={`fixed inset-y-0 left-0 z-[1100] w-60 shrink-0 transform bg-navy-900 transition-transform lg:static lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex h-14 items-center px-4"><Logo dark /></div>
          <nav className="mt-2 space-y-0.5 px-2" aria-label="Main">
            {NAV.map((n) => {
              const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-brand-600 text-white" : "text-slate-300 hover:bg-navy-800 hover:text-white"}`}>
                  <Icon d={n.icon} />{n.label}
                </Link>
              );
            })}
          </nav>
          <div className="absolute bottom-0 w-full p-4 text-[11px] leading-snug text-slate-400">
            Prototype · Nairobi Metropolitan Area. Sensor locations are illustrative, not installed stations.
          </div>
        </aside>
        {open && <div className="fixed inset-0 z-[1050] bg-navy-950/40 lg:hidden" onClick={() => setOpen(false)} />}
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar user={user} mode={mode} onMenu={() => setOpen(true)} />
          <CriticalBanner />
          <main className="flex-1 p-4 lg:p-6">{children}</main>
        </div>
      </div>
    </LiveProvider>
  );
}
