// Live check after the phase 2 deploy: answer source, Server-Timing, start of the reply.
const URL_ = "https://nong-pla-too.onrender.com/api/chat/ask";
const cases = [
  ["FAQ 1/3", ["วิทยาลัยอยู่ที่ไหน"]],
  ["FAQ 2/3", ["วิทยาลัยอยู่ที่ไหน"]],
  ["FAQ 3/3", ["วิทยาลัยอยู่ที่ไหน"]],
  ["AI ทั่วไป", ["วันนี้รู้สึกเหนื่อยจัง"]],
  ["AI สาขา", ["อธิบายความต่างของสาขาไอทีกับเทคนิคคอมพิวเตอร์ให้ฟังหน่อย"]],
  ["AI รับสมัคร", ["รอบโควตาปี 2570 ต้องใช้เอกสารอะไรบ้าง"]],
  ["AI ต่อเนื่อง", ["มีสาขาบัญชีไหม", "จบแล้วทำงานอะไร"]],
  ["AI สถานที่", ["ห้องพักครูภาษาอังกฤษอยู่ตรงไหนครับ ช่วยบอกทีครับ"]],
];
for (const [label, qs] of cases) {
  const messages = qs.flatMap((c, i) => [{ role: "user", content: c }, ...(i < qs.length - 1 ? [{ role: "assistant", content: "มีครับ สาขาวิชาการบัญชี" }] : [])]);
  const t = Date.now();
  const res = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages }) });
  const ms = Date.now() - t;
  const body = await res.json().catch(() => ({}));
  const r = body.result?.data ?? body;
  const text = String(r.reply ?? r.content ?? r.text ?? r.message ?? JSON.stringify(r)).replace(/\s+/g, " ").slice(0, 110);
  console.log(`${label} "${qs.at(-1)}" → HTTP ${res.status} · ${r.source ?? "?"} · client ${ms} ms\n  Server-Timing: ${res.headers.get("server-timing")}\n  ${text}`);
}
