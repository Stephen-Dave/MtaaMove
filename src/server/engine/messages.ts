// User-facing alert texts. Kept in one place so wording can be reviewed by emergency-comms experts.
import type { SensorView } from "@/lib/types";

const SIM_TAG = "\n\n[SIMULATION — illustrative virtual sensor, not a real measurement]";
const f1 = (n: number | null | undefined) => (n === null || n === undefined ? "n/a" : n.toFixed(1));

export function warningText(s: SensorView, avg: number | null, rate: number | null, simulated: boolean) {
  return (
    `⚠️ MTAA MOVE WARNING (LEVEL 1)\n` +
    `Water levels are rising near ${s.name} (${s.roadName}, ${s.areaName}). Flooding may develop.\n\n` +
    `Water level: ${f1(avg)} cm (warning ${s.thresholds.warningCm} cm, critical ${s.thresholds.criticalCm} cm)` +
    (rate !== null ? `\nRate of rise: ${f1(rate)} cm/min` : "") +
    `\n\nPedestrians: move away from the affected area towards safer, higher ground without crossing flowing water.` +
    `\nMotorists: exercise caution and avoid the affected road section.` +
    `\n\nReply 3 for an alternative route. Reply STOP to unsubscribe.` +
    (simulated ? SIM_TAG : "")
  );
}

export function criticalText(s: SensorView, avg: number | null, simulated: boolean) {
  return (
    `🚨 MTAA MOVE CRITICAL ALERT (LEVEL 2)\n` +
    `Dangerous water levels detected near ${s.name} (${s.roadName}, ${s.areaName}).\n\n` +
    `Water level: ${f1(avg)} cm (critical threshold ${s.thresholds.criticalCm} cm).\n` +
    `Estimated affected zone: about ${Math.round(s.thresholds.hazardRadiusM)} m around the station (estimate, not a mapped flood extent).\n\n` +
    `AVOID this road section. Do NOT attempt to drive or walk through floodwater — even shallow moving water can sweep people and vehicles away. ` +
    `If water is reaching you, move to higher ground.\n\n` +
    `Reply 3 to request an alternative route through MtaaMove.` +
    (simulated ? SIM_TAG : "")
  );
}

export function recoveryText(s: SensorView, avg: number | null, simulated: boolean) {
  return (
    `✅ MTAA MOVE UPDATE\n` +
    `Water levels near ${s.name} (${s.roadName}) have fallen below the warning level (${f1(avg)} cm). The flood alert for this location has been lifted.\n\n` +
    `Roads may still have debris, damage or standing water — proceed with care and follow instructions from authorities.` +
    (simulated ? SIM_TAG : "")
  );
}

export function operatorFaultText(s: SensorView, kind: "FAULT" | "STALE" | "UNKNOWN", reason: string) {
  const what = kind === "STALE" ? "has stopped reporting (stale data)" : kind === "FAULT" ? "is reporting faulty readings" : "has no valid data";
  return `Sensor ${s.id} (${s.name}) ${what}: ${reason}. Conditions at this location are UNKNOWN — it must not be treated as safe.`;
}
