"use client";
export function Legend() {
  const items: [string, string][] = [["#16a34a", "Normal"], ["#d97706", "Rising water warning"], ["#dc2626", "Critical flood"], ["#6b7280", "Offline / fault / no data"]];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pb-1 pt-2 text-xs text-slate-600">
      {items.map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>)}
      <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-dashed border-slate-500 bg-slate-200/60" />Estimated hazard zone (buffer, not mapped extent)</span>
    </div>
  );
}
