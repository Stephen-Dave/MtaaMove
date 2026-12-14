// Shared domain types for MtaaMove (used by server and client code).

export type RiskState = "NORMAL" | "WARNING" | "CRITICAL" | "FAULT" | "STALE" | "UNKNOWN";

export type AlertLevel =
  | "L1_WARNING" // Level 1: rising water warning (user-facing)
  | "L2_CRITICAL" // Level 2: critical flood alert (user-facing)
  | "RECOVERY" // water levels back to normal (user-facing, to previously notified users)
  | "SENSOR_FAULT" // operator-facing only
  | "SENSOR_STALE"; // operator-facing only

export type Role = "ADMIN" | "OPERATOR" | "VIEWER";

export type TravelMode = "driving" | "walking";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface SensorThresholds {
  warningCm: number;
  criticalCm: number;
  rateThresholdCmMin: number; // rate of rise (cm per minute) that triggers a Level 1 warning
  avgWindow: number; // number of valid readings in the moving average
  hysteresisCm: number; // margin a level must fall below a threshold before downgrading
  cooldownS: number; // minimum seconds before the same alert level is re-broadcast for a sensor
  staleTimeoutS: number; // no data for this long => STALE (never "normal")
  hazardRadiusM: number; // estimated hazard zone radius used for driving routes
  pedestrianBufferM: number; // more conservative radius used for walking routes
}

export interface SensorView {
  id: string;
  name: string;
  locationDescription: string;
  roadName: string;
  areaId: string;
  areaName: string;
  lat: number;
  lng: number;
  isVirtual: boolean;
  isIllustrative: boolean;
  measurementIntervalS: number;
  referenceHeightCm: number;
  state: RiskState;
  connectivity: string;
  battery: number | null;
  lastSeenAt: string | null;
  lastLevelCm: number | null;
  lastAvgCm: number | null;
  lastRateCmMin: number | null;
  thresholds: SensorThresholds;
}

export interface AlertView {
  id: string;
  level: AlertLevel;
  sensorId: string;
  sensorName: string;
  areaId: string;
  areaName: string;
  message: string;
  waterLevelCm: number | null;
  rateCmMin: number | null;
  status: "ACTIVE" | "RESOLVED";
  suppressedReason: string | null;
  isSimulated: boolean;
  detectedAt: string;
  createdAt: string;
  resolvedAt: string | null;
  deliveries?: { total: number; sent: number; failed: number; queued: number };
}

export interface HazardZone {
  sensorId: string;
  sensorName: string;
  center: LatLng;
  radiusM: number; // radius already adjusted for travel mode
  state: RiskState;
  estimated: true; // zones are buffers around sensors, not measured flood extents
}

export interface RouteCandidate {
  id: string;
  provider: "google" | "simulated";
  summary: string;
  distanceM: number;
  durationS: number;
  polyline: LatLng[];
  waypoints?: LatLng[];
}

export interface RouteAssessment extends RouteCandidate {
  verdict: "PASSED" | "PASSED_WITH_CAUTION" | "REJECTED";
  riskScore: number;
  intersections: { sensorId: string; sensorName: string; state: RiskState }[];
  reasons: string[];
  navigationUrl: string | null; // only present for routes that passed hazard checks
}

export interface RouteResult {
  ok: boolean;
  provider: "google" | "simulated";
  mode: TravelMode;
  origin: { label: string; point: LatLng };
  destination: { label: string; point: LatLng };
  assessed: RouteAssessment[];
  recommended: RouteAssessment[]; // passing routes ranked best-first
  error?: string;
  generatedAt: string;
}

export const STATE_COLORS: Record<RiskState, string> = {
  NORMAL: "#16a34a",
  WARNING: "#d97706",
  CRITICAL: "#dc2626",
  FAULT: "#6b7280",
  STALE: "#6b7280",
  UNKNOWN: "#6b7280",
};

export const STATE_LABELS: Record<RiskState, string> = {
  NORMAL: "Normal",
  WARNING: "Rising water warning",
  CRITICAL: "Critical flood condition",
  FAULT: "Sensor fault",
  STALE: "Stale / no data",
  UNKNOWN: "Unknown",
};
