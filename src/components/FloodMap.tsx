"use client";
// Monitoring map. Uses Google Maps JavaScript API when NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is set,
// otherwise OpenStreetMap tiles via Leaflet. Both renderers draw the same layers.
import { useEffect, useRef } from "react";
import { EDGES, SENSOR_SEEDS, edgePolyline } from "@/lib/nairobi-data";
import { STATE_COLORS, type HazardZone, type LatLng, type RiskState, type RouteAssessment, type SensorView } from "@/lib/types";

export interface FloodMapProps {
  sensors: SensorView[];
  zones?: HazardZone[];
  showRoads?: boolean;
  routes?: RouteAssessment[];
  routeEnds?: { origin: LatLng; destination: LatLng } | null;
  highlightRouteId?: string | null;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
}

const NAIROBI_CENTER: LatLng = { lat: -1.2900, lng: 36.8250 };
const GOOGLE_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;

export function affectedRoad(sensorId: string): LatLng[] | null {
  const seed = SENSOR_SEEDS.find((s) => s.id === sensorId);
  const edge = seed && EDGES.find((e) => e.id === seed.edgeId);
  return edge ? edgePolyline(edge) : null;
}

const routeColor = (r: RouteAssessment) => (r.verdict === "REJECTED" ? "#dc2626" : r.verdict === "PASSED_WITH_CAUTION" ? "#d97706" : "#0f8780");

export function FloodMap(props: FloodMapProps) {
  return GOOGLE_KEY ? <GoogleFloodMap {...props} /> : <LeafletFloodMap {...props} />;
}

function pinHtml(state: RiskState, selected: boolean) {
  const size = state === "CRITICAL" ? 20 : state === "WARNING" ? 17 : 14;
  return `<div class="mm-pin ${state === "CRITICAL" ? "crit" : ""}" style="width:${size}px;height:${size}px;background:${STATE_COLORS[state]};${selected ? "outline:3px solid #0e8fb5;outline-offset:2px;" : ""}"></div>`;
}

/* ------------------------------- Leaflet ------------------------------- */
function LeafletFloodMap({ sensors, zones = [], showRoads = true, routes = [], routeEnds, highlightRouteId, selectedId, onSelect, className = "h-[480px]" }: FloodMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ L?: typeof import("leaflet"); map?: import("leaflet").Map; layer?: import("leaflet").LayerGroup; fitted?: boolean }>({});
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !el.current || st.current.map) return;
      const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([NAIROBI_CENTER.lat, NAIROBI_CENTER.lng], 12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      st.current = { L, map, layer: L.layerGroup().addTo(map) };
      draw();
    })();
    return () => { disposed = true; st.current.map?.remove(); st.current = {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const { L, map, layer } = st.current;
    if (!L || !map || !layer) return;
    layer.clearLayers();
    // Hazard zones (estimated buffers — not measured flood extents)
    for (const z of zones) {
      const c = STATE_COLORS[z.state];
      L.circle([z.center.lat, z.center.lng], { radius: z.radiusM, color: c, weight: 1.5, dashArray: "5 4", fillColor: c, fillOpacity: z.state === "CRITICAL" ? 0.22 : 0.14 })
        .bindTooltip(`Estimated hazard zone · ${z.sensorName} · ${Math.round(z.radiusM)} m`, { sticky: true }).addTo(layer);
    }
    // Affected road sections
    if (showRoads) for (const s of sensors) {
      if (s.state !== "WARNING" && s.state !== "CRITICAL") continue;
      const line = affectedRoad(s.id);
      if (line) L.polyline(line.map((p) => [p.lat, p.lng] as [number, number]), { color: STATE_COLORS[s.state], weight: 7, opacity: 0.55, lineCap: "round" })
        .bindTooltip(`${s.state === "CRITICAL" ? "Critically hazardous" : "Caution"}: ${s.roadName} (approximate section)`, { sticky: true }).addTo(layer);
    }
    // Routes (rejected drawn dashed and underneath)
    const ordered = [...routes].sort((a, b) => (a.verdict === "REJECTED" ? -1 : 0) - (b.verdict === "REJECTED" ? -1 : 0));
    for (const r of ordered) {
      const hl = highlightRouteId ? r.id === highlightRouteId : true;
      L.polyline(r.polyline.map((p) => [p.lat, p.lng] as [number, number]), { color: routeColor(r), weight: hl ? 6 : 4, opacity: hl ? 0.95 : 0.35, dashArray: r.verdict === "REJECTED" ? "8 8" : undefined })
        .bindTooltip(`${r.verdict === "REJECTED" ? "Rejected" : "Candidate"}: ${r.summary}`, { sticky: true }).addTo(layer);
    }
    if (routeEnds) {
      L.circleMarker([routeEnds.origin.lat, routeEnds.origin.lng], { radius: 7, color: "#0f1d38", weight: 2, fillColor: "#fff", fillOpacity: 1 }).bindTooltip("Origin").addTo(layer);
      L.circleMarker([routeEnds.destination.lat, routeEnds.destination.lng], { radius: 7, color: "#fff", weight: 2, fillColor: "#0f1d38", fillOpacity: 1 }).bindTooltip("Destination").addTo(layer);
    }
    // Sensors
    for (const s of sensors) {
      const m = L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: pinHtml(s.state, s.id === selectedId), iconSize: [20, 20], iconAnchor: [10, 10] }), zIndexOffset: s.state === "CRITICAL" ? 1000 : s.state === "WARNING" ? 500 : 0, keyboard: true, title: `${s.id} ${s.name}` });
      const lvl = s.lastAvgCm !== null ? `${s.lastAvgCm.toFixed(1)} cm` : "no data";
      m.bindTooltip(`<b>${s.id}</b> ${s.name}<br/>${lvl}${s.isVirtual ? " · simulated" : ""}`, { direction: "top", offset: [0, -8], className: "mm-label", permanent: s.state === "CRITICAL" || s.state === "WARNING" });
      m.on("click", () => onSelectRef.current?.(s.id));
      m.addTo(layer);
    }
    if (!st.current.fitted) {
      const pts: [number, number][] = [...sensors.map((s) => [s.lat, s.lng] as [number, number]), ...routes.flatMap((r) => r.polyline.map((p) => [p.lat, p.lng] as [number, number]))];
      if (pts.length > 1) { map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14 }); st.current.fitted = true; }
    }
  }

  useEffect(() => { draw(); }); // redraw on every render (cheap: ~10 sensors)
  useEffect(() => { if (st.current) st.current.fitted = false; }, [routes.map((r) => r.id).join(","), routeEnds?.origin.lat, routeEnds?.destination.lat]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={`w-full overflow-hidden rounded-lg ${className}`} role="region" aria-label="Flood monitoring map" />;
}

/* ----------------------------- Google Maps ----------------------------- */
// Enabled only when a browser key is configured. Not exercised in this build (no key available).
/* eslint-disable @typescript-eslint/no-explicit-any */
let gLoader: Promise<any> | null = null;
function loadGoogle(): Promise<any> {
  if ((window as any).google?.maps) return Promise.resolve((window as any).google);
  gLoader ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_KEY!)}&v=weekly`;
    s.async = true;
    s.onload = () => resolve((window as any).google);
    s.onerror = () => reject(new Error("Google Maps failed to load"));
    document.head.appendChild(s);
  });
  return gLoader;
}

function GoogleFloodMap({ sensors, zones = [], showRoads = true, routes = [], routeEnds, highlightRouteId, selectedId, onSelect, className = "h-[480px]" }: FloodMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ g?: any; map?: any; objs: any[]; fitted?: boolean; failed?: boolean }>({ objs: [] });
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    loadGoogle().then((g) => {
      if (!el.current) return;
      st.current.g = g;
      st.current.map = new g.maps.Map(el.current, { center: NAIROBI_CENTER, zoom: 12, mapTypeControl: false, streetViewControl: false });
      draw();
    }).catch(() => { st.current.failed = true; if (el.current) el.current.innerHTML = `<div style="padding:16px;color:#b91c1c;font-size:14px">Google Maps could not be loaded. Map data is unavailable — check NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY or remove it to use OpenStreetMap.</div>`; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function draw() {
    const { g, map } = st.current;
    if (!g || !map) return;
    st.current.objs.forEach((o) => o.setMap(null));
    st.current.objs = [];
    const add = (o: any) => st.current.objs.push(o);
    for (const z of zones) add(new g.maps.Circle({ map, center: z.center, radius: z.radiusM, strokeColor: STATE_COLORS[z.state], strokeWeight: 1.5, fillColor: STATE_COLORS[z.state], fillOpacity: 0.18 }));
    if (showRoads) for (const s of sensors) if (s.state === "WARNING" || s.state === "CRITICAL") { const line = affectedRoad(s.id); if (line) add(new g.maps.Polyline({ map, path: line, strokeColor: STATE_COLORS[s.state], strokeWeight: 7, strokeOpacity: 0.55 })); }
    for (const r of routes) { const hl = highlightRouteId ? r.id === highlightRouteId : true; add(new g.maps.Polyline({ map, path: r.polyline, strokeColor: routeColor(r), strokeWeight: hl ? 6 : 4, strokeOpacity: r.verdict === "REJECTED" ? 0.4 : hl ? 0.95 : 0.4 })); }
    if (routeEnds) { add(new g.maps.Marker({ map, position: routeEnds.origin, label: "A" })); add(new g.maps.Marker({ map, position: routeEnds.destination, label: "B" })); }
    for (const s of sensors) {
      const m = new g.maps.Marker({ map, position: { lat: s.lat, lng: s.lng }, title: `${s.id} ${s.name}`,
        icon: { path: g.maps.SymbolPath.CIRCLE, scale: s.state === "CRITICAL" ? 10 : 8, fillColor: STATE_COLORS[s.state], fillOpacity: 1, strokeColor: s.id === selectedId ? "#0e8fb5" : "#fff", strokeWeight: s.id === selectedId ? 4 : 2 } });
      m.addListener("click", () => onSelectRef.current?.(s.id));
      add(m);
    }
    if (!st.current.fitted && sensors.length) {
      const b = new g.maps.LatLngBounds();
      sensors.forEach((s) => b.extend({ lat: s.lat, lng: s.lng }));
      routes.forEach((r) => r.polyline.forEach((p) => b.extend(p)));
      map.fitBounds(b, 30);
      st.current.fitted = true;
    }
  }
  useEffect(() => { draw(); });
  return <div ref={el} className={`w-full overflow-hidden rounded-lg ${className}`} role="region" aria-label="Flood monitoring map (Google Maps)" />;
}
