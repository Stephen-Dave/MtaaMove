// Pure subscriber-targeting rules (unit-tested).
import type { AlertLevel } from "@/lib/types";

export interface TargetSubscriber {
  id: string;
  status: "PENDING" | "ACTIVE" | "UNSUBSCRIBED";
  consent_at: string | null;
  areas: string[];
  prefs: { warnings: boolean; critical: boolean; recovery: boolean };
}

/**
 * Subscribers who should receive an alert:
 *  - must be ACTIVE with recorded consent (never broadcast to people who have not opted in)
 *  - their selected areas must include the alert area (or "ALL")
 *  - their preferences must allow this alert level
 *  - RECOVERY messages only go to people who were actually notified during the incident
 */
export function selectRecipients<T extends TargetSubscriber>(subs: T[], areaId: string, level: AlertLevel, previouslyNotified: string[] = []): T[] {
  return subs.filter((s) => {
    if (s.status !== "ACTIVE" || !s.consent_at) return false;
    if (level === "RECOVERY") return s.prefs.recovery && previouslyNotified.includes(s.id);
    if (!(s.areas.includes(areaId) || s.areas.includes("ALL"))) return false;
    if (level === "L1_WARNING") return s.prefs.warnings;
    if (level === "L2_CRITICAL") return s.prefs.critical;
    return false; // operator-only alert levels are never sent to subscribers
  });
}
