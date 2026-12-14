import type { AlertView, HazardZone, SensorView } from "./types";

export interface OverviewData {
  mode: string;
  integrations: { googleRouting: boolean; googleMapsBrowser: boolean; whatsapp: string; whatsappConfigured: boolean };
  kpis: { sensors: number; operational: number; offline: number; faulty: number; activeWarnings: number; activeCritical: number; alerts24h: number; deliveries24h: number; failedDeliveries24h: number };
  sensors: SensorView[];
  zones: { driving: HazardZone[]; walking: HazardZone[] };
  activeAlerts: AlertView[];
  recentAlerts: AlertView[];
  events: { id: number; type: string; severity: string; source: string; message: string; created_at: string }[];
  sim: { running: boolean; scenario: string; speed: number };
  demo: { running: boolean; stage: number; stageTitle: string; error: string | null };
}

