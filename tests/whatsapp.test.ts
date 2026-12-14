// WhatsApp Cloud API integration, exercised end to end against a mocked Graph API (no real Meta calls).
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mtaamove-wa-"));
Object.assign(process.env, {
  DATABASE_PATH: path.join(dir, "wa.db"), SENSOR_KEY_SECRET: "test-secret", WHATSAPP_MODE: "cloud",
  WHATSAPP_TOKEN: "test-token", WHATSAPP_PHONE_NUMBER_ID: "1234567890", WHATSAPP_APP_SECRET: "app-secret",
  WHATSAPP_VERIFY_TOKEN: "verify-me", WHATSAPP_TEMPLATE_CRITICAL: "mtaamove_critical", WHATSAPP_TEMPLATE_PARAMS: "named:station,road,level",
});

const wa = await import("@/server/messaging/whatsapp");
const route = await import("@/app/api/webhooks/whatsapp/route");
const repo = await import("@/server/repo");
const { broadcast } = await import("@/server/engine/service");

const calls: { url: string; body: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
let n = 0;
const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ messaging_product: "whatsapp", messages: [{ id: `wamid.TEST${++n}` }] }), { status: 200 });
  }) as typeof fetch;
});
afterAll(() => { globalThis.fetch = realFetch; });

const ME = "+254711000111";
function signed(body: unknown) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + crypto.createHmac("sha256", "app-secret").update(raw).digest("hex");
  return new Request("http://localhost/api/webhooks/whatsapp", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig, "content-type": "application/json" } });
}
const inbound = (id: string, text: string) => ({ object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "1234567890" }, messages: [{ from: ME.slice(1), id, timestamp: "1765550000", type: "text", text: { body: text } }] } }] }] });
const settle = () => new Promise((r) => setTimeout(r, 120));

describe("WhatsApp helpers", () => {
  it("builds positional, named and parameter-less template bodies", () => {
    const pos = wa.templateBody("+254700000001", "t", "en", ["a", "b"], { kind: "positional" }) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(pos.template.components[0].parameters).toEqual([{ type: "text", text: "a" }, { type: "text", text: "b" }]);
    const named = wa.templateBody("+254700000001", "t", "en", ["a", "b"], wa.parseTemplateParamMode("named:x,y")) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(named.template.components[0].parameters[1]).toEqual({ type: "text", parameter_name: "y", text: "b" });
    expect((wa.templateBody("+254700000001", "hello_world", "en_US", [], { kind: "none" }) as any).template.components).toBeUndefined(); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(wa.toWhatsAppNumber("254 700-000 001")).toBe("+254700000001");
  });
  it("parses messages, locations and failed statuses", () => {
    const p = wa.parseWebhook({ entry: [{ changes: [{ value: {
      messages: [{ id: "m1", from: "254700000001", text: { body: "Hi" } }, { id: "m2", from: "254700000001", location: { latitude: -1.29, longitude: 36.82, name: "Nyayo" } }, { id: "m3", from: "254700000001", type: "image" }],
      statuses: [{ id: "wamid.1", status: "failed", timestamp: "1765550000", recipient_id: "254700000001", errors: [{ code: 131047, title: "Re-engagement message" }] }],
    } }] }] });
    expect(p.messages.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(p.messages[1].location).toEqual({ lat: -1.29, lng: 36.82, name: "Nyayo" });
    expect(p.statuses[0].error).toContain("131047");
  });
});

describe("webhook + Cloud API adapter (mocked Meta)", () => {
  it("verifies the webhook subscription only with the right token", async () => {
    const ok = await route.GET(new Request("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("42");
    const bad = await route.GET(new Request("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42"));
    expect(bad.status).toBe(403);
  });

  it("rejects unsigned or wrongly signed calls", async () => {
    const r = await route.POST(new Request("http://localhost/api/webhooks/whatsapp", { method: "POST", body: JSON.stringify(inbound("x", "Hi")), headers: { "x-hub-signature-256": "sha256=bad" } }));
    expect(r.status).toBe(401);
  });

  it("answers an inbound 'Hi' through the Graph API with the welcome menu", async () => {
    const r = await route.POST(signed(inbound("wamid.IN1", "Hi")));
    expect(r.status).toBe(200);
    await settle();
    const send = calls.find((c) => c.url.endsWith("/v26.0/1234567890/messages"));
    expect(send?.body).toMatchObject({ messaging_product: "whatsapp", recipient_type: "individual", to: ME, type: "text" });
    expect(send?.body.text.body).toContain("Welcome to MtaaMove");
  });

  it("ignores a redelivered webhook", async () => {
    const before = calls.length;
    await route.POST(signed(inbound("wamid.IN1", "Hi")));
    await settle();
    expect(calls.length).toBe(before);
  });

  it("subscribes via chat; an alert inside the 24h window goes as text, demo numbers are skipped", async () => {
    await route.POST(signed(inbound("wamid.IN2", "4"))); await settle();
    await route.POST(signed(inbound("wamid.IN3", "3"))); await settle(); // pick area 3 from the menu
    await route.POST(signed(inbound("wamid.IN4", "YES"))); await settle();
    const sub = repo.getSubscriberByPhone(ME)!;
    expect(sub.status).toBe("ACTIVE");
    const areaId = sub.areas[0];
    const sensor = repo.listSensors().find((s) => s.areaId === areaId)!;
    const alertId = repo.createAlert({ incidentId: null, sensorId: sensor.id, areaId, level: "L2_CRITICAL", message: "CRITICAL test alert", waterLevelCm: 52, rateCmMin: 3, status: "ACTIVE", isSimulated: true, detectedAt: new Date().toISOString() });
    calls.length = 0;
    await broadcast(alertId, null);
    const toMe = calls.filter((c) => c.body?.to === ME);
    expect(toMe).toHaveLength(1);
    expect(toMe[0].body.type).toBe("text"); // she messaged within 24h, so no template needed
    const deliveries = repo.listDeliveries(alertId);
    expect(deliveries.find((d: { phone: string }) => d.phone === ME)?.status).toBe("SENT");
    expect(deliveries.filter((d: { status: string }) => d.status === "SKIPPED").every((d: { error: string }) => d.error.includes("demo"))).toBe(true);
  });

  it("uses the approved template outside the 24h window, and records delivery receipts", async () => {
    repo.listSubscribers(); // ensure db
    const { getDb } = await import("@/server/db");
    getDb().prepare(`UPDATE subscribers SET last_inbound_at=? WHERE phone=?`).run(new Date(Date.now() - 2 * 86400_000).toISOString(), ME);
    const sub = repo.getSubscriberByPhone(ME)!;
    const sensor = repo.listSensors().find((s) => s.areaId === sub.areas[0])!;
    const alertId = repo.createAlert({ incidentId: null, sensorId: sensor.id, areaId: sub.areas[0], level: "L2_CRITICAL", message: "CRITICAL test alert 2", waterLevelCm: 55, rateCmMin: 3, status: "ACTIVE", isSimulated: true, detectedAt: new Date().toISOString() });
    calls.length = 0;
    await broadcast(alertId, null);
    const t = calls.find((c) => c.body?.to === ME)!;
    expect(t.body.type).toBe("template");
    expect(t.body.template.name).toBe("mtaamove_critical");
    expect(t.body.template.components[0].parameters.map((p: { parameter_name: string }) => p.parameter_name)).toEqual(["station", "road", "level"]);
    const d = repo.listDeliveries(alertId).find((x: { phone: string }) => x.phone === ME)!;
    await route.POST(signed({ entry: [{ changes: [{ value: { statuses: [{ id: d.provider_message_id, status: "read", timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: ME.slice(1) }] } }] }] }));
    const after = repo.listDeliveries(alertId).find((x: { phone: string }) => x.phone === ME)!;
    expect(after.read_at).toBeTruthy();
    expect(after.delivered_at).toBeTruthy();
  });
});
