// Read-only look at the stored voice clips: how many, which voices, and the time to read one.
await import("./readonly-db.mjs");
const root = new URL("../../../", import.meta.url);
const { getDb } = await import(new URL("server/db.js", root).href);
const { sql } = await import(new URL("node_modules/drizzle-orm/index.js", root).href);
const db = await getDb();
const rows = (r) => (Array.isArray(r) ? r[0] : r);
console.log("clips by voice:", JSON.stringify(rows(await db.execute(sql`SELECT voice, COUNT(*) n, ROUND(AVG(LENGTH(wav))/1024) avgKB, MAX(createdAt) newest FROM tts_audio GROUP BY voice`))));
for (let i = 0; i < 3; i++) {
  const t = performance.now();
  const r = rows(await db.execute(sql`SELECT wav FROM tts_audio ORDER BY uses DESC LIMIT 1`));
  console.log(`read most-used clip: ${Math.round(performance.now() - t)} ms, ${Math.round(String(r[0]?.wav ?? "").length / 1024)} KB base64`);
}
process.exit(0);
