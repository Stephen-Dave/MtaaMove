// ILLUSTRATIVE geography for the MtaaMove demonstration.
//
// - Node coordinates are approximate positions of well-known Nairobi places.
// - Road edges are simplified straight-line approximations of the named roads. They are NOT
//   survey-accurate road geometry and are only used by the offline (simulated) routing provider.
// - Sensor locations are illustrative simulated stations. They are NOT installed sensors and are
//   NOT verified flood hotspots.

import type { LatLng, SensorThresholds } from "./types";

export interface AreaDef { id: string; name: string; county: string; center: LatLng; radiusM: number }

export const AREAS: AreaDef[] = [
  { id: "CBD", name: "Nairobi CBD", county: "Nairobi", center: { lat: -1.2850, lng: 36.8220 }, radiusM: 1500 },
  { id: "WESTLANDS", name: "Westlands / Parklands", county: "Nairobi", center: { lat: -1.2660, lng: 36.8120 }, radiusM: 2200 },
  { id: "UPPERHILL", name: "Upper Hill / Nyayo", county: "Nairobi", center: { lat: -1.3000, lng: 36.8190 }, radiusM: 2000 },
  { id: "SOUTHC", name: "South C / Mombasa Road", county: "Nairobi", center: { lat: -1.3180, lng: 36.8350 }, radiusM: 2500 },
  { id: "INDUSTRIAL", name: "Industrial Area", county: "Nairobi", center: { lat: -1.3030, lng: 36.8480 }, radiusM: 2000 },
  { id: "KILIMANI", name: "Kilimani / Ngong Road", county: "Nairobi", center: { lat: -1.2970, lng: 36.7880 }, radiusM: 2500 },
  { id: "LANGATA", name: "Lang'ata / Karen", county: "Nairobi", center: { lat: -1.3250, lng: 36.7550 }, radiusM: 4500 },
  { id: "THIKARD", name: "Thika Road / Pangani", county: "Nairobi", center: { lat: -1.2550, lng: 36.8500 }, radiusM: 3500 },
  { id: "EASTLANDS", name: "Eastlands / Embakasi", county: "Nairobi", center: { lat: -1.2950, lng: 36.8800 }, radiusM: 4500 },
  { id: "GIGIRI", name: "Gigiri / Ruaka", county: "Nairobi / Kiambu", center: { lat: -1.2250, lng: 36.8000 }, radiusM: 3500 },
];

export interface NodeDef { id: string; name: string; point: LatLng; aliases?: string[] }

export const NODES: NodeDef[] = [
  { id: "WESTLANDS", name: "Westlands", point: { lat: -1.2676, lng: 36.8108 }, aliases: ["sarit", "westlands roundabout"] },
  { id: "PARKLANDS", name: "Parklands", point: { lat: -1.2610, lng: 36.8185 }, aliases: ["aga khan", "parklands road"] },
  { id: "MUSEUM", name: "Museum Hill", point: { lat: -1.2745, lng: 36.8155 }, aliases: ["museum hill interchange", "national museum"] },
  { id: "GLOBE", name: "Globe Roundabout", point: { lat: -1.2790, lng: 36.8235 }, aliases: ["globe", "ngara"] },
  { id: "CBD", name: "Kenyatta Avenue (CBD)", point: { lat: -1.2864, lng: 36.8232 }, aliases: ["cbd", "town", "city centre", "city center", "kenyatta avenue", "kenyatta ave", "moi avenue", "hilton", "archives"] },
  { id: "UHURU_KEN", name: "Uhuru Hwy / Kenyatta Ave Roundabout", point: { lat: -1.2895, lng: 36.8168 }, aliases: ["uhuru park", "serena", "kenyatta roundabout"] },
  { id: "UPPERHILL", name: "Upper Hill", point: { lat: -1.2990, lng: 36.8130 }, aliases: ["upperhill", "kenyatta hospital", "knh"] },
  { id: "NYAYO", name: "Nyayo Stadium Roundabout", point: { lat: -1.3055, lng: 36.8255 }, aliases: ["nyayo", "nyayo stadium"] },
  { id: "SOUTHC", name: "South C", point: { lat: -1.3195, lng: 36.8275 }, aliases: ["south c", "southc", "bellevue"] },
  { id: "CAPITALCENTRE", name: "Capital Centre (Mombasa Rd)", point: { lat: -1.3175, lng: 36.8440 }, aliases: ["capital centre", "mombasa road", "south b"] },
  { id: "INDUSTRIAL", name: "Industrial Area", point: { lat: -1.3035, lng: 36.8480 }, aliases: ["industrial area", "enterprise road", "lusaka road"] },
  { id: "JKIA", name: "JKIA", point: { lat: -1.3230, lng: 36.9180 }, aliases: ["airport", "jkia", "jomo kenyatta airport"] },
  { id: "EMBAKASI", name: "Embakasi (Pipeline)", point: { lat: -1.3150, lng: 36.8900 }, aliases: ["pipeline", "embakasi"] },
  { id: "DONHOLM", name: "Donholm", point: { lat: -1.2960, lng: 36.8880 }, aliases: ["donholm", "savannah"] },
  { id: "EASTLEIGH", name: "Eastleigh", point: { lat: -1.2740, lng: 36.8505 }, aliases: ["eastleigh", "first avenue"] },
  { id: "PANGANI", name: "Pangani", point: { lat: -1.2690, lng: 36.8360 }, aliases: ["pangani", "muthaiga roundabout"] },
  { id: "ALLSOPS", name: "Allsops (Thika Rd)", point: { lat: -1.2500, lng: 36.8520 }, aliases: ["allsops", "thika road", "survey"] },
  { id: "ROYSAMBU", name: "Roysambu / TRM", point: { lat: -1.2185, lng: 36.8880 }, aliases: ["roysambu", "trm", "kasarani"] },
  { id: "MUTHAIGA", name: "Muthaiga", point: { lat: -1.2520, lng: 36.8320 }, aliases: ["muthaiga"] },
  { id: "GIGIRI", name: "Gigiri", point: { lat: -1.2330, lng: 36.8100 }, aliases: ["gigiri", "un", "village market"] },
  { id: "RUAKA", name: "Ruaka", point: { lat: -1.2060, lng: 36.7820 }, aliases: ["ruaka"] },
  { id: "KILIMANI", name: "Kilimani (Yaya Centre)", point: { lat: -1.2925, lng: 36.7880 }, aliases: ["kilimani", "yaya", "yaya centre", "kileleshwa"] },
  { id: "HURLINGHAM", name: "Hurlingham", point: { lat: -1.2965, lng: 36.7985 }, aliases: ["hurlingham", "argwings kodhek"] },
  { id: "ADAMS", name: "Adams Arcade", point: { lat: -1.3005, lng: 36.7780 }, aliases: ["adams", "adams arcade", "ngong road"] },
  { id: "KIBERA", name: "Kibera", point: { lat: -1.3125, lng: 36.7870 }, aliases: ["kibera"] },
  { id: "LANGATA", name: "Lang'ata", point: { lat: -1.3330, lng: 36.7800 }, aliases: ["langata", "lang'ata", "carnivore", "t-mall", "tmall"] },
  { id: "KAREN", name: "Karen", point: { lat: -1.3190, lng: 36.7080 }, aliases: ["karen", "the hub"] },
];

export type RoadClass = "highway" | "arterial" | "local";
export interface EdgeDef { id: string; a: string; b: string; road: string; cls: RoadClass; via?: LatLng[] }

export const EDGES: EdgeDef[] = [
  { id: "E1", a: "WESTLANDS", b: "MUSEUM", road: "Waiyaki Way", cls: "highway" },
  { id: "E2", a: "MUSEUM", b: "UHURU_KEN", road: "Uhuru Highway (north)", cls: "highway" },
  { id: "E3", a: "MUSEUM", b: "GLOBE", road: "Museum Hill Road / Kipande Rd", cls: "arterial" },
  { id: "E4", a: "GLOBE", b: "CBD", road: "Moi Avenue", cls: "arterial" },
  { id: "E5", a: "UHURU_KEN", b: "CBD", road: "Kenyatta Avenue", cls: "arterial" },
  { id: "E6", a: "UHURU_KEN", b: "NYAYO", road: "Uhuru Highway (south)", cls: "highway" },
  { id: "E7", a: "UHURU_KEN", b: "UPPERHILL", road: "Valley Road / Hospital Road", cls: "arterial" },
  { id: "E8", a: "UPPERHILL", b: "NYAYO", road: "Bunyala / Lang'ata link", cls: "arterial", via: [{ lat: -1.3040, lng: 36.8180 }] },
  { id: "E9", a: "NYAYO", b: "SOUTHC", road: "Lang'ata Road / Mai Mahiu Rd", cls: "arterial" },
  { id: "E10", a: "NYAYO", b: "CAPITALCENTRE", road: "Mombasa Road", cls: "highway" },
  { id: "E11", a: "SOUTHC", b: "CAPITALCENTRE", road: "South C link road", cls: "local" },
  { id: "E12", a: "CBD", b: "INDUSTRIAL", road: "Haile Selassie Ave / Lusaka Rd", cls: "arterial", via: [{ lat: -1.2930, lng: 36.8340 }] },
  { id: "E13", a: "INDUSTRIAL", b: "NYAYO", road: "Enterprise Road / Lusaka Rd", cls: "arterial" },
  { id: "E14", a: "INDUSTRIAL", b: "CAPITALCENTRE", road: "Enterprise Road (south)", cls: "arterial" },
  { id: "E15", a: "CAPITALCENTRE", b: "JKIA", road: "Mombasa Road (Expressway corridor)", cls: "highway", via: [{ lat: -1.3220, lng: 36.8800 }] },
  { id: "E16", a: "INDUSTRIAL", b: "EMBAKASI", road: "Likoni Road / Outer Ring", cls: "arterial" },
  { id: "E17", a: "EMBAKASI", b: "JKIA", road: "Airport North Road", cls: "arterial" },
  { id: "E18", a: "DONHOLM", b: "EMBAKASI", road: "Outer Ring Road (south)", cls: "arterial" },
  { id: "E19", a: "EASTLEIGH", b: "DONHOLM", road: "Outer Ring Road / Jogoo Rd", cls: "arterial", via: [{ lat: -1.2860, lng: 36.8720 }] },
  { id: "E20", a: "CBD", b: "PANGANI", road: "Murang'a Road", cls: "arterial", via: [{ lat: -1.2790, lng: 36.8300 }] },
  { id: "E21", a: "GLOBE", b: "PANGANI", road: "Murang'a Road (north)", cls: "arterial" },
  { id: "E22", a: "PANGANI", b: "EASTLEIGH", road: "Juja Road", cls: "arterial" },
  { id: "E23", a: "PANGANI", b: "ALLSOPS", road: "Thika Road", cls: "highway" },
  { id: "E24", a: "ALLSOPS", b: "ROYSAMBU", road: "Thika Road (Superhighway)", cls: "highway" },
  { id: "E25", a: "EASTLEIGH", b: "ROYSAMBU", road: "Outer Ring Road (north)", cls: "arterial", via: [{ lat: -1.2450, lng: 36.8800 }] },
  { id: "E26", a: "WESTLANDS", b: "PARKLANDS", road: "Ring Road Westlands", cls: "local" },
  { id: "E27", a: "PARKLANDS", b: "GLOBE", road: "Limuru Road / Forest Rd", cls: "arterial" },
  { id: "E28", a: "PARKLANDS", b: "MUTHAIGA", road: "Limuru Road (north)", cls: "arterial" },
  { id: "E29", a: "MUTHAIGA", b: "PANGANI", road: "Muthaiga Road", cls: "local" },
  { id: "E30", a: "MUTHAIGA", b: "ALLSOPS", road: "Kiambu Road link", cls: "local" },
  { id: "E31", a: "WESTLANDS", b: "GIGIRI", road: "Limuru Road / UN Avenue", cls: "arterial" },
  { id: "E32", a: "GIGIRI", b: "RUAKA", road: "Limuru Road (Ruaka)", cls: "arterial" },
  { id: "E33", a: "GIGIRI", b: "MUTHAIGA", road: "Kiambu Road", cls: "arterial" },
  { id: "E34", a: "WESTLANDS", b: "KILIMANI", road: "Riverside Drive / Lenana Rd", cls: "local", via: [{ lat: -1.2800, lng: 36.7950 }] },
  { id: "E35", a: "KILIMANI", b: "HURLINGHAM", road: "Argwings Kodhek Road", cls: "local" },
  { id: "E36", a: "HURLINGHAM", b: "UPPERHILL", road: "Ngong Road", cls: "arterial" },
  { id: "E38", a: "KILIMANI", b: "ADAMS", road: "Ngong Road (west)", cls: "arterial" },
  { id: "E39", a: "ADAMS", b: "KAREN", road: "Ngong Road (Karen)", cls: "arterial", via: [{ lat: -1.3040, lng: 36.7400 }] },
  { id: "E40", a: "ADAMS", b: "KIBERA", road: "Kibera Drive", cls: "local" },
  { id: "E41", a: "KIBERA", b: "LANGATA", road: "Lang'ata link", cls: "local" },
  { id: "E42", a: "LANGATA", b: "NYAYO", road: "Lang'ata Road", cls: "arterial", via: [{ lat: -1.3200, lng: 36.8050 }] },
  { id: "E43", a: "LANGATA", b: "KAREN", road: "Lang'ata Road (Karen)", cls: "arterial", via: [{ lat: -1.3330, lng: 36.7400 }] },
  { id: "E44", a: "KIBERA", b: "UPPERHILL", road: "Mbagathi Way", cls: "arterial" },
  { id: "E45", a: "MUSEUM", b: "PARKLANDS", road: "Museum Hill link", cls: "local" },
];

export interface SimProfile {
  baseLevelCm: number; // dry-weather water level in the channel / at the road edge
  susceptibility: number; // how strongly rainfall raises the level (catchment & drainage geometry)
  drainK: number; // fraction of excess water drained per minute
  noiseCm: number; // measurement noise (1 sd)
  errorProb: number; // probability of an invalid echo reading per sample
}

export interface SensorSeed {
  id: string;
  name: string;
  edgeId: string;
  t: number; // position along the edge (0..1)
  areaId: string;
  locationDescription: string;
  referenceHeightCm: number;
  intervalS: number;
  thresholds: SensorThresholds;
  sim: SimProfile;
}

const T = (w: number, c: number, extra: Partial<SensorThresholds> = {}): SensorThresholds => ({
  warningCm: w, criticalCm: c, rateThresholdCmMin: 6, avgWindow: 4, hysteresisCm: 3,
  cooldownS: 600, staleTimeoutS: 30, hazardRadiusM: 250, pedestrianBufferM: 400, ...extra,
});

// All thresholds below are ILLUSTRATIVE demo values, editable in the dashboard. Real thresholds
// must come from a site engineering assessment (road camber, kerb height, culvert capacity, etc.).
export const SENSOR_SEEDS: SensorSeed[] = [
  { id: "NBI-001", name: "Uhuru Hwy South Culvert", edgeId: "E6", t: 0.5, areaId: "UPPERHILL",
    locationDescription: "Simulated station at a drainage culvert beside Uhuru Highway between Kenyatta Ave roundabout and Nyayo (illustrative)",
    referenceHeightCm: 150, intervalS: 3, thresholds: T(30, 50), sim: { baseLevelCm: 8, susceptibility: 2.5, drainK: 0.15, noiseCm: 0.8, errorProb: 0.005 } },
  { id: "NBI-002", name: "Waiyaki Way Channel", edgeId: "E1", t: 0.55, areaId: "WESTLANDS",
    locationDescription: "Simulated station at a roadside channel on Waiyaki Way near Museum Hill (illustrative)",
    referenceHeightCm: 120, intervalS: 3, thresholds: T(35, 55), sim: { baseLevelCm: 6, susceptibility: 0.6, drainK: 0.18, noiseCm: 0.8, errorProb: 0.005 } },
  { id: "NBI-003", name: "Thika Road Pangani Drain", edgeId: "E23", t: 0.4, areaId: "THIKARD",
    locationDescription: "Simulated station at a storm drain on Thika Road near Pangani (illustrative)",
    referenceHeightCm: 120, intervalS: 3, thresholds: T(35, 55), sim: { baseLevelCm: 5, susceptibility: 0.6, drainK: 0.16, noiseCm: 0.8, errorProb: 0.005 } },
  { id: "NBI-004", name: "Mombasa Rd Capital Centre", edgeId: "E10", t: 0.55, areaId: "SOUTHC",
    locationDescription: "Simulated station at a low point on Mombasa Road near Capital Centre (illustrative)",
    referenceHeightCm: 130, intervalS: 3, thresholds: T(35, 60), sim: { baseLevelCm: 6, susceptibility: 0.9, drainK: 0.15, noiseCm: 0.8, errorProb: 0.005 } },
  { id: "NBI-005", name: "Ngong Rd Adams Arcade", edgeId: "E38", t: 0.5, areaId: "KILIMANI",
    locationDescription: "Simulated station at a roadside drain on Ngong Road near Adams Arcade (illustrative)",
    referenceHeightCm: 110, intervalS: 3, thresholds: T(35, 55), sim: { baseLevelCm: 5, susceptibility: 0.5, drainK: 0.18, noiseCm: 0.7, errorProb: 0.005 } },
  { id: "NBI-006", name: "Lang'ata Rd Bridge", edgeId: "E42", t: 0.45, areaId: "LANGATA",
    locationDescription: "Simulated station at a stream crossing on Lang'ata Road (illustrative)",
    referenceHeightCm: 160, intervalS: 3, thresholds: T(45, 70), sim: { baseLevelCm: 12, susceptibility: 0.6, drainK: 0.15, noiseCm: 1.0, errorProb: 0.005 } },
  { id: "NBI-007", name: "Outer Ring Rd Donholm", edgeId: "E19", t: 0.5, areaId: "EASTLANDS",
    locationDescription: "Simulated station at a culvert on Outer Ring Road near Donholm (illustrative)",
    referenceHeightCm: 120, intervalS: 3, thresholds: T(35, 55), sim: { baseLevelCm: 6, susceptibility: 0.6, drainK: 0.16, noiseCm: 0.8, errorProb: 0.005 } },
  { id: "NBI-008", name: "Enterprise Rd Industrial", edgeId: "E13", t: 0.5, areaId: "INDUSTRIAL",
    locationDescription: "Simulated station at a roadside drain on Enterprise Road, Industrial Area (illustrative)",
    referenceHeightCm: 120, intervalS: 3, thresholds: T(35, 55), sim: { baseLevelCm: 6, susceptibility: 0.6, drainK: 0.17, noiseCm: 0.8, errorProb: 0.005 } },
  { id: "NBI-009", name: "Kenyatta Ave CBD Drain", edgeId: "E5", t: 0.5, areaId: "CBD",
    locationDescription: "Simulated station at a kerbside drain on Kenyatta Avenue (illustrative)",
    referenceHeightCm: 100, intervalS: 3, thresholds: T(30, 45), sim: { baseLevelCm: 4, susceptibility: 0.4, drainK: 0.2, noiseCm: 0.6, errorProb: 0.005 } },
  { id: "NBI-010", name: "Limuru Rd Gigiri", edgeId: "E31", t: 0.5, areaId: "GIGIRI",
    locationDescription: "Simulated station at a roadside channel on Limuru Road towards Gigiri (illustrative)",
    referenceHeightCm: 120, intervalS: 3, thresholds: T(35, 55), sim: { baseLevelCm: 5, susceptibility: 0.5, drainK: 0.18, noiseCm: 0.8, errorProb: 0.005 } },
];

export interface DemoSubscriberSeed { phone: string; name: string; areas: string[]; status: "ACTIVE" | "UNSUBSCRIBED" }

// Fictitious demonstration numbers (07000000xx range) — not real people.
export const DEMO_SUBSCRIBERS: DemoSubscriberSeed[] = [
  { phone: "+254700000001", name: "Wanjiku (demo)", areas: ["UPPERHILL", "SOUTHC"], status: "ACTIVE" },
  { phone: "+254700000002", name: "Otieno (demo)", areas: ["WESTLANDS", "GIGIRI"], status: "ACTIVE" },
  { phone: "+254700000003", name: "Akinyi (demo)", areas: ["UPPERHILL"], status: "UNSUBSCRIBED" },
  { phone: "+254700000004", name: "Mwangi (demo)", areas: ["CBD", "UPPERHILL", "INDUSTRIAL"], status: "ACTIVE" },
  { phone: "+254700000101", name: "Demo motorist", areas: ["CBD"], status: "ACTIVE" },
];

export function nodeById(id: string): NodeDef {
  const n = NODES.find((x) => x.id === id);
  if (!n) throw new Error(`Unknown node ${id}`);
  return n;
}

export function edgePolyline(e: EdgeDef): LatLng[] {
  return [nodeById(e.a).point, ...(e.via ?? []), nodeById(e.b).point];
}

/** Point at fraction t along an edge polyline (by length). */
export function pointOnEdge(edgeId: string, t: number): LatLng {
  const e = EDGES.find((x) => x.id === edgeId);
  if (!e) throw new Error(`Unknown edge ${edgeId}`);
  const pts = edgePolyline(e);
  const segs: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].lat - pts[i - 1].lat, pts[i].lng - pts[i - 1].lng);
    segs.push(d); total += d;
  }
  let target = total * t;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i]) {
      const f = segs[i] === 0 ? 0 : target / segs[i];
      return { lat: pts[i].lat + (pts[i + 1].lat - pts[i].lat) * f, lng: pts[i].lng + (pts[i + 1].lng - pts[i].lng) * f };
    }
    target -= segs[i];
  }
  return pts[pts.length - 1];
}

export function roadNameForSensor(s: SensorSeed): string {
  return EDGES.find((e) => e.id === s.edgeId)?.road ?? "";
}
