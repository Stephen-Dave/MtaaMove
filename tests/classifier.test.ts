import { describe, it, expect } from "vitest";
import { classify, isStale, rateOfRise, transitionOf, validateLevel, type Sample } from "@/server/engine/classifier";
import type { SensorThresholds } from "@/lib/types";

const TH: SensorThresholds = { warningCm: 30, criticalCm: 50, rateThresholdCmMin: 4, avgWindow: 4, hysteresisCm: 3, cooldownS: 600, staleTimeoutS: 30, hazardRadiusM: 250, pedestrianBufferM: 400 };
const series = (levels: number[], stepS = 3, t0 = 1_700_000_000_000): Sample[] => levels.map((l, i) => ({ ts: t0 + i * stepS * 1000, levelCm: l, valid: true }));

describe("risk classification", () => {
  it("1. normal water levels stay NORMAL", () => {
    expect(classify("UNKNOWN", series([8, 8.4, 7.9, 8.1, 8.2]), TH).state).toBe("NORMAL");
  });
  it("2. rising level that crosses the warning threshold -> WARNING", () => {
    const c = classify("NORMAL", series([24, 28, 31, 33, 35], 60), TH);
    expect(c.state).toBe("WARNING");
    expect(c.avgCm).toBeGreaterThanOrEqual(30);
  });
  it("3. level above the critical threshold -> CRITICAL", () => {
    expect(classify("WARNING", series([49, 51, 53, 55]), TH).state).toBe("CRITICAL");
  });
  it("4. rapid rise below the warning level triggers a rate-of-rise WARNING", () => {
    // 15 -> 24 cm in 45 s = 12 cm/min, average ~19.5 cm (< 30 cm warning)
    const c = classify("NORMAL", series([15, 18, 21, 24], 15), TH);
    expect(c.state).toBe("WARNING");
    expect(c.rateCmMin!).toBeGreaterThan(TH.rateThresholdCmMin);
  });
  it("ignores fast changes in tiny puddles (below 40% of warning level)", () => {
    expect(classify("NORMAL", series([2, 4, 6, 8], 15), TH).state).toBe("NORMAL");
  });
  it("5. water-level recession: CRITICAL -> WARNING -> NORMAL, with hysteresis", () => {
    expect(classify("CRITICAL", series([48, 48, 48, 48]), TH).state).toBe("CRITICAL"); // inside hysteresis band (47..50)
    expect(classify("CRITICAL", series([40, 39, 38, 38], 60), TH).state).toBe("WARNING");
    expect(classify("WARNING", series([28, 28, 28, 28], 60), TH).state).toBe("WARNING"); // inside 27..30 band
    expect(classify("WARNING", series([20, 19, 18, 17], 60), TH).state).toBe("NORMAL");
  });
  it("hysteresis prevents flapping around the warning threshold", () => {
    const states: string[] = [];
    let prev: "NORMAL" | "WARNING" = "NORMAL";
    for (const lvl of [31, 29.5, 30.5, 29, 30.2, 28.5]) {
      prev = classify(prev, series([lvl, lvl, lvl, lvl], 60), TH).state as typeof prev;
      states.push(prev);
    }
    expect(new Set(states)).toEqual(new Set(["WARNING"]));
  });
  it("6. invalid readings / device errors -> FAULT (never NORMAL)", () => {
    const s = series([8, 8, 8, 8, 8]).map((x, i) => (i >= 2 ? { ...x, valid: false, levelCm: -1 } : x));
    expect(classify("NORMAL", s, TH).state).toBe("FAULT");
    expect(classify("NORMAL", series([8, 8, 8]), TH, true).state).toBe("FAULT");
  });
  it("no valid data -> UNKNOWN", () => {
    expect(classify("NORMAL", [], TH).state).toBe("UNKNOWN");
  });
  it("7. stale detection", () => {
    expect(isStale(null, Date.now(), 30)).toBe(true);
    expect(isStale(Date.now() - 31_000, Date.now(), 30)).toBe(true);
    expect(isStale(Date.now() - 5_000, Date.now(), 30)).toBe(false);
  });
  it("validates ultrasonic levels against station geometry", () => {
    expect(validateLevel(-1, 120).valid).toBe(false);
    expect(validateLevel(140, 120).valid).toBe(false);
    expect(validateLevel(null, 120).valid).toBe(false);
    expect(validateLevel(40, 120).valid).toBe(true);
  });
  it("computes rate of rise in cm/min", () => {
    expect(rateOfRise(series([10, 12, 14, 16], 30))!).toBeCloseTo(4, 5);
  });
  it("transition semantics", () => {
    expect(transitionOf("NORMAL", "WARNING")).toEqual({ kind: "escalate", to: "WARNING" });
    expect(transitionOf("WARNING", "CRITICAL")).toEqual({ kind: "escalate", to: "CRITICAL" });
    expect(transitionOf("CRITICAL", "WARNING")).toEqual({ kind: "downgrade" });
    expect(transitionOf("CRITICAL", "NORMAL")).toEqual({ kind: "recover" });
    expect(transitionOf("NORMAL", "STALE")).toEqual({ kind: "fault", to: "STALE" });
    expect(transitionOf("STALE", "NORMAL")).toEqual({ kind: "restore" });
  });
});
