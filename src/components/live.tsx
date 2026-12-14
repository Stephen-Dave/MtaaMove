"use client";
// Real-time connection to /api/stream (Server-Sent Events) shared by all dashboard pages.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { NetworkStatus } from "@/simulator/virtual-network.mjs";

type Listener = (type: string, data: unknown) => void;
interface LiveCtx { connected: boolean; lastEventAt: number | null; sim: NetworkStatus | null; subscribe: (fn: Listener) => () => void }
const Ctx = createContext<LiveCtx>({ connected: false, lastEventAt: null, sim: null, subscribe: () => () => {} });

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLast] = useState<number | null>(null);
  const [sim, setSim] = useState<NetworkStatus | null>(null);
  const listeners = useRef(new Set<Listener>());
  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const types = ["reading", "state", "alert", "delivery", "chat", "sim", "demo", "sensor", "event"];
    const open = () => {
      es = new EventSource("/api/stream");
      es.addEventListener("hello", () => setConnected(true));
      es.onerror = () => { setConnected(false); es?.close(); retry = setTimeout(open, 3000); };
      for (const t of types) es.addEventListener(t, (ev) => {
        const data = JSON.parse((ev as MessageEvent).data);
        setLast(Date.now());
        if (t === "sim") setSim(data);
        listeners.current.forEach((fn) => fn(t, data));
      });
    };
    open();
    return () => { es?.close(); if (retry) clearTimeout(retry); };
  }, []);
  const subscribe = useCallback((fn: Listener) => { listeners.current.add(fn); return () => { listeners.current.delete(fn); }; }, []);
  return <Ctx.Provider value={{ connected, lastEventAt, sim, subscribe }}>{children}</Ctx.Provider>;
}

export const useLive = () => useContext(Ctx);

/** Returns a counter that increments (throttled) when any of the given event types arrive. */
export function useLiveTick(types: string[], throttleMs = 1000, filter?: (type: string, data: any) => boolean): number { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { subscribe } = useLive();
  const [tick, setTick] = useState(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = types.join(",");
  const filterRef = useRef(filter);
  filterRef.current = filter;
  useEffect(() => {
    const unsub = subscribe((t, d) => {
      if (!key.split(",").includes(t)) return;
      if (filterRef.current && !filterRef.current(t, d)) return;
      if (pending.current) return;
      pending.current = setTimeout(() => { pending.current = null; setTick((x) => x + 1); }, throttleMs);
    });
    return () => { unsub(); if (pending.current) clearTimeout(pending.current); pending.current = null; };
  }, [subscribe, key, throttleMs]);
  return tick;
}

/** Fetch JSON and re-fetch on live events. */
export function useLiveData<T>(url: string | null, types: string[], throttleMs = 1000): { data: T | null; error: string | null; reload: () => void } {
  const tick = useLiveTick(types, throttleMs);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(0);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) { location.href = `/login?next=${encodeURIComponent(location.pathname)}`; return; }
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        if (!cancelled) { setData(j); setError(null); }
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [url, tick, manual]);
  return { data, error, reload: () => setManual((x) => x + 1) };
}
