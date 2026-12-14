# MtaaMove — Urban Flood Detection, Early Warning & Mobility Assistance

MtaaMove is a hackathon prototype of a flood early-warning platform for road users in the **Nairobi Metropolitan Area**.
Water-level stations report to a central platform that classifies flood risk, raises **Level 1 (rising water)** and
**Level 2 (critical flood)** alerts, notifies opted-in subscribers over **WhatsApp**, answers chatbot questions and
proposes **hazard-checked alternative routes**.

Everything runs **without physical electronics**: a virtual ESP32 network simulates the stations and talks to the
backend through the same HTTP endpoint real hardware will use.

> **Important honesty notes**
> - All ten stations (`NBI-001`…`NBI-010`) are **illustrative simulated locations**, not installed sensors and not verified flood hotspots.
> - All thresholds are **illustrative demo values**, editable per station. Real values need a site engineering assessment.
> - Hazard zones are **estimated buffers** around stations, not mapped flood extents.
> - The **Google Maps** and **WhatsApp Cloud API** adapters are implemented against the documented APIs but were **not tested against the live services** (no credentials were available). Without credentials the app uses a working offline routing provider, OpenStreetMap tiles and an in-app WhatsApp simulator.
> - The simulated hydrology is deliberately simple and **demo-accelerated**; it is not a calibrated flood model.

---

## 1. Quick start

Requirements: **Node.js 22.13 or newer** (uses Node's built-in SQLite — no database server, no native builds). Internet access in the browser for map tiles.

```bash
npm install
cp .env.example .env.local      # optional — sensible defaults are built in
npm run dev                      # http://localhost:3000
```

Sign in with a demo account (simulation mode only):

| Role | Email | Password | Can |
|---|---|---|---|
| Admin | `admin@mtaamove.local` | `mtaamove-admin` | everything, incl. thresholds, sensor keys, settings, deleting subscribers |
| Operator | `operator@mtaamove.local` | `mtaamove-operator` | run simulations & demo, chatbot simulator, manage subscribers |
| Viewer | `viewer@mtaamove.local` | `mtaamove-viewer` | read-only; subscriber numbers masked |

The database (`data/mtaamove.db`) is created and seeded on first start. When the dashboard first connects, the
virtual sensor network auto-starts in normal weather (`SIM_AUTOSTART=true`).

Production-style run: `npm run build && npm start` (set `SESSION_SECRET`; session cookies are `Secure` in production, which browsers accept on `localhost` — if judges open the app from another machine over plain HTTP, set `INSECURE_COOKIES=true` or serve over HTTPS). Reset all data: stop the server, `npm run db:reset`.

## 2. Five-minute demo for judges — "Nairobi Heavy Rainfall Simulation"

1. Sign in as **operator** or **admin**. Open three tabs: **Simulation centre**, **Live map**, **WhatsApp simulator**.
2. In **Simulation centre**, pick speed **2×** and press **▶ Run demo**. Stages advance on real engine state:
   1. **Normal conditions** — all stations green, no alerts.
   2. **Rainfall begins** — heavy rain (~60 mm/h); levels rise, charts update live.
   3. **Rising water warning** — `NBI-001` (Uhuru Hwy South Culvert) raises a **Level 1** alert; subscribers whose areas include *Upper Hill / Nyayo* (Wanjiku, Mwangi) receive a WhatsApp-style warning. Akinyi is unsubscribed and receives nothing.
   4. **Critical flooding** — `NBI-001` crosses 50 cm → **Level 2**; the red banner appears, the road section and hazard zone turn red on the map.
   5. **Route assistance** — a simulated motorist (`+254700000101`) asks the chatbot for a route *Kenyatta Avenue → South C, driving*. Candidates through the critical zone are rejected; verified alternatives are returned with Google Maps links. Watch it in the WhatsApp simulator.
   6. **Recovery** — rain stops, water recedes, the station returns to green and a **recovery** message goes to everyone who was alerted.
3. Total run time is about 4–5 minutes at 2×. Press **Run demo** again to repeat (it clears previous simulated data; subscribers are kept).

Things to try by hand:
- **WhatsApp simulator**: type `Hi`, `3` (route flow), `check Nyayo`, `route from Westlands to Kenyatta Avenue by car`, share a location 📍, `4` → subscribe (requires explicit `YES`), `STOP`.
- **Route planner**: compare driving vs walking (walking uses wider, more conservative buffers).
- **Simulation centre**: per-device *Surge*, *Blocked drain*, *Sensor error*, *Packet loss*, *Disconnect* — a silent or faulty station becomes **offline/unknown**, never "normal", and active flood alerts stay active.
- **Settings → Failure injection**: make a share of WhatsApp deliveries fail; failures are recorded and shown on the Alerts page.
- **Analytics**: filters, water-level history, alert/delivery statistics, detection-to-notification time, CSV exports (each row labelled `SIMULATED`/`MEASURED`).

Headless check of the whole scenario (server must be running): `npm run demo:e2e`.

## 3. Architecture

```mermaid
flowchart LR
  subgraph Field["Field layer (virtual today, ESP32 later)"]
    V["Virtual ESP32 network<br/>src/simulator/virtual-network.mjs<br/>ultrasonic level · rainfall · battery · radio"]
    E["Physical ESP32 station<br/>(future)"]
  end
  subgraph Server["Next.js server (Node 22)"]
    I["POST /api/v1/readings<br/>auth · validation · dedupe · timestamp checks"]
    C["Flood detection engine<br/>moving average · rate of rise · hysteresis<br/>fault & stale detection"]
    A["Alert manager<br/>incidents · dedupe · cooldown · recovery"]
    T["Subscriber targeting<br/>consent · areas · preferences"]
    M["Messaging adapters<br/>Simulator | WhatsApp Cloud API"]
    B["Chatbot engine<br/>(shared by simulator & webhook)"]
    R["Hazard-aware routing<br/>Google Routes | offline graph → hazard check → ranking"]
    S[("SQLite via node:sqlite<br/>repository layer")]
    X["SSE /api/stream"]
    W["/api/webhooks/whatsapp"]
  end
  D["Dashboard (React, Tailwind, Recharts, Leaflet / Google Maps)"]
  U["WhatsApp users"]

  V -- HTTP JSON --> I
  E -. same endpoint .-> I
  I --> S --> C --> A --> T --> M
  M -- simulator --> D
  M -. Cloud API .-> U
  U -. webhook .-> W --> B
  D -- WhatsApp simulator --> B
  B --> R
  A --> X --> D
  R --> S
```

Text version:

```
 Virtual ESP32s ──HTTP──▶ /api/v1/readings ──▶ SQLite ──▶ Classifier ──▶ Alerts/Incidents ──▶ Targeting ──▶ Messaging adapter
 (future ESP32) ─┘           (auth, validate)                 │                                      ├─ Simulator (in-app)
                                                               └─▶ SSE ──▶ Dashboard                 └─ WhatsApp Cloud API
 WhatsApp webhook / in-app simulator ──▶ Chatbot engine ──▶ Geocoder + Routing provider ──▶ Hazard assessment ──▶ ranked routes
```

### Technology stack
- **Next.js 15 (App Router) + React 19 + TypeScript**, Tailwind CSS, Recharts, Leaflet/OpenStreetMap (Google Maps JS when a key is set).
- **SQLite via Node's built-in `node:sqlite`** behind a repository layer (`src/server/repo`). PostgreSQL + Prisma was the preferred option; Prisma's engine binaries could not be downloaded in the build environment, and the built-in driver keeps local setup to `npm install`. Moving to PostgreSQL means re-implementing `src/server/repo/*` only.
- **Server-Sent Events** for real-time updates (no page refreshes).
- **Vitest** for automated tests.

### Directory structure

```
src/
  app/
    (dash)/            dashboard pages: overview, map, sensors, alerts, analytics, routes, chat, simulator, subscribers, settings
    login/             sign-in page
    api/               REST endpoints (see API reference)
  components/          Shell, FloodMap (Leaflet + Google), SensorPanel, live SSE hooks, UI kit
  lib/                 shared types, geo maths, illustrative Nairobi data (areas, road graph, stations)
  server/
    db.ts, seed.ts     schema, migrations-on-start, seed data
    repo/              all SQL (repository layer) + analytics queries
    engine/            classifier (pure), service (alerts/incidents/watchdog), targeting, message texts
    chat/              chatbot engine (pure, dependency-injected) + transport glue
    messaging/         Simulator and WhatsApp Cloud API adapters
    routing/           offline graph provider (Yen k-shortest), Google adapters, hazard assessment, service
    ingest.ts          sensor ingestion pipeline
    sim-controller.ts  hosts the virtual network inside the server
    demo.ts            scripted end-to-end demonstration
  simulator/           virtual ESP32 network (plain ESM; used in-process and by the CLI)
scripts/               simulator CLI, e2e demo runner, db reset
tests/                 unit + integration tests
```

### Database entities
`users`, `areas` (monitoring regions; add rows to expand to other counties), `sensors` (nodes + runtime status), `sensor_configs`,
`readings`, `risk_changes` (every classification change), `incidents` (flood events), `alerts`, `alert_deliveries`,
`subscribers` (consent timestamp & method), `chat_sessions`, `chat_messages`, `route_requests`, `system_events`, `settings`.
All have timestamps, unique ids and indexes on the main query paths (see `src/server/db.ts`).

## 4. Flood detection logic

Per station, on every reading (`src/server/engine/classifier.ts`):

| Rule | Default (illustrative) |
|---|---|
| Moving average of last *N* valid readings | N = 4 |
| Rate of rise: least-squares slope over the last 60 s | cm/min |
| **Level 2 / CRITICAL**: average ≥ critical threshold | e.g. 50 cm at NBI-001 |
| **Level 1 / WARNING**: average ≥ warning threshold, *or* rate ≥ rate trigger while average ≥ 50 % of warning | e.g. 30 cm, 6 cm/min |
| Hysteresis: stay critical until avg < critical − margin; stay warning until avg < warning − margin **and** water no longer rising | margin 3 cm |
| **FAULT**: ≥ 3 of last 5 readings invalid (negative, above reference height, device error) | |
| **STALE**: no data for longer than the stale timeout (watchdog every 5 s) | 30 s |
| Alert dedupe: one active alert per station & level; **cooldown** prevents re-broadcast of the same level | 600 s |

A disconnected or faulty station is **never** classified as normal; existing flood alerts stay active while data is
unavailable, and routes through such areas are flagged "conditions unknown". Every state change is stored in `risk_changes`.

> At simulation speeds above 1× the virtual hydrology runs faster than wall-clock time, so measured rates of rise are proportionally higher. The demo is tuned for 2×.

## 5. Hazard-aware routing

1. Geocode origin/destination (Google Geocoding when configured; otherwise an offline gazetteer of Nairobi places; `lat,lng` always works).
2. Get candidate routes **with alternatives**: Google Routes API (`computeAlternativeRoutes`, traffic-aware for driving) or the offline provider (Yen's k-shortest paths over an illustrative road graph).
3. For each polyline, test intersection with **hazard zones** (circle buffers around non-normal stations; walking uses the larger pedestrian buffer).
4. **Reject** any route through a CRITICAL zone; add risk for WARNING (+40) and unknown/stale/fault zones (+25).
5. Rank remaining routes by risk, then time, then distance. Only routes that passed get a Google Maps navigation link.
6. If the provider returns nothing, nothing is invented; if all routes are rejected, the user is told **no verified safe route** is available. No route is ever described as safe or guaranteed.

## 6. Running the sensor simulator

- **In-app** (default): Simulation centre → start/stop all or individual devices, scenarios (normal, moderate rain, heavy rain, rapid flooding, sudden accumulation, recession, sensor failure), speed, manual ±5 cm, growth rate, rainfall override, surge, blocked drainage, fluctuating readings, sensor errors, packet loss, disconnect/reconnect, reset levels, reset environment.
- **Standalone CLI** (proves the simulator is decoupled from the server):
  ```bash
  # stop the in-app network first (Simulation centre → Stop all), then:
  npm run simulator -- --scenario heavy_rain --speed 2
  npm run simulator -- --only NBI-001,NBI-004 --scenario sudden_accumulation --url http://127.0.0.1:3000
  ```
  The CLI needs the same `SENSOR_KEY_SECRET` as the server.

## 7. Configuration

All configuration is via environment variables — see `.env.example`. Key settings:

| Variable | Purpose |
|---|---|
| `SYSTEM_MODE` | `simulation` (default) or `live`. Live mode rejects simulated readings, disables simulator/demo and requires secrets. |
| `SESSION_SECRET` | Signs dashboard session cookies. |
| `SENSOR_KEY_SECRET` | Derives virtual sensor API keys (HMAC). |
| `DATABASE_PATH` | SQLite file location. |
| `GOOGLE_MAPS_SERVER_KEY` | Routes API + Geocoding (server only). |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | Maps JavaScript API basemap (browser key, restrict by referrer). |
| `WHATSAPP_MODE` | `simulator` (default) or `cloud`. |
| `WHATSAPP_*` | Cloud API token, phone number id, webhook verify token, app secret, template names. |

### Configure Google Maps
1. In Google Cloud, enable **Routes API**, **Geocoding API** and **Maps JavaScript API**; enable billing.
2. Create a **server key** restricted to Routes + Geocoding (and your server IP) → `GOOGLE_MAPS_SERVER_KEY`.
3. Create a **browser key** restricted to Maps JavaScript API and your site's HTTP referrers → `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`.
4. Restart. Settings shows both as configured; route results say "Google Routes API". If Google fails, the user is told routing is unavailable — the app does not silently fall back.

### Connect real WhatsApp (Meta Cloud API)

The app talks to Meta's official WhatsApp Cloud API. This integration is covered by automated tests against a mocked
Meta API, but it has **not yet been run against Meta's live service** — the first real run is step 6 below.

**1. Create the Meta side** (developers.facebook.com → My Apps → Create app → Business → add the **WhatsApp** product)
- On **WhatsApp → API Setup** note the **Phone number ID**. Meta gives you a free test number; you can add your own business number later (a number cannot be on the normal WhatsApp app and the Cloud API at the same time).
- Under **To**, add your own phone as a **test recipient** and confirm the code. While the app is in development mode, only these verified numbers can receive messages.
- Create a permanent token: Meta Business Settings → **System users** → add an admin system user → **Generate token** for your app with `whatsapp_business_messaging` and `whatsapp_business_management`. (The temporary token on API Setup expires after 24 hours — fine for a first test only.)
- Copy the **App secret** from App settings → Basic.

**2. Fill in `.env.local`** (copy `.env.example`; never commit or share this file)
```
WHATSAPP_MODE=cloud
WHATSAPP_TOKEN=<system-user token>
WHATSAPP_PHONE_NUMBER_ID=<phone number ID>
WHATSAPP_APP_SECRET=<app secret>
WHATSAPP_VERIFY_TOKEN=<any long random text you invent>
```
Restart `npm run dev` after editing it.

**3. Check the connection.** Sign in as admin → **Settings → WhatsApp Cloud API → Check connection**, then **Send test message** to your verified number (it sends Meta's sample `hello_world` template).

**4. Give Meta a public HTTPS address.** In a second terminal run `npm run tunnel` (Cloudflare quick tunnel; no account needed). Copy the `https://….trycloudflare.com` address it prints. Open `https://<that address>/api/health` in a browser once so the route is compiled. (ngrok works too: `ngrok http 3000`.) Quick-tunnel addresses change every time you restart the tunnel, so update Meta when they do.

**5. Register the webhook.** In the Meta app: WhatsApp → **Configuration → Webhook → Edit**. Callback URL `https://<address>/api/webhooks/whatsapp`, Verify token = your `WHATSAPP_VERIFY_TOKEN`. Click **Verify and save**, then under **Webhook fields** subscribe to **messages**. The Settings event log shows "Meta verified the WhatsApp webhook".

**6. Try it from your phone.** Message the business number: `Hi` → menu; `4` → pick areas → `YES` to subscribe; `3` → route flow; share your location. Then run the demo (Simulation centre → Run demo) and the Level 1 / Level 2 / recovery alerts for your areas arrive on your phone. Delivery and read receipts appear on the Alerts page and the WhatsApp page.

**The 24-hour rule.** Meta lets a business send normal text only within 24 hours of the person's last message. MtaaMove tracks this per subscriber: inside the window alerts are sent as full text (great for demos — just say `Hi` first); outside it they need **approved templates**. Create three **Utility** templates in WhatsApp Manager, for example:

| Env variable | Suggested template body (3 variables: station, road, level) |
|---|---|
| `WHATSAPP_TEMPLATE_WARNING` | MtaaMove WARNING: water levels are rising near {{1}} ({{2}}), now {{3}} cm. Flooding may develop. Move away to higher ground and avoid this road section. Reply 3 for an alternative route. |
| `WHATSAPP_TEMPLATE_CRITICAL` | MtaaMove CRITICAL ALERT: dangerous water levels near {{1}} ({{2}}), now {{3}} cm. Avoid this road section. Do not drive or walk through floodwater. Reply 3 for an alternative route. |
| `WHATSAPP_TEMPLATE_RECOVERY` | MtaaMove UPDATE: water levels near {{1}} ({{2}}) have fallen to {{3}} cm and the flood alert has been lifted. Roads may still be damaged, so proceed with care. |

Set each variable to the template's name and `WHATSAPP_TEMPLATE_LANGUAGE` to its language code (e.g. `en` or `en_US`). If you create templates with named variables (`{{station}}` …), set `WHATSAPP_TEMPLATE_PARAMS=named:station,road,level`.

**Safety rules that stay on in real mode:** only subscribers who replied `YES` (or were registered with confirmed consent) receive alerts; `STOP` unsubscribes; the seeded demo subscribers have fictitious numbers and are always **skipped** (recorded as SKIPPED), never sent to WhatsApp; messages typed on the in-app WhatsApp page still go only to the simulator. While `SYSTEM_MODE=simulation`, text alerts carry the "[SIMULATION …]" label.

**Troubleshooting:** "invalid signature" in the event log → wrong `WHATSAPP_APP_SECRET`; verification fails → verify token mismatch or the tunnel address changed; error 131030 → recipient not added as a test number; error 131047 / "re-engagement" → outside the 24-hour window without a template; 190 → token expired.

## 8. Replacing virtual sensors with physical ESP32 devices

1. **Hardware per station**: ESP32 + waterproof ultrasonic sensor (e.g. JSN-SR04T / A02YYUW) mounted at a surveyed **reference height** above the channel/road bed, optional tipping-bucket rain gauge, solar + battery, GSM/LTE modem or Wi-Fi.
2. **Register the station**: add a row (via SQL or a future admin form) to `sensors` + `sensor_configs` with `is_virtual = 0`, its coordinates, area, reference height and thresholds from the site assessment.
3. **Provision a key**: Sensors → Configure → *Rotate API key*; flash the key to the device (shown once; only its hash is stored).
4. **Firmware loop** every `measurement_interval_s`:
   `level_cm = reference_height_cm − measured_distance_cm` (median of several pings), then
   ```http
   POST /api/v1/readings
   Authorization: Bearer <station key>
   Content-Type: application/json

   {"sensor_id":"NBI-011","timestamp":"2026-12-12T13:20:44Z","water_level_cm":42.5,"rainfall_mm":8.2,
    "flow_rate":null,"battery_level":92,"connectivity":"online","simulation_mode":false,"message_id":"NBI-011-000123"}
   ```
   Use NTP for timestamps, a monotonic `message_id` (retries are deduplicated), and store-and-forward when offline (the virtual device shows the pattern).
5. Set `SYSTEM_MODE=live` so simulated readings are rejected. For MQTT, add a broker bridge that calls the same `ingestReading()` function used by the HTTP route.

## 9. API reference

All dashboard APIs require a session cookie (`POST /api/auth/login`) and enforce roles. State-changing requests from other origins are rejected. Sensitive endpoints are rate-limited.

| Method & path | Role | Description |
|---|---|---|
| `POST /api/v1/readings` | sensor key (Bearer) | Ingest a reading. 202 accepted · 400 invalid payload · 401 bad key · 409 duplicate · 422 timestamp/mode violation · 429 rate limited |
| `GET /api/v1/sensors/registry` | public (simulation mode only) | Device list for the standalone simulator (no keys) |
| `GET /api/health` | public | Liveness + mode |
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` | — | Session management |
| `GET /api/stream` | viewer | Server-Sent Events: `reading`, `state`, `alert`, `delivery`, `chat`, `sim`, `demo`, `sensor`, `event` |
| `GET /api/overview` | viewer | KPIs, sensors, hazard zones (driving & walking), active alerts, events |
| `GET /api/sensors` · `GET /api/sensors/:id` | viewer | Stations with thresholds and runtime state |
| `PATCH /api/sensors/:id` | admin | Update name, interval, reference height, thresholds (re-classifies immediately) |
| `GET /api/sensors/:id/history?minutes=` | viewer | Reading history |
| `POST /api/sensors/:id/rotate-key[?reset=virtual]` | admin | New device key (shown once) / restore virtual key |
| `GET /api/alerts?status=&level=&sensor=&area=&from=&to=` · `GET /api/alerts/:id` | viewer | Alerts with delivery counts / delivery records |
| `GET /api/analytics?from=&to=&area=&sensor=&severity=` | viewer | Aggregates and series |
| `GET /api/export?type=readings\|alerts\|deliveries&…` | viewer | CSV download (`data_origin` column; masked numbers) |
| `POST /api/routes` `{origin,destination,mode}` · `GET /api/routes` | viewer | Hazard-aware route plan / recent requests |
| `GET/POST /api/subscribers` · `PATCH/DELETE /api/subscribers/:id` | viewer / operator / admin | Subscriber management (consent required to activate) |
| `POST /api/chat/simulate` `{phone,text?,location?}` · `GET /api/chat/simulate` · `GET /api/chat/messages?phone=` | operator / viewer | WhatsApp simulator (same engine as the webhook) |
| `GET/POST /api/sim` `{action,…}` | viewer / operator | Virtual network status & control |
| `GET/POST /api/demo` `{action:"start"\|"stop",speed}` | viewer / operator | Scripted demonstration |
| `GET/PATCH /api/settings` | viewer / admin | Integration status, failure injection, users, event log |
| `GET/POST /api/webhooks/whatsapp` | Meta (verify token / `X-Hub-Signature-256`) | WhatsApp Cloud API webhook |

## 10. Tests

```bash
npm test          # 47 tests: classifier, alert lifecycle on a temp DB, subscriber targeting, chatbot flows, route hazard checks
npm run demo:e2e  # full Nairobi heavy-rainfall scenario against a running server
```

Covered: WhatsApp webhook verification, signature checks, inbound replies via a mocked Graph API, 24-hour-window text vs template alerts, demo-number skipping and delivery receipts; normal levels; rising detection; critical threshold; rapid (rate-of-rise) increases; recession with hysteresis;
disconnection → STALE with alerts kept active; invalid readings → FAULT; duplicate messages and duplicate alerts;
sensor authentication and timestamp/mode validation; subscriber filtering (consent, areas, preferences, recovery recipients);
chatbot menu, consent-based subscribe/STOP, nearby check, guided and one-shot route requests; route rejection through
critical zones; "no verified safe route"; walking buffers; k-shortest paths; polyline encoding.

## 11. Security measures
Server-only secrets (no keys in client bundles except the referrer-restricted browser map key) · scrypt password hashing ·
HMAC-signed, HttpOnly, SameSite session cookies · role-based access (admin / operator / viewer) on every API ·
same-origin check on state-changing requests · per-station API keys (hashed) · zod validation on all inputs ·
rate limiting (login, ingestion, chat, webhook, exports) · WhatsApp webhook signature verification and message-id dedupe ·
duplicate reading protection (unique sensor + message id) · simulation/live separation enforced at ingestion ·
subscriber numbers masked for viewers and in exports · CSV formula-injection guard · security headers · system event log.

## 12. Known limitations & next steps
- **External integrations**: run the WhatsApp integration against Meta's live service (steps above) and exercise the Google adapters with a real key.
- **Data store**: move to PostgreSQL (+ PostGIS for real road segments and flood polygons); in-memory rate limiting and SSE bus should move to Redis for multi-instance deployments.
- **Hazard geometry**: replace circular buffers with surveyed road segments and modelled/observed flood extents; integrate rainfall nowcasts (e.g. Kenya Meteorological Department) and crowd-sourced reports.
- **Thresholds & siting**: choose station sites with Nairobi City County, KURA/KeNHA and NDMU using historical flood records; derive thresholds from road geometry and drainage capacity.
- **Routing**: the offline graph is a coarse illustration; with Google enabled, consider route modifiers/waypoints to steer around zones when all alternatives are rejected.
- **Hardware**: firmware with OTA updates, signed payloads (HMAC per message), MQTT over TLS, tamper and power monitoring.
- **Product**: Swahili and Sheng message variants, SMS/USSD fallback for feature phones, public status page, operator acknowledgement workflow.
