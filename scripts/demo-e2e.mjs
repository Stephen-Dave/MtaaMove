#!/usr/bin/env node
// Runs the "Nairobi Heavy Rainfall Simulation" against a running MtaaMove server and checks the outcome.
// Usage: npm run demo:e2e  (env: APP_URL, DEMO_EMAIL, DEMO_PASSWORD, DEMO_SPEED)
const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const email = process.env.DEMO_EMAIL || "operator@mtaamove.local";
const password = process.env.DEMO_PASSWORD || "mtaamove-operator";
const speed = Number(process.env.DEMO_SPEED || 2);
let cookie = "";

async function call(path, body) {
  const r = await fetch(BASE + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: BASE },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = r.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${JSON.stringify(j)}`);
  return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await call("/api/auth/login", { email, password });
console.log(`Signed in as ${email}. Starting demo at ${speed}x …`);
await call("/api/demo", { action: "start", speed });
let seen = 0, status;
const deadline = Date.now() + 20 * 60_000;
do {
  await sleep(2000);
  status = (await call("/api/demo")).status;
  for (const l of status.log.slice(seen)) console.log(`  ${l.at.slice(11, 19)}  ${l.text}`);
  seen = status.log.length;
} while (status.running && Date.now() < deadline);

const alerts = (await call("/api/alerts?limit=500")).alerts;
const by = (lvl) => alerts.filter((a) => a.sensorId === "NBI-001" && a.level === lvl);
const routes = (await call("/api/routes")).requests;
const checks = [
  ["Demo finished without error", !status.error && !status.running],
  ["Level 1 alert at NBI-001", by("L1_WARNING").length >= 1],
  ["Level 2 alert at NBI-001", by("L2_CRITICAL").length === 1],
  ["Level 2 delivered via WhatsApp adapter", (by("L2_CRITICAL")[0]?.deliveries?.sent ?? 0) > 0],
  ["Route request evaluated with ≥1 rejected candidate", routes.some((r) => r.rejected > 0)],
  ["Recovery recorded at NBI-001", by("RECOVERY").length === 1],
  ["No active flood alerts at NBI-001 after recovery", !alerts.some((a) => a.sensorId === "NBI-001" && a.status === "ACTIVE")],
];
console.log("\nAlert summary:", Object.entries(alerts.reduce((m, a) => ((m[`${a.sensorId} ${a.level}`] = (m[`${a.sensorId} ${a.level}`] ?? 0) + 1), m), {})).map(([k, v]) => `${k}×${v}`).join(", "));
let ok = true;
for (const [name, pass] of checks) { console.log(`${pass ? "PASS" : "FAIL"}  ${name}`); ok &&= pass; }
process.exit(ok ? 0 : 1);
