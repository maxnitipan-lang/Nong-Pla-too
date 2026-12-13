// System prompt size with and without PROMPT_TRIM, for typical questions. No Gemini call
// (fetch is stubbed). Usage: node prompt-trim-compare.mjs [nodb|readonly-db]  (runs itself twice: trim off / on)
// Tokens are estimated with the ratio Gemini reported for this prompt (33,905 chars = 13,532 tokens).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const mode = process.argv[2] ?? "nodb";
const QUESTIONS = [
  ["สาขา", "อธิบายความต่างของสาขาไอทีกับเทคนิคคอมพิวเตอร์ให้ฟังหน่อย"],
  ["สถานที่", "ห้องพักครูภาษาอังกฤษอยู่ตรงไหนครับ ช่วยบอกทีครับ"],
  ["รับสมัคร", "รอบโควตาปี 2570 ต้องใช้เอกสารอะไรบ้าง"],
  ["ข่าว", "อยากรู้ว่าเดือนนี้มีกิจกรรมอะไรที่วิทยาลัยบ้าง"],
  ["ทั่วไป", "วิสัยทัศน์ของวิทยาลัยคืออะไรครับ ขอแบบละเอียด"],
  ["คุยเล่น", "วันนี้รู้สึกเหนื่อยจัง"],
  ["ต่อเนื่อง", ["มีสาขาบัญชีไหม", "จบแล้วทำงานอะไร"]],
];
if (process.argv[3] === "child") {
  const root = new URL("../../../", import.meta.url);
  if (mode === "readonly-db") await import("./readonly-db.mjs");
  else { process.env.DATABASE_URL = ""; await import(new URL("node_modules/dotenv/config.js", root).href); process.env.DATABASE_URL = ""; }
  const captured = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("chat/completions")) {
      captured.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "ทดสอบครับ" } }] }), { status: 200 });
    }
    return realFetch(url, init);
  };
  const { askCampusChat } = await import(new URL("server/chat.js", root).href);
  const out = {};
  for (const [label, q] of QUESTIONS) {
    captured.length = 0;
    const turns = (Array.isArray(q) ? q : [q]).flatMap((c, i, all) => [{ role: "user", content: c }, ...(i < all.length - 1 ? [{ role: "assistant", content: "มีครับ" }] : [])]);
    await askCampusChat(turns, { spoken: true, atKiosk: true });
    const sys = captured[0]?.messages?.find(m => m.role === "system")?.content ?? "";
    out[label] = sys.length;
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}
const self = fileURLToPath(import.meta.url);
const run = trim => JSON.parse(execFileSync(process.execPath, [self, mode, "child"], { env: { ...process.env, PROMPT_TRIM: trim }, encoding: "utf8" }).trim().split("\n").at(-1));
const off = run("0");
const on = run("1");
const ratio = 13532 / 33905;
console.log(`mode=${mode} · est. tokens of the system prompt (spoken, kiosk)`);
console.log("topic        trim off   trim on   saved");
for (const [label] of QUESTIONS) {
  const a = Math.round(off[label] * ratio), b = Math.round(on[label] * ratio);
  console.log(`${label.padEnd(10)} ${String(a).padStart(9)} ${String(b).padStart(9)} ${String(Math.round((1 - b / a) * 100)).padStart(6)}%`);
}
