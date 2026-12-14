// MtaaMove conversational engine. Shared by the in-app WhatsApp simulator and the real
// WhatsApp Cloud API webhook. Dependencies are injected so the logic is unit-testable.
import { haversineM } from "@/lib/geo";
import type { AlertView, LatLng, RouteResult, SensorView, TravelMode } from "@/lib/types";

export interface Inbound { from: string; text?: string; location?: LatLng & { name?: string } }

export interface ChatDeps {
  listSensors(): SensorView[];
  listAreas(): { id: string; name: string }[];
  listActiveAlerts(): AlertView[];
  getSubscriber(phone: string): { status: string; areas: string[] } | null;
  subscribe(phone: string, areas: string[]): void;
  unsubscribe(phone: string): void;
  getSession(phone: string): { state: string; data: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  saveSession(phone: string, state: string, data: Record<string, any>): void; // eslint-disable-line @typescript-eslint/no-explicit-any
  geocode(q: string): Promise<{ place: { label: string; point: LatLng } | null; error?: string }>;
  planRoute(o: { label: string; point: LatLng }, d: { label: string; point: LatLng }, mode: TravelMode, phone: string): Promise<RouteResult>;
  providerLabel(): string;
  now(): number;
}

export const WELCOME =
  "Welcome to MtaaMove! 🌧️🚦\n\nYour urban flood monitoring and mobility assistant.\n\nHow can I help you today?\n\n" +
  "1. Check nearby flood alerts.\n2. Check a specific location.\n3. Find an alternative route.\n4. Subscribe to flood alerts.\n5. Get help.\n\n" +
  "Reply with a number, or type e.g. \"route from Westlands to CBD\". Reply MENU at any time.";

const HELP =
  "ℹ️ MtaaMove help\n\n" +
  "• 1 or NEARBY — flood alerts near you (share your location or type a place)\n" +
  "• 2 or CHECK <place> — latest sensor data for a place, e.g. CHECK Nyayo\n" +
  "• 3 or ROUTE — hazard-checked route, e.g. ROUTE FROM Kenyatta Avenue TO South C BY CAR\n" +
  "• 4 or SUBSCRIBE — receive flood alerts for chosen areas\n" +
  "• STOP — unsubscribe from alerts\n• MENU — main menu, CANCEL — stop the current step\n\n" +
  "Safety: never drive or walk through floodwater. MtaaMove uses a limited number of monitoring stations — " +
  "no alert does NOT mean a road is safe. In an emergency, contact local emergency services.";

const NO_GUARANTEE = "⚠️ Conditions can change quickly. No alert does not guarantee that a location is safe. Never drive or walk through floodwater.";

const fmtTime = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(iso)) : "never";

function ageText(iso: string | null, now: number): string {
  if (!iso) return "no data yet";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
}

const STATE_ICON: Record<string, string> = { NORMAL: "🟢", WARNING: "🟠", CRITICAL: "🔴", FAULT: "⚫", STALE: "⚫", UNKNOWN: "⚫" };
const STATE_WORD: Record<string, string> = {
  NORMAL: "Normal", WARNING: "RISING WATER WARNING", CRITICAL: "CRITICAL FLOODING", FAULT: "Sensor fault — conditions unknown",
  STALE: "No recent data — conditions unknown", UNKNOWN: "No data — conditions unknown",
};

function stationLine(s: SensorView, distM: number, now: number): string {
  const fresh = s.lastSeenAt && now - Date.parse(s.lastSeenAt) <= s.thresholds.staleTimeoutS * 1000;
  const level = s.lastAvgCm !== null && s.lastAvgCm !== undefined ? `${s.lastAvgCm.toFixed(0)} cm` : "n/a";
  return `${STATE_ICON[s.state]} ${s.name} (${s.roadName}) — ${(distM / 1000).toFixed(1)} km\n   ${STATE_WORD[s.state]} · level ${level} · updated ${ageText(s.lastSeenAt, now)}${fresh ? "" : " ⚠️ not current"}${s.isVirtual ? " · simulated" : ""}`;
}

function conditionsReport(deps: ChatDeps, point: LatLng, label: string, radiusM: number): string {
  const now = deps.now();
  const near = deps.listSensors().map((s) => ({ s, d: haversineM(point, { lat: s.lat, lng: s.lng }) })).filter((x) => x.d <= radiusM).sort((a, b) => a.d - b.d).slice(0, 5);
  if (!near.length)
    return `📍 ${label}\n\nThere are no MtaaMove monitoring stations within ${(radiusM / 1000).toFixed(0)} km, so we have NO data for this area.\n\n${NO_GUARANTEE}`;
  const crit = near.filter((x) => x.s.state === "CRITICAL");
  const warn = near.filter((x) => x.s.state === "WARNING");
  const unknown = near.filter((x) => ["FAULT", "STALE", "UNKNOWN"].includes(x.s.state));
  let advice: string;
  if (crit.length) advice = `🚨 CRITICAL flooding reported nearby at ${crit.map((x) => x.s.name).join(", ")}. Avoid these road sections. Do not attempt to drive or walk through floodwater; move to higher ground if water reaches you. Reply 3 for an alternative route.`;
  else if (warn.length) advice = `⚠️ Water is rising at ${warn.map((x) => x.s.name).join(", ")}. Flooding may develop. Pedestrians should move away towards higher ground; motorists should avoid the affected section.`;
  else if (unknown.length) advice = `Some nearby stations have no current data (${unknown.map((x) => x.s.name).join(", ")}). Conditions there are unknown — treat with caution.`;
  else advice = "No active MtaaMove alerts at the stations listed.";
  const sim = near.some((x) => x.s.isVirtual) ? "\n\n[SIMULATION — illustrative virtual sensors]" : "";
  return `📍 Flood conditions near ${label}\n(MtaaMove data as of ${fmtTime(new Date(now).toISOString())})\n\n${near.map((x) => stationLine(x.s, x.d, now)).join("\n")}\n\n${advice}\n\n${NO_GUARANTEE}${sim}`;
}

function routeReport(r: RouteResult, providerLabel: string): string {
  const head = `🧭 MtaaMove route check (${r.mode})\n${r.origin.label} → ${r.destination.label}\nRouting: ${providerLabel}. Hazard check: MtaaMove monitoring data at ${fmtTime(r.generatedAt)}.`;
  if (!r.ok) return `${head}\n\n❌ ${r.error ?? "Routing is unavailable."}\nNo route has been verified. If you must travel, avoid flooded sections and never cross floodwater.`;
  if (!r.assessed.length) return `${head}\n\n❌ The routing service returned no routes, so no verified alternative is available.`;
  const rejected = r.assessed.filter((a) => a.verdict === "REJECTED");
  let out = `${head}\n\nChecked ${r.assessed.length} candidate route(s).`;
  if (rejected.length) out += ` Rejected ${rejected.length}: ${[...new Set(rejected.flatMap((a) => a.intersections.filter((i) => i.state === "CRITICAL").map((i) => i.sensorName)))].join(", ")} (critical flood zone).`;
  if (!r.recommended.length)
    return `${out}\n\n❌ NO VERIFIED SAFE ROUTE is available right now — every route returned by the routing service passes through an active critical flood zone.\nPlease delay your journey if you can, stay away from floodwater and move to higher ground if needed. Reply 3 to try again later.`;
  r.recommended.slice(0, 3).forEach((a, i) => {
    out += `\n\n${i === 0 ? "✅ Option 1 (lowest flood risk)" : `Option ${i + 1}`}: ${a.summary}\n${(a.distanceM / 1000).toFixed(1)} km · about ${Math.max(1, Math.round(a.durationS / 60))} min`;
    if (a.verdict === "PASSED_WITH_CAUTION") out += `\n⚠️ Caution: ${a.reasons.join("; ")}`;
    if (a.navigationUrl) out += `\nOpen in Google Maps: ${a.navigationUrl}`;
  });
  out += `\n\nThis recommendation is based on available MtaaMove monitoring data and ${providerLabel.toLowerCase().startsWith("google") ? "Google" : "simulated"} routing information. It is NOT a guarantee of safety — conditions can change during travel. Never drive or walk through floodwater.`;
  if (r.provider === "simulated") out += "\n\n[SIMULATION — routes come from an illustrative offline road network, not Google Maps]";
  return out;
}

function parseMode(t: string): TravelMode | null {
  if (/\b(walk|walking|foot|pedestrian|tembea|2)\b/.test(t)) return "walking";
  if (/\b(drive|driving|car|motorist|vehicle|matatu|bus|boda|1)\b/.test(t)) return "driving";
  return null;
}

function areaMenu(deps: ChatDeps): string {
  return deps.listAreas().map((a, i) => `${i + 1}. ${a.name}`).join("\n");
}

export async function handleInbound(deps: ChatDeps, msg: Inbound): Promise<string[]> {
  const phone = msg.from;
  const sess = deps.getSession(phone);
  const text = (msg.text ?? "").trim();
  const t = text.toLowerCase();
  const set = (state: string, data: Record<string, unknown> = {}) => deps.saveSession(phone, state, data);

  // ---- Global commands ----
  if (/^(menu|hi|hello|hey|start|habari|jambo|sasa|mambo|niaje)\b/.test(t)) { set("IDLE"); return [WELCOME]; }
  if (/^(cancel|back|reset)$/.test(t)) { set("IDLE"); return ["Okay, cancelled. Reply MENU to see options."]; }
  if (/^(stop|unsubscribe|stop alerts|acha)$/.test(t)) {
    const sub = deps.getSubscriber(phone);
    set("IDLE");
    if (!sub || sub.status !== "ACTIVE") return ["You are not currently subscribed to MtaaMove alerts. Reply 4 to subscribe."];
    deps.unsubscribe(phone);
    return ["You have been unsubscribed and will no longer receive MtaaMove flood alerts. You can still ask for flood information or routes at any time. Reply 4 to subscribe again."];
  }
  if (/^(help|5|msaada)$/.test(t) && !["ROUTE_MODE", "SUB_AREAS"].includes(sess.state)) { set("IDLE"); return [HELP]; }

  // ---- Stateful flows ----
  switch (sess.state) {
    case "NEARBY_WAIT":
    case "CHECK_WAIT": {
      if (msg.location) { set("IDLE"); return [conditionsReport(deps, msg.location, msg.location.name ?? "your shared location", sess.state === "NEARBY_WAIT" ? 3000 : 2000)]; }
      if (!text) return ["Please share your location or type a place name."];
      const g = await deps.geocode(text);
      if (g.error) return [`⚠️ ${g.error}. Please share your location instead, or try again later.`];
      if (!g.place) return [`Sorry, I couldn't find "${text}". Try a well-known place (e.g. Westlands, Nyayo, South C), or share your location.`];
      set("IDLE");
      return [conditionsReport(deps, g.place.point, g.place.label, sess.state === "NEARBY_WAIT" ? 3000 : 2000)];
    }
    case "ROUTE_ORIGIN": {
      let origin: { label: string; point: LatLng } | null = null;
      if (msg.location) origin = { label: msg.location.name ?? "Your shared location", point: { lat: msg.location.lat, lng: msg.location.lng } };
      else if (text) {
        const g = await deps.geocode(text);
        if (g.error) return [`⚠️ ${g.error}. Please share your live location instead.`];
        if (!g.place) return [`Sorry, I couldn't find "${text}". Please type another starting point or share your location 📍.`];
        origin = g.place;
      } else return ["Please type your starting location or share your live location 📍."];
      set("ROUTE_DEST", { origin });
      return [`Starting point: ${origin.label}.\n\nWhere are you going? Type your destination.`];
    }
    case "ROUTE_DEST": {
      let dest: { label: string; point: LatLng } | null = null;
      if (msg.location) dest = { label: msg.location.name ?? "Shared location", point: { lat: msg.location.lat, lng: msg.location.lng } };
      else if (text) {
        const g = await deps.geocode(text);
        if (g.error) return [`⚠️ ${g.error}. Please try again shortly.`];
        if (!g.place) return [`Sorry, I couldn't find "${text}". Please type another destination.`];
        dest = g.place;
      } else return ["Please type your destination."];
      set("ROUTE_MODE", { ...sess.data, dest });
      return [`Destination: ${dest.label}.\n\nHow are you travelling?\n1. Driving 🚗\n2. Walking 🚶`];
    }
    case "ROUTE_MODE": {
      const mode = parseMode(t);
      if (!mode) return ["Please reply 1 for Driving or 2 for Walking."];
      set("IDLE");
      const r = await deps.planRoute(sess.data.origin, sess.data.dest, mode, phone);
      return [routeReport(r, deps.providerLabel())];
    }
    case "SUB_AREAS": {
      const areas = deps.listAreas();
      let chosen: string[] = [];
      if (/\ball\b|zote/.test(t)) chosen = ["ALL"];
      else {
        const nums = (t.match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= areas.length);
        chosen = [...new Set(nums.map((n) => areas[n - 1].id))];
        if (!chosen.length) chosen = areas.filter((a) => t.includes(a.name.toLowerCase().split(" ")[0])).map((a) => a.id);
      }
      if (!chosen.length) return [`Please reply with area numbers separated by commas (e.g. 1,3) or ALL.\n\n${areaMenu(deps)}`];
      set("SUB_CONFIRM", { areas: chosen });
      const names = chosen[0] === "ALL" ? "all monitored areas" : chosen.map((id) => areas.find((a) => a.id === id)?.name).join(", ");
      return [`You selected: ${names}.\n\nDo you consent to receive MtaaMove flood alerts for these areas on WhatsApp? You can reply STOP at any time to unsubscribe.\n\nReply YES to confirm or NO to cancel.`];
    }
    case "SUB_CONFIRM": {
      if (/^(yes|y|ndio|ndiyo|confirm|ok)$/.test(t)) {
        deps.subscribe(phone, sess.data.areas);
        set("IDLE");
        return ["✅ Subscribed. You will receive MtaaMove Level 1 (rising water) and Level 2 (critical flood) alerts for your selected areas, and an update when conditions return to normal.\n\nReply STOP to unsubscribe at any time."];
      }
      if (/^(no|n|hapana)$/.test(t)) { set("IDLE"); return ["Okay — you have NOT been subscribed. Reply MENU for options."]; }
      return ["Please reply YES to confirm your subscription, or NO to cancel."];
    }
  }

  // ---- Idle: intent detection ----
  if (msg.location) return [conditionsReport(deps, msg.location, msg.location.name ?? "your shared location", 3000)];

  const routeMatch = text.match(/(?:route|directions?|way|go|get)?\s*from\s+(.+?)\s+to\s+(.+?)(?:\s+(?:by|on|via)\s+(\w+))?$/i);
  if (routeMatch) {
    const [, o, d, m] = routeMatch;
    const [go, gd] = await Promise.all([deps.geocode(o), deps.geocode(d)]);
    if (go.error || gd.error) return [`⚠️ ${go.error ?? gd.error}. Please try again shortly.`];
    if (!go.place) { set("ROUTE_ORIGIN"); return [`I couldn't find the starting point "${o}". Please type it again or share your location 📍.`]; }
    if (!gd.place) { set("ROUTE_DEST", { origin: go.place }); return [`I couldn't find the destination "${d}". Please type it again.`]; }
    const mode = m ? parseMode(m.toLowerCase()) : null;
    if (!mode) { set("ROUTE_MODE", { origin: go.place, dest: gd.place }); return [`${go.place.label} → ${gd.place.label}.\n\nHow are you travelling?\n1. Driving 🚗\n2. Walking 🚶`]; }
    set("IDLE");
    return [routeReport(await deps.planRoute(go.place, gd.place, mode, phone), deps.providerLabel())];
  }
  if (/^(1|nearby|near me|alerts near me|nearby alerts)\b/.test(t)) {
    set("NEARBY_WAIT");
    return ["📍 Please share your location (WhatsApp ➜ 📎 ➜ Location), or type the name of the place you are in."];
  }
  if (/^(3|route|alternative|alternative route|directions|safe route|njia)\b/.test(t)) {
    set("ROUTE_ORIGIN");
    return ["🧭 Let's find a hazard-checked route.\n\nWhere are you starting from? Type a place or share your live location 📍."];
  }
  if (/^(4|subscribe|alerts|sign up|jiunge)\b/.test(t)) {
    set("SUB_AREAS");
    return [`Which areas would you like flood alerts for? Reply with numbers separated by commas (e.g. 1,3) or ALL.\n\n${areaMenu(deps)}`];
  }
  const check = t.match(/^(?:2|check|status|flood(?:ing)? (?:at|in|near)|is there flooding (?:at|in|near))\s*(.*)$/);
  if (check) {
    const q = text.slice(text.length - check[1].length).trim();
    if (!q) { set("CHECK_WAIT"); return ["Which location would you like to check? Type a place name or share a location 📍."]; }
    const g = await deps.geocode(q);
    if (g.error) return [`⚠️ ${g.error}.`];
    if (!g.place) { set("CHECK_WAIT"); return [`Sorry, I couldn't find "${q}". Please type another place name.`]; }
    return [conditionsReport(deps, g.place.point, g.place.label, 2000)];
  }
  // A bare place name is treated as a location check.
  if (text.length >= 3) {
    const g = await deps.geocode(text);
    if (g.place) return [conditionsReport(deps, g.place.point, g.place.label, 2000)];
  }
  return [`Sorry, I didn't understand that.\n\n${WELCOME}`];
}

/** Ready-made dependencies backed by the application database and routing service. */
export async function liveDeps(): Promise<ChatDeps> {
  const repo = await import("../repo");
  const routing = await import("../routing/service");
  return {
    listSensors: repo.listSensors,
    listAreas: () => repo.listAreas().map((a) => ({ id: a.id, name: a.name })),
    listActiveAlerts: () => repo.listAlerts({ status: "ACTIVE" }),
    getSubscriber: (p) => repo.getSubscriberByPhone(p),
    subscribe: (p, areas) => { repo.upsertSubscriber({ phone: p, status: "ACTIVE", areas, consentMethod: "whatsapp-chat explicit YES" }); repo.logEvent("subscribed", "info", "chatbot", `${p.slice(0, 7)}… subscribed to ${areas.join(",")}`); },
    unsubscribe: (p) => { const s = repo.getSubscriberByPhone(p); if (s) repo.upsertSubscriber({ phone: p, status: "UNSUBSCRIBED", areas: s.areas }); repo.logEvent("unsubscribed", "info", "chatbot", `${p.slice(0, 7)}… unsubscribed`); },
    getSession: repo.getChatSession,
    saveSession: repo.saveChatSession,
    geocode: async (q) => { const r = await routing.geocode(q); return { place: r.place, error: r.error }; },
    planRoute: (o, d, mode, phone) => routing.planRoute({ ...o, source: "gazetteer" }, { ...d, source: "gazetteer" }, mode, phone),
    providerLabel: () => (routing.routingProviderName() === "google" ? "Google Maps Routes API" : "Simulated routing (offline illustrative road network)"),
    now: () => Date.now(),
  };
}
