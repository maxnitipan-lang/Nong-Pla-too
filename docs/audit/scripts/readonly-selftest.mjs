// Proves the read-only guard: a SELECT works, an INSERT is refused.
const { blocked } = await import("./readonly-db.mjs");
const { getDb } = await import(new URL("../../../server/db.js", import.meta.url).href);
const { sql } = await import(new URL("../../../node_modules/drizzle-orm/index.js", import.meta.url).href);
const db = await getDb();
const rows = await db.execute(sql`SELECT 1 AS ok`);
console.log("SELECT:", JSON.stringify(rows[0]));
try { await db.execute(sql`INSERT INTO audit_never_created (x) VALUES (1)`); console.log("INSERT: NOT BLOCKED (bad)"); }
catch (e) { console.log("INSERT refused:", e.message, "| blocked list:", blocked.length); }
process.exit(0);
