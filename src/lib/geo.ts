import type { LatLng } from "./types";

const R = 6371000; // Earth radius (m)
const toRad = (d: number) => (d * Math.PI) / 180;

export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function polylineLengthM(pts: LatLng[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversineM(pts[i - 1], pts[i]);
  return d;
}

// Local equirectangular projection around a reference point (accurate at city scale).
function project(p: LatLng, ref: LatLng): { x: number; y: number } {
  return {
    x: toRad(p.lng - ref.lng) * R * Math.cos(toRad(ref.lat)),
    y: toRad(p.lat - ref.lat) * R,
  };
}

/** Shortest distance (m) from point p to segment a-b. */
export function pointToSegmentM(p: LatLng, a: LatLng, b: LatLng): number {
  const A = project(a, p);
  const B = project(b, p);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : -(A.x * dx + A.y * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = A.x + t * dx;
  const cy = A.y + t * dy;
  return Math.sqrt(cx * cx + cy * cy);
}

/** Minimum distance (m) from a point to any segment of a polyline. */
export function pointToPolylineM(p: LatLng, line: LatLng[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return haversineM(p, line[0]);
  let min = Infinity;
  for (let i = 1; i < line.length; i++) min = Math.min(min, pointToSegmentM(p, line[i - 1], line[i]));
  return min;
}

/** True if the polyline passes within radiusM of center. */
export function polylineIntersectsCircle(line: LatLng[], center: LatLng, radiusM: number): boolean {
  return pointToPolylineM(center, line) <= radiusM;
}

export function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** Decode a Google encoded polyline (precision 5). */
export function decodePolyline(str: string): LatLng[] {
  const out: LatLng[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < str.length) {
    let result = 0, shift = 0, b: number;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0; shift = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

export function encodePolyline(pts: LatLng[]): string {
  let out = "", pLat = 0, pLng = 0;
  const enc = (v: number) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
    return s + String.fromCharCode(v + 63);
  };
  for (const p of pts) {
    const lat = Math.round(p.lat * 1e5), lng = Math.round(p.lng * 1e5);
    out += enc(lat - pLat) + enc(lng - pLng);
    pLat = lat; pLng = lng;
  }
  return out;
}

/** Approximate circle polygon (for display / export as GeoJSON). */
export function circlePolygon(center: LatLng, radiusM: number, steps = 32): LatLng[] {
  const pts: LatLng[] = [];
  for (let i = 0; i <= steps; i++) {
    const ang = (2 * Math.PI * i) / steps;
    const dLat = (radiusM * Math.cos(ang)) / R;
    const dLng = (radiusM * Math.sin(ang)) / (R * Math.cos(toRad(center.lat)));
    pts.push({ lat: center.lat + (dLat * 180) / Math.PI, lng: center.lng + (dLng * 180) / Math.PI });
  }
  return pts;
}
