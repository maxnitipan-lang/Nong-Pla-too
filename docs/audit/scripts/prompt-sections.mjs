// Measures the AI system prompt section by section WITHOUT calling Gemini:
// fetch is replaced by a stub that records the request and returns a canned reply.
// Usage: node prompt-sections.mjs [nodb|readonly-db]
// Tokens are estimated with the ratio Gemini reported for this prompt (33,905 chars = 13,532 tokens).
const mode = process.argv[2] ?? "nodb";
const root = new URL("../../../", import.meta.url);
if (mode === "readonly-db") await import("./readonly-db.mjs");
else { process.env.DATABASE_URL = ""; await import(new URL("node_modules/dotenv/config.js", root).href); process.env.DATABASE_URL = ""; }
const captured = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("chat/completions")) {
    captured.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "ทดสอบครับ" }, finish_reason: "stop" }], usage: {} }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(url, init);
};
const { askCampusChat } = await import(new URL("server/chat.js", root).href);
const ratio = 13532 / 33905;
for (const q of ["อธิบายความต่างของสาขาไอทีกับเทคนิคคอมพิวเตอร์ให้ฟังหน่อย", "ถ้าอยากขอทุนการศึกษาต้องไปคุยกับครูท่านไหนดี"]) {
  captured.length = 0;
  await askCampusChat([{ role: "user", content: q }], { spoken: true, atKiosk: true });
  const sys = captured[0]?.messages?.find(m => m.role === "system")?.content ?? "";
  console.log(`\n### mode=${mode} question="${q}" chars=${sys.length} est tokens=${Math.round(sys.length * ratio)}`);
  for (const p of sys.split(/\n(?===)/)) {
    const name = (p.match(/^== (.+?) ==/)?.[1] ?? "หัวข้อแรก: บุคลิก ที่อยู่ ข้อมูลวิทยาลัย ผู้บริหาร").slice(0, 80);
    console.log(`${String(Math.round(p.length * ratio)).padStart(6)} tok ${String(p.length).padStart(6)} ch  ${name}`);
  }
}
process.exit(0);
