// Read-only counts from the learned-question table: who approved what, and how many were disputed.
await import("./readonly-db.mjs");
const root = new URL("../../../", import.meta.url);
const { getDb } = await import(new URL("server/db.js", root).href);
const { sql } = await import(new URL("node_modules/drizzle-orm/index.js", root).href);
const db = await getDb();
const rows = (r) => (Array.isArray(r) ? r[0] : r);
console.log("by status:", JSON.stringify(rows(await db.execute(sql`SELECT status, approvedBy, verified, COUNT(*) n, SUM(askCount) asks FROM chat_learned GROUP BY status, approvedBy, verified ORDER BY n DESC`))));
console.log("disputed:", JSON.stringify(rows(await db.execute(sql`SELECT COUNT(*) n FROM chat_learned WHERE disputes > 0`))));
console.log("by source:", JSON.stringify(rows(await db.execute(sql`SELECT lastSource, COUNT(*) n FROM chat_learned GROUP BY lastSource ORDER BY n DESC`))));
console.log("ai cache rows:", JSON.stringify(rows(await db.execute(sql`SELECT COUNT(*) n FROM ai_answer_cache`))));
process.exit(0);
