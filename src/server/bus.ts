// In-process real-time event bus feeding the Server-Sent Events stream (/api/stream).
import { EventEmitter } from "node:events";

export type BusEvent =
  | "reading" | "state" | "alert" | "delivery" | "chat" | "sim" | "demo" | "sensor" | "event";

const g = globalThis as unknown as { __mtaaBus?: EventEmitter };
export function bus(): EventEmitter {
  if (!g.__mtaaBus) {
    g.__mtaaBus = new EventEmitter();
    g.__mtaaBus.setMaxListeners(200);
  }
  return g.__mtaaBus;
}

export function publish(type: BusEvent, data: unknown) {
  bus().emit("msg", { type, data, at: new Date().toISOString() });
}
