# MtaaMove — context for Claude Code

MtaaMove is a hackathon prototype: urban flood detection, early warning and mobility assistance for road users in the
Nairobi Metropolitan Area. Virtual ESP32 water-level stations post readings to the backend, which classifies flood risk,
raises Level 1 (rising water) / Level 2 (critical) alerts, notifies opted-in subscribers over WhatsApp, runs a chatbot,
and returns hazard-checked alternative routes. Full details: README.md.

## Stack and layout
- Next.js 15 (App Router) + React 19 + TypeScript, Tailwind, Recharts, Leaflet/OpenStreetMap. Node >= 22.13.
- SQLite via Node's built-in `node:sqlite` (`src/server/db.ts`); all SQL lives in `src/server/repo/`. Auto-seeded on first start.
- Real-time dashboard updates via Server-Sent Events (`/api/stream`, bus in `src/server/bus.ts`).
- Key server modules:
  - `src/server/ingest.ts` — sensor ingestion (`POST /api/v1/readings`, per-sensor Bearer keys)
  - `src/server/engine/` — classifier (pure), alert/incident service + stale-sensor watchdog, subscriber targeting, alert texts
  - `src/server/chat/engine.ts` — chatbot (pure, dependency-injected); `chat/processor.ts` — transport glue
  - `src/server/messaging/adapter.ts` — `SimulatorAdapter` (in-app) and `CloudApiAdapter` (Meta WhatsApp Cloud API)
  - `src/app/api/webhooks/whatsapp/route.ts` — Meta webhook (GET verify, POST with X-Hub-Signature-256 check)
  - `src/server/routing/` — offline graph provider, Google adapters, hazard assessment
  - `src/simulator/virtual-network.mjs` — virtual sensors (in-app or `npm run simulator`)
- Commands: `npm run dev`, `npm test` (Vitest, 39 tests), `npm run typecheck`, `npm run demo:e2e` (server must be running), `npm run db:reset`.
- Demo logins (simulation mode): admin@mtaamove.local / mtaamove-admin (also operator/viewer variants).

## Rules this project follows (keep them)
- Simulated data is always labelled simulated; sensor locations and thresholds are illustrative, not real installations.
- A silent or faulty sensor is never treated as normal/safe; active alerts stay active while data is missing.
- Never describe a route as "safe" or guaranteed — only "passed MtaaMove's flood checks". Never invent alternative routes.
- Only message subscribers who are ACTIVE with a recorded consent; STOP unsubscribes.
- Secrets live only in `.env.local` (never in code, commits or chat). Don't ask the user to paste tokens into the conversation.
- Don't claim an external integration works until it has actually been exercised.

## Current status
- Everything works end to end in simulation mode, including the scripted "Nairobi Heavy Rainfall Simulation" demo.
- WhatsApp Cloud API integration is implemented and covered by tests against a mocked Graph API (tests/whatsapp.test.ts):
  webhook verify + signature check, inbound replies, 24h-window text vs template alerts, demo numbers skipped,
  delivery/read receipts. It has NOT yet been run against Meta's live service. Setup steps: README "Connect real WhatsApp".
- Admin diagnostics: Settings → WhatsApp Cloud API (Check connection, Send test message) → POST /api/settings/whatsapp.
- Google Maps adapters are written but have never been run against Google.
