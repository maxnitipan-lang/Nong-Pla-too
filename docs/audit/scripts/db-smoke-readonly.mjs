// After a dependency update (drizzle-orm, mysql2): read the real database READ-ONLY through the
// app's own functions and print counts only (no content). No AI call, no writes.
import { blocked } from "./readonly-db.mjs";
const root = new URL("../../../", import.meta.url);
const db = await import(new URL("server/db.js", root).href);
const learning = await import(new URL("server/chatLearning.js", root).href);
const out = [];
const t = Date.now();
const buildings = await db.getCampusBuildings();
out.push(`buildings: ${buildings.length}`);
const news = await db.getCampusNews();
out.push(`news: ${news.length}`);
const settings = await db.getCampusSettings();
out.push(`settings keys: ${Object.keys(settings ?? {}).length}`);
const approved = await learning.approvedAnswerTexts(5);
out.push(`approved answers read: ${approved.length}`);
out.push(`writes refused by the read-only guard: ${blocked.length}${blocked.length ? " (" + [...new Set(blocked)].join(" | ") + ")" : ""}`);
out.push(`time: ${Date.now() - t} ms`);
console.log(out.join("\n"));
process.exit(0);
