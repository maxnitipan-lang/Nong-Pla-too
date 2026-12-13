// SEC-3 check against a local server whose database is unreachable (start it with DATABASE_URL pointing at a closed port,
// e.g. mysql://nobody:x@127.0.0.1:1/none, and the test ADMIN_PASSWORD of nong-platoo-dev-nodb in .claude/launch.json).
// Calls every public query anonymously, then logs in as the local test admin and repeats.
// Prints only status codes and whether a database reason leaked; never prints the password.
import { readFileSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:3310";
const launch = JSON.parse(readFileSync(new URL("../../../.claude/launch.json", import.meta.url), "utf8"));
const pw = launch.configurations.find(c => c.name === "nong-platoo-dev-nodb").runtimeArgs.find(a => a.startsWith("ADMIN_PASSWORD=")).slice(15);
const { appRouter } = await import(new URL("../../../server/routers.js", import.meta.url).href);
const queries = Object.entries(appRouter._def.procedures).filter(([, p]) => p._def.type === "query").map(([k]) => k.replace(/\./g, "/"));
const leaks = /Access denied|ECONNREFUSED|connect|ฐานข้อมูล|Failed query|timed out|select /i;
async function sweep(label, cookie = "") {
  const rows = [];
  for (const q of queries) {
    const res = await fetch(`${base}/api/${q}`, { headers: cookie ? { cookie } : {} });
    const body = await res.json().catch(() => ({}));
    if (res.status >= 500) rows.push(`${q}: ${res.status} ${body?.error?.message?.slice(0, 70)}${leaks.test(body?.error?.message ?? "") ? "  <-- DB detail" : ""}`);
  }
  console.log(`== ${label}: ${queries.length} queries, ${rows.length} answered 5xx`); for (const r of rows) console.log("  " + r);
}
await sweep("anonymous");
const login = await fetch(`${base}/api/auth/adminLogin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "admin", password: pw }) });
const cookie = (login.headers.getSetCookie?.() ?? []).map(c => c.split(";")[0]).join("; ");
console.log(`admin login: HTTP ${login.status}, cookie ${cookie ? "set" : "missing"}, SameSite=${/samesite=(\w+)/i.exec((login.headers.getSetCookie?.() ?? [])[0] ?? "")?.[1]}`);
await sweep("admin", cookie);
const me = await fetch(`${base}/api/auth/me`, { headers: { cookie } }).then(r => r.json());
console.log("auth/me as admin:", me?.data?.role ?? JSON.stringify(me).slice(0, 80));
const out = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { cookie } });
const cleared = (out.headers.getSetCookie?.() ?? []).map(c => c.split(";")[0] + " " + (/max-age=-?\d+|expires=[^;]+/i.exec(c)?.[0] ?? "")).join(" | ");
console.log(`logout: HTTP ${out.status}, cookies: ${cleared.replace(/=[^ ;|]{8,}/g, "=<value>")}`);
const after = await fetch(`${base}/api/auth/me`).then(r => r.json());
console.log("auth/me without cookie:", JSON.stringify(after?.data ?? after).slice(0, 60));
process.exit(0);
