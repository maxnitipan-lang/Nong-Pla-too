// Import this FIRST in an audit script to use the real database READ-ONLY:
// every statement that is not SELECT / SHOW / WITH is refused before it reaches the server,
// so test questions are never written into production tables (chat_learned, ai_answer_cache, …).
import { createRequire } from "node:module";
const root = new URL("../../../", import.meta.url);
await import(new URL("node_modules/dotenv/config.js", root).href);
const require = createRequire(new URL("node_modules/drizzle-orm/package.json", root));
const mysql = require("mysql2/promise");
export const blocked = [];
const READ = /^\s*(\(?\s*select|show|with|explain)\b/i;
for (const proto of [mysql.PromisePool.prototype, mysql.PromiseConnection.prototype, mysql.PromisePoolConnection?.prototype].filter(Boolean)) {
  for (const name of ["query", "execute"]) {
    const original = proto[name];
    if (!original || original.__readonly) continue;
    const guarded = function (sql, ...rest) {
      const text = typeof sql === "string" ? sql : sql?.sql ?? "";
      if (!READ.test(text)) {
        blocked.push(text.replace(/\s+/g, " ").slice(0, 60));
        return Promise.reject(new Error("audit: database is read-only in this test"));
      }
      return original.call(this, sql, ...rest);
    };
    guarded.__readonly = true;
    proto[name] = guarded;
  }
}
