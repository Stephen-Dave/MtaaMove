#!/usr/bin/env node
// Deletes the local SQLite database. It is recreated and re-seeded on the next server start.
import fs from "node:fs";
import path from "node:path";
const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "mtaamove.db");
for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) { fs.rmSync(f); console.log(`removed ${f}`); }
console.log("Database reset. Start the app to re-create and seed it.");
