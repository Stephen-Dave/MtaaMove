// Flood risk classification — pure functions, no I/O. Fully unit-tested.
import type { RiskState, SensorThresholds } from "@/lib/types";

export interface Sample {
  ts: number; // epoch ms
  levelCm: number;
  valid: boolean;
}

export interface Classification {
  state: RiskState;
  avgCm: number | null;
  rateCmMin: number | null;
  reason: string;
}

/** Number of recent samples inspected for fault detection, and how many invalid ones mean FAULT. */
export const FAULT_WINDOW = 5;
export const FAULT_INVALID_COUNT = 3;
/** Rate of rise is a least-squares slope over this time window (longer than the averaging window, to suppress noise). */
export const RATE_WINDOW_MS = 60_000;
/** While elevated, a station keeps its warning if water is still rising faster than this (cm/min). */
export const STILL_RISING_CM_MIN = 1.0;
/** A rate-of-rise warning is only raised once the level is at least this fraction of the warning level. */
export const RATE_TRIGGER_MIN_FRACTION = 0.5;

export function movingAverage(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Least-squares slope of level vs time, in cm per minute. */
export function rateOfRise(samples: Sample[]): number | null {
  if (samples.length < 2) return null;
  const t0 = samples[0].ts;
  const xs = samples.map((s) => (s.ts - t0) / 60000);
  const ys = samples.map((s) => s.levelCm);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  if (den === 0) return null;
  return num / den;
}

/**
 * Classify the current risk at a sensor.
 * @param prev   previous state (drives hysteresis)
 * @param recent recent samples in ascending time order (valid and invalid)
 * @param th     sensor thresholds
 * @param deviceFault true if the device itself reports a sensor error
 */
export function classify(prev: RiskState, recent: Sample[], th: SensorThresholds, deviceFault = false): Classification {
  const tail = recent.slice(-FAULT_WINDOW);
  const invalidCount = tail.filter((s) => !s.valid).length;
  if (deviceFault) return { state: "FAULT", avgCm: null, rateCmMin: null, reason: "Device reported a sensor error" };
  if (invalidCount >= FAULT_INVALID_COUNT)
    return { state: "FAULT", avgCm: null, rateCmMin: null, reason: `${invalidCount} of last ${tail.length} readings invalid` };

  const valid = recent.filter((s) => s.valid);
  if (valid.length === 0) return { state: "UNKNOWN", avgCm: null, rateCmMin: null, reason: "No valid readings" };

  const win = valid.slice(-Math.max(1, th.avgWindow));
  const avg = movingAverage(win.map((s) => s.levelCm))!;
  const lastTs = valid[valid.length - 1].ts;
  const rate = rateOfRise(valid.filter((x) => lastTs - x.ts <= RATE_WINDOW_MS));
  const r = rate ?? 0;
  const h = th.hysteresisCm;
  const elevated = prev === "WARNING" || prev === "CRITICAL";

  // Critical: enter at the threshold; once critical, stay until below (critical - hysteresis).
  if (avg >= th.criticalCm) return { state: "CRITICAL", avgCm: avg, rateCmMin: rate, reason: `Average ${avg.toFixed(1)} cm ≥ critical ${th.criticalCm} cm` };
  if (prev === "CRITICAL" && avg >= th.criticalCm - h)
    return { state: "CRITICAL", avgCm: avg, rateCmMin: rate, reason: "Holding critical (hysteresis band)" };

  // Warning by level.
  if (avg >= th.warningCm) return { state: "WARNING", avgCm: avg, rateCmMin: rate, reason: `Average ${avg.toFixed(1)} cm ≥ warning ${th.warningCm} cm` };
  // Warning by rate of rise (emerging hazard) — ignore fast changes while the level is still below half the warning level.
  if (r >= th.rateThresholdCmMin && avg >= RATE_TRIGGER_MIN_FRACTION * th.warningCm)
    return { state: "WARNING", avgCm: avg, rateCmMin: rate, reason: `Rising ${r.toFixed(1)} cm/min ≥ ${th.rateThresholdCmMin} cm/min` };
  // Hysteresis: stay in warning while just under the warning level or while water is still rising.
  if (elevated && (avg >= th.warningCm - h || r >= STILL_RISING_CM_MIN))
    return { state: "WARNING", avgCm: avg, rateCmMin: rate, reason: "Holding warning (hysteresis band)" };

  return { state: "NORMAL", avgCm: avg, rateCmMin: rate, reason: "Below thresholds" };
}

export function isStale(lastSeenMs: number | null, nowMs: number, staleTimeoutS: number): boolean {
  if (lastSeenMs === null) return true;
  return nowMs - lastSeenMs > staleTimeoutS * 1000;
}

/** Validate a raw ultrasonic-derived level against the station geometry. */
export function validateLevel(levelCm: number | null | undefined, referenceHeightCm: number): { valid: boolean; reason: string | null } {
  if (levelCm === null || levelCm === undefined || !Number.isFinite(levelCm)) return { valid: false, reason: "missing level" };
  if (levelCm < 0) return { valid: false, reason: "negative level (echo error)" };
  if (levelCm > referenceHeightCm) return { valid: false, reason: "level above sensor reference height (out of range)" };
  return { valid: true, reason: null };
}

export type Transition =
  | { kind: "none" }
  | { kind: "escalate"; to: "WARNING" | "CRITICAL" }
  | { kind: "downgrade" } // CRITICAL -> WARNING
  | { kind: "recover" } // WARNING/CRITICAL -> NORMAL
  | { kind: "fault"; to: "FAULT" | "STALE" | "UNKNOWN" }
  | { kind: "restore" }; // FAULT/STALE/UNKNOWN -> NORMAL

export function transitionOf(prev: RiskState, next: RiskState): Transition {
  if (prev === next) return { kind: "none" };
  const rank = (s: RiskState) => (s === "CRITICAL" ? 2 : s === "WARNING" ? 1 : 0);
  if (next === "FAULT" || next === "STALE" || next === "UNKNOWN") return { kind: "fault", to: next };
  if (next === "WARNING" || next === "CRITICAL") {
    if (prev === "CRITICAL" && next === "WARNING") return { kind: "downgrade" };
    if (rank(next) > rank(prev) || prev === "FAULT" || prev === "STALE" || prev === "UNKNOWN") return { kind: "escalate", to: next };
    return { kind: "none" };
  }
  // next === NORMAL
  if (prev === "WARNING" || prev === "CRITICAL") return { kind: "recover" };
  return { kind: "restore" };
}
