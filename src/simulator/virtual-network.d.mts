export interface DeviceDef {
  id: string; name?: string; intervalS?: number; referenceHeightCm?: number;
  sim?: { baseLevelCm?: number; susceptibility?: number; drainK?: number; noiseCm?: number; errorProb?: number } | null;
  key: string;
}
export interface DeviceStatus {
  id: string; name: string; running: boolean; connected: boolean; levelCm: number; baseCm: number; rainMmH: number;
  rainOverride: number | null; manualRateCmMin: number; blocked: boolean; fluctuating: boolean; faultMode: boolean;
  interruption: boolean; battery: number; intervalS: number; susceptibility: number;
  stats: { sent: number; accepted: number; rejected: number; dropped: number; queued: number; lastStatus: number | null; lastError: string | null; lastSentAt: string | null };
}
export interface NetworkStatus { running: boolean; speed: number; scenario: string; endpoint: string; devices: DeviceStatus[] }
export type ScenarioName = "normal" | "moderate_rain" | "heavy_rain" | "rapid_flooding" | "sudden_accumulation" | "recession" | "sensor_failure";
export const SCENARIOS: Record<ScenarioName, { label: string; description: string }>;
export function deriveSensorKey(sensorId: string, secret: string): string;
export class VirtualNetwork {
  constructor(opts: { endpoint: string; devices: DeviceDef[]; onUpdate?: (s: NetworkStatus) => void; fetchImpl?: typeof fetch });
  readonly running: boolean;
  speed: number;
  scenario: string;
  start(ids?: string[]): void;
  stop(ids?: string[]): void;
  setSpeed(x: number): void;
  applyScenario(name: ScenarioName, targets?: string[]): void;
  nudge(id: string, deltaCm: number): void;
  setManualRate(id: string, cmPerMin: number): void;
  setRain(id: string, mmh: number | null): void;
  surge(id: string, cm?: number): void;
  setBlocked(id: string, v: boolean): void;
  setFluctuating(id: string, v: boolean): void;
  setFault(id: string, v: boolean): void;
  setInterruption(id: string, v: boolean): void;
  disconnect(id: string): void;
  reconnect(id: string): void;
  reset(): void;
  status(): NetworkStatus;
}
