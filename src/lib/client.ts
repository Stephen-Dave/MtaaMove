"use client";
// Client-side helpers (fetching and formatting).
export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(url, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  if (r.status === 401 && typeof window !== "undefined") { window.location.href = `/login?next=${encodeURIComponent(location.pathname)}`; throw new Error("unauthenticated"); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: string; details?: string[] }).details?.join("; ") || (data as { error?: string }).error || `HTTP ${r.status}`);
  return data as T;
}

const TZ = "Africa/Nairobi";
export const fmtTime = (iso?: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso)) : "—");
export const fmtDateTime = (iso?: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso)) : "—");
export const fmtNum = (n?: number | null, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toFixed(d));
export function ago(iso?: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
