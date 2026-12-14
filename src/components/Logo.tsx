export function Logo({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#0e8fb5" />
        <path d="M6 20c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M6 25c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" stroke="#7fe0d8" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M16 6v8M12.5 10.5 16 14l3.5-3.5" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-[17px] font-bold tracking-tight ${dark ? "text-white" : "text-navy-900"}`}>Mtaa<span className="text-teal-500">Move</span></div>
          <div className={`text-[10.5px] font-medium uppercase tracking-[0.12em] ${dark ? "text-slate-400" : "text-slate-500"}`}>Flood early warning</div>
        </div>
      )}
    </div>
  );
}
