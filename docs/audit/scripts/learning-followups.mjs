// Read-only: short AI-approved questions that only make sense after an earlier question
// (no subject of their own), which visitors may now receive as a ready answer.
await import("./readonly-db.mjs");
const root = new URL("../../../", import.meta.url);
const { getDb } = await import(new URL("server/db.js", root).href);
const { sql } = await import(new URL("node_modules/drizzle-orm/index.js", root).href);
const db = await getDb();
const r = await db.execute(sql`SELECT question, LEFT(answer, 90) a FROM chat_learned WHERE status = 'approved' AND approvedBy = 'ai'
  AND CHAR_LENGTH(question) <= 22 AND (question LIKE 'จบแล้ว%' OR question LIKE 'ต้อง%' OR question LIKE 'รับกี่%' OR question LIKE 'กี่%' OR question LIKE 'เรียนกี่%' OR question LIKE 'ชั้นไหน%' OR question LIKE 'ไปยังไง%' OR question LIKE 'เรียนอะไร%' OR question LIKE 'ใช้อะไร%' OR question LIKE 'มีไหม%') LIMIT 15`);
for (const row of (Array.isArray(r) ? r[0] : r)) console.log(`${row.question} → ${String(row.a).replace(/\s+/g, " ")}`);
process.exit(0);
