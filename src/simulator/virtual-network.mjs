// MtaaMove virtual electronics: a network of simulated ESP32 monitoring stations.
//
// Each VirtualDevice models:
//   - an ultrasonic water-level sensor (distance-to-water converted to water depth, with noise and echo errors)
//   - a tipping-bucket rainfall sensor
//   - a communication module (HTTP POST to the backend, store-and-forward on failure, packet loss)
//   - power (battery) and connectivity
//
// IMPORTANT: this module talks to the backend ONLY through the public sensor ingestion endpoint
// (POST /api/v1/readings), exactly like future physical ESP32 hardware. It runs inside the web
// server for convenience (controlled from the dashboard) or standalone via `npm run simulator`.
//
// The hydrology is deliberately simple and demo-accelerated: water level responds to rainfall
// through a per-station "susceptibility" (catchment/drainage geometry) and drains at a rate
// proportional to the excess above the dry-weather base level. It is illustrative, not calibrated.

import crypto from "node:crypto";

export const SCENARIOS = {
  normal: { label: "Normal weather", description: "Dry conditions; levels settle at their base." },
  moderate_rain: { label: "Moderate rainfall", description: "~20 mm/h across the city." },
  heavy_rain: { label: "Heavy rainfall", description: "~60 mm/h; susceptible stations rise quickly." },
  rapid_flooding: { label: "Rapid flooding", description: "~110 mm/h with reduced drainage capacity." },
  sudden_accumulation: { label: "Sudden water accumulation", description: "A sudden surge at target stations (e.g. upstream release, blocked culvert overflow)." },
  recession: { label: "Water recession", description: "Rain stops; drainage clears water faster." },
  sensor_failure: { label: "Sensor failure", description: "One station returns invalid echoes, another loses connectivity." },
};

const RAIN_TARGET = { normal: 0, moderate_rain: 20, heavy_rain: 60, rapid_flooding: 110, sudden_accumulation: 30, recession: 0, sensor_failure: null };

function gaussian() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function deriveSensorKey(sensorId, secret) {
  return crypto.createHmac("sha256", secret).update(`sensor:${sensorId}`).digest("base64url");
}

export class VirtualDevice {
  constructor(def, network) {
    this.id = def.id;
    this.name = def.name ?? def.id;
    this.intervalS = def.intervalS ?? 3;
    this.referenceHeightCm = def.referenceHeightCm ?? 120;
    const sim = def.sim ?? {};
    this.base = sim.baseLevelCm ?? 6;
    this.susceptibility = sim.susceptibility ?? 0.6;
    this.drainK = sim.drainK ?? 0.15;
    this.noiseCm = sim.noiseCm ?? 0.8;
    this.errorProb = sim.errorProb ?? 0.005;
    this.key = def.key;
    this.network = network;
    this.reset();
  }

  reset() {
    this.level = this.base;
    this.rain = 0;
    this.rainTarget = 0;
    this.rainOverride = null; // per-device manual rainfall (mm/h)
    this.manualRateCmMin = 0;
    this.drainBoost = 1;
    this.blocked = false;
    this.fluctuating = false;
    this.faultMode = false; // emits invalid readings
    this.interruption = false; // intermittent packet loss
    this.connected = true;
    this.running = false;
    this.battery = 82 + Math.random() * 18;
    this.seq = 0;
    this.backlog = [];
    this.nextEmitAt = 0;
    this.t = 0;
    this.stats = { sent: 0, accepted: 0, rejected: 0, dropped: 0, queued: 0, lastStatus: null, lastError: null, lastSentAt: null };
  }

  step(dtMin) {
    this.t += dtMin;
    const target = this.rainOverride ?? this.rainTarget;
    this.rain += (target - this.rain) * Math.min(1, dtMin / 0.5);
    if (this.rain < 0.05) this.rain = 0;
    const inflow = this.rain * this.susceptibility * 0.1; // cm/min
    const excess = Math.max(0, this.level - this.base);
    const drain = this.drainK * this.drainBoost * (this.blocked ? 0.25 : 1) * excess;
    this.level += (inflow - drain + this.manualRateCmMin) * dtMin;
    if (this.level < this.base && this.rain === 0 && this.manualRateCmMin === 0) this.level += (this.base - this.level) * Math.min(1, 0.3 * dtMin);
    this.level = Math.max(0, Math.min(this.referenceHeightCm - 1, this.level));
  }

  measure() {
    let lvl = this.level + gaussian() * this.noiseCm;
    if (this.fluctuating) lvl += 6 * Math.sin(this.t * 2.2) + 3 * Math.sin(this.t * 5.3);
    lvl = Math.max(0, lvl);
    let connectivity = "online";
    if (this.faultMode) {
      // Ultrasonic echo lost / obstruction: out-of-range or negative values, device flags an error.
      lvl = Math.random() < 0.5 ? -1 : this.referenceHeightCm + 25;
      connectivity = Math.random() < 0.5 ? "sensor_error" : "online";
    } else if (Math.random() < this.errorProb) {
      lvl = this.referenceHeightCm + 15; // occasional spurious echo
    }
    if (this.interruption) connectivity = "degraded";
    this.battery = Math.max(5, this.battery - 0.01);
    this.seq += 1;
    return {
      sensor_id: this.id,
      timestamp: new Date().toISOString(),
      water_level_cm: Math.round(lvl * 10) / 10,
      rainfall_mm: Math.round(((this.rain * this.intervalS) / 3600) * 100) / 100, // rainfall in this interval
      flow_rate: null,
      battery_level: Math.round(this.battery * 10) / 10,
      connectivity,
      simulation_mode: true,
      message_id: `${this.id}-${Date.now().toString(36)}-${this.seq}`,
    };
  }

  async transmit(payload) {
    const res = await this.network.post(payload, this.key);
    this.stats.sent += 1;
    this.stats.lastStatus = res.status;
    this.stats.lastSentAt = payload.timestamp;
    if (res.status === 202 || res.status === 409) { this.stats.accepted += 1; this.stats.lastError = null; return true; }
    if (res.status === 0 || res.status >= 500) { this.stats.lastError = res.error ?? `HTTP ${res.status}`; return false; } // retry later
    this.stats.rejected += 1;
    this.stats.lastError = res.error ?? `HTTP ${res.status}`;
    return true; // permanent rejection — do not retry
  }

  async tick(nowMs) {
    if (!this.running || nowMs < this.nextEmitAt) return;
    this.nextEmitAt = nowMs + this.intervalS * 1000;
    const payload = this.measure();
    if (!this.connected) return; // radio down: measurement lost
    if (this.interruption && Math.random() < 0.5) { this.stats.dropped += 1; return; }
    // Store-and-forward: flush backlog first (oldest first), keep at most 20 readings.
    const queue = [...this.backlog, payload];
    this.backlog = [];
    for (let i = 0; i < queue.length; i++) {
      const ok = await this.transmit(queue[i]);
      if (!ok) { this.backlog = queue.slice(i).slice(-20); break; }
    }
    this.stats.queued = this.backlog.length;
  }

  status() {
    return {
      id: this.id, name: this.name, running: this.running, connected: this.connected,
      levelCm: Math.round(this.level * 10) / 10, baseCm: this.base, rainMmH: Math.round(this.rain * 10) / 10,
      rainOverride: this.rainOverride, manualRateCmMin: this.manualRateCmMin, blocked: this.blocked, fluctuating: this.fluctuating,
      faultMode: this.faultMode, interruption: this.interruption, battery: Math.round(this.battery), intervalS: this.intervalS,
      susceptibility: this.susceptibility, stats: { ...this.stats },
    };
  }
}

export class VirtualNetwork {
  /**
   * @param {{ endpoint: string, devices: {id:string,name?:string,intervalS?:number,referenceHeightCm?:number,sim?:object,key:string}[], onUpdate?: (status:object)=>void, fetchImpl?: typeof fetch }} opts
   */
  constructor(opts) {
    this.endpoint = opts.endpoint;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.onUpdate = opts.onUpdate ?? (() => {});
    this.devices = new Map(opts.devices.map((d) => [d.id, new VirtualDevice(d, this)]));
    this.speed = 1;
    this.scenario = "normal";
    this.timer = null;
    this.lastTick = Date.now();
    this.lastUpdate = 0;
  }

  async post(payload, key) {
    try {
      const res = await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      let error = null;
      if (res.status !== 202) { try { error = (await res.json()).error ?? null; } catch { /* ignore */ } }
      return { status: res.status, error };
    } catch (e) {
      return { status: 0, error: `backend unreachable: ${e?.message ?? e}` };
    }
  }

  get running() { return this.timer !== null; }

  start(ids) {
    const list = ids?.length ? ids : [...this.devices.keys()];
    for (const id of list) { const d = this.devices.get(id); if (d) { d.running = true; d.nextEmitAt = 0; } }
    if (!this.timer) {
      this.lastTick = Date.now();
      this.timer = setInterval(() => this.loop(), 250);
      this.timer.unref?.();
    }
    this.emit(true);
  }

  stop(ids) {
    const list = ids?.length ? ids : [...this.devices.keys()];
    for (const id of list) { const d = this.devices.get(id); if (d) d.running = false; }
    if ([...this.devices.values()].every((d) => !d.running) && this.timer) { clearInterval(this.timer); this.timer = null; }
    this.emit(true);
  }

  async loop() {
    const now = Date.now();
    const dtMin = ((now - this.lastTick) / 60000) * this.speed;
    this.lastTick = now;
    for (const d of this.devices.values()) if (d.running) d.step(dtMin);
    if (!this.busy) {
      this.busy = true;
      try { await Promise.all([...this.devices.values()].map((d) => d.tick(now).catch(() => {}))); }
      finally { this.busy = false; }
    }
    this.emit(false);
  }

  emit(force) {
    const now = Date.now();
    if (!force && now - this.lastUpdate < 1000) return;
    this.lastUpdate = now;
    try { this.onUpdate(this.status()); } catch { /* ignore */ }
  }

  setSpeed(x) { this.speed = Math.max(0.25, Math.min(20, Number(x) || 1)); this.emit(true); }

  /** Apply a preset scenario. `targets` selects stations for targeted scenarios. */
  applyScenario(name, targets) {
    if (!SCENARIOS[name]) throw new Error(`Unknown scenario ${name}`);
    this.scenario = name;
    const all = [...this.devices.values()];
    const sel = targets?.length ? targets : null;
    for (const d of all) {
      if (name !== "sensor_failure") {
        d.rainOverride = null;
        d.manualRateCmMin = 0;
        d.faultMode = false;
        d.interruption = false;
        if (!d.connected) d.connected = true;
      }
      if (RAIN_TARGET[name] !== null) d.rainTarget = RAIN_TARGET[name];
      d.drainBoost = name === "recession" ? 3 : name === "rapid_flooding" ? 0.7 : 1;
      if (name === "normal" || name === "recession") d.blocked = false;
    }
    if (name === "sudden_accumulation") {
      const ids = sel ?? ["NBI-001", "NBI-004"];
      for (const id of ids) { const d = this.devices.get(id); if (d) d.level = Math.min(d.referenceHeightCm - 1, d.level + 35); }
    }
    if (name === "sensor_failure") {
      const [faultId, offlineId] = sel ?? ["NBI-005", "NBI-010"];
      const f = this.devices.get(faultId); if (f) f.faultMode = true;
      const o = offlineId && this.devices.get(offlineId); if (o) o.connected = false;
    }
    this.emit(true);
  }

  // ---- Manual controls ----
  device(id) { const d = this.devices.get(id); if (!d) throw new Error(`Unknown device ${id}`); return d; }
  nudge(id, deltaCm) { const d = this.device(id); d.level = Math.max(0, Math.min(d.referenceHeightCm - 1, d.level + Number(deltaCm))); this.emit(true); }
  setManualRate(id, cmPerMin) { this.device(id).manualRateCmMin = Number(cmPerMin) || 0; this.emit(true); }
  setRain(id, mmh) { this.device(id).rainOverride = mmh === null || mmh === undefined || mmh === "" ? null : Math.max(0, Number(mmh)); this.emit(true); }
  surge(id, cm = 35) { this.nudge(id, cm); }
  setBlocked(id, v) { this.device(id).blocked = !!v; this.emit(true); }
  setFluctuating(id, v) { this.device(id).fluctuating = !!v; this.emit(true); }
  setFault(id, v) { this.device(id).faultMode = !!v; this.emit(true); }
  setInterruption(id, v) { this.device(id).interruption = !!v; this.emit(true); }
  disconnect(id) { this.device(id).connected = false; this.emit(true); }
  reconnect(id) { this.device(id).connected = true; this.emit(true); }

  reset() {
    const wasRunning = [...this.devices.values()].filter((d) => d.running).map((d) => d.id);
    for (const d of this.devices.values()) d.reset();
    this.scenario = "normal";
    this.speed = 1;
    for (const id of wasRunning) this.devices.get(id).running = true;
    this.emit(true);
  }

  status() {
    return { running: this.running, speed: this.speed, scenario: this.scenario, endpoint: this.endpoint, devices: [...this.devices.values()].map((d) => d.status()) };
  }
}
