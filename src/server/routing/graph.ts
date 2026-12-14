// Offline routing provider over the ILLUSTRATIVE Nairobi road graph (src/lib/nairobi-data.ts).
// Used when no Google Maps key is configured. It mimics a routing API: it returns a primary route
// plus alternatives (Yen's k-shortest loopless paths) with distance, duration and geometry.
import { EDGES, NODES, edgePolyline, nodeById, type RoadClass } from "@/lib/nairobi-data";
import { haversineM, polylineLengthM } from "@/lib/geo";
import type { LatLng, RouteCandidate, TravelMode } from "@/lib/types";

const DETOUR_FACTOR = 1.2; // straight-line approximations under-estimate real road length
const SPEED_KMH: Record<RoadClass, number> = { highway: 35, arterial: 25, local: 18 }; // congested urban averages (illustrative)
const WALK_KMH = 4.8;

interface Adj { to: string; edgeId: string; lengthM: number; cls: RoadClass; road: string }

function buildAdjacency(): Map<string, Adj[]> {
  const m = new Map<string, Adj[]>();
  for (const n of NODES) m.set(n.id, []);
  for (const e of EDGES) {
    const len = polylineLengthM(edgePolyline(e)) * DETOUR_FACTOR;
    m.get(e.a)!.push({ to: e.b, edgeId: e.id, lengthM: len, cls: e.cls, road: e.road });
    m.get(e.b)!.push({ to: e.a, edgeId: e.id, lengthM: len, cls: e.cls, road: e.road });
  }
  return m;
}
const ADJ = buildAdjacency();

function cost(a: Adj, mode: TravelMode): number {
  // seconds
  const kmh = mode === "walking" ? WALK_KMH : SPEED_KMH[a.cls];
  return a.lengthM / ((kmh * 1000) / 3600);
}

interface Path { nodes: string[]; edges: string[]; cost: number }

function dijkstra(src: string, dst: string, mode: TravelMode, bannedEdges: Set<string>, bannedNodes: Set<string>): Path | null {
  const dist = new Map<string, number>([[src, 0]]);
  const prev = new Map<string, { node: string; edge: string }>();
  const visited = new Set<string>();
  while (true) {
    let u: string | null = null, best = Infinity;
    for (const [k, v] of dist) if (!visited.has(k) && v < best) { best = v; u = k; }
    if (u === null) return null;
    if (u === dst) break;
    visited.add(u);
    for (const a of ADJ.get(u) ?? []) {
      if (bannedEdges.has(a.edgeId) || bannedNodes.has(a.to)) continue;
      const nd = best + cost(a, mode);
      if (nd < (dist.get(a.to) ?? Infinity)) { dist.set(a.to, nd); prev.set(a.to, { node: u, edge: a.edgeId }); }
    }
  }
  const nodes = [dst], edges: string[] = [];
  let cur = dst;
  while (cur !== src) { const p = prev.get(cur)!; edges.unshift(p.edge); nodes.unshift(p.node); cur = p.node; }
  return { nodes, edges, cost: dist.get(dst)! };
}

function pathCost(edges: string[], mode: TravelMode, nodes: string[]): number {
  let c = 0;
  for (let i = 0; i < edges.length; i++) c += cost(ADJ.get(nodes[i])!.find((a) => a.edgeId === edges[i])!, mode);
  return c;
}

/** Yen's algorithm: up to k loopless shortest paths. */
export function kShortestPaths(src: string, dst: string, k: number, mode: TravelMode): Path[] {
  const first = dijkstra(src, dst, mode, new Set(), new Set());
  if (!first) return [];
  const A: Path[] = [first];
  const B: Path[] = [];
  for (let i = 1; i < k; i++) {
    const last = A[i - 1];
    for (let j = 0; j < last.nodes.length - 1; j++) {
      const spur = last.nodes[j];
      const rootNodes = last.nodes.slice(0, j + 1);
      const rootEdges = last.edges.slice(0, j);
      const bannedEdges = new Set<string>();
      for (const p of A) if (p.nodes.slice(0, j + 1).join() === rootNodes.join()) bannedEdges.add(p.edges[j]);
      const bannedNodes = new Set(rootNodes.slice(0, -1));
      const spurPath = dijkstra(spur, dst, mode, bannedEdges, bannedNodes);
      if (!spurPath) continue;
      const nodes = [...rootNodes.slice(0, -1), ...spurPath.nodes];
      const edges = [...rootEdges, ...spurPath.edges];
      const cand = { nodes, edges, cost: pathCost(edges, mode, nodes) };
      if (![...A, ...B].some((p) => p.edges.join() === cand.edges.join())) B.push(cand);
    }
    if (!B.length) break;
    B.sort((a, b) => a.cost - b.cost);
    A.push(B.shift()!);
  }
  return A;
}

export function nearestNode(p: LatLng): { id: string; distM: number } {
  let best = { id: NODES[0].id, distM: Infinity };
  for (const n of NODES) { const d = haversineM(p, n.point); if (d < best.distM) best = { id: n.id, distM: d }; }
  return best;
}

/** Simulated provider: snaps origin/destination to the nearest graph node and returns up to 3 routes. */
export function simulatedRoutes(origin: LatLng, dest: LatLng, mode: TravelMode, alternatives = 3): RouteCandidate[] {
  const o = nearestNode(origin), d = nearestNode(dest);
  if (o.id === d.id) {
    const len = haversineM(origin, dest) * DETOUR_FACTOR;
    const kmh = mode === "walking" ? WALK_KMH : SPEED_KMH.local;
    return [{ id: "sim-0", provider: "simulated", summary: "Local streets", distanceM: len, durationS: len / ((kmh * 1000) / 3600), polyline: [origin, dest] }];
  }
  const paths = kShortestPaths(o.id, d.id, alternatives, mode);
  return paths.map((p, idx) => {
    const pts: LatLng[] = [origin];
    for (let i = 0; i < p.edges.length; i++) {
      const e = EDGES.find((x) => x.id === p.edges[i])!;
      const poly = edgePolyline(e);
      pts.push(...(e.a === p.nodes[i] ? poly : [...poly].reverse()));
    }
    pts.push(dest);
    const connector = (o.distM + d.distM) * DETOUR_FACTOR;
    const connKmh = mode === "walking" ? WALK_KMH : SPEED_KMH.local;
    const roads = [...new Set(p.edges.map((id) => EDGES.find((e) => e.id === id)!.road))];
    return {
      id: `sim-${idx}`, provider: "simulated" as const,
      summary: `via ${roads.slice(0, 3).join(", ")}${roads.length > 3 ? "…" : ""}`,
      distanceM: Math.round(polylineLengthM(pts.slice(1, -1)) * DETOUR_FACTOR + connector),
      durationS: Math.round(p.cost + connector / ((connKmh * 1000) / 3600)),
      polyline: pts,
      waypoints: p.nodes.slice(1, -1).map((n) => nodeById(n).point),
    };
  });
}
