// Rate-limit spoofing test (local only). Usage: node rate-limit-test.mjs http://localhost:3301
// Sends 70 ready-answer questions ("สวัสดี", no AI call) in one minute, each with a different
// forged X-Forwarded-For, then 70 with no header. The limit is 60 per minute per IP.
const base = process.argv[2];
async function burst(label, headerFor) {
  const codes = {};
  for (let i = 0; i < 70; i++) {
    const res = await fetch(`${base}/api/chat/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headerFor(i) },
      body: JSON.stringify({ messages: [{ role: "user", content: "สวัสดี" }] }),
    });
    await res.arrayBuffer();
    codes[res.status] = (codes[res.status] ?? 0) + 1;
  }
  console.log(`${base} ${label}: ${JSON.stringify(codes)}`);
}
// Render's proxy appends the real client IP as the LAST entry; an attacker controls the entries before it.
// Simulate that: forged first entry (new every request), then the same "real" IP appended by the proxy.
const real = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
await burst(`forged first entry + proxy-appended real IP ${real}`, i => ({ "X-Forwarded-For": `10.9.${i}.1, ${real}` }));
// Body size: a 1 MB and a 10 MB JSON body.
for (const mb of [1, 10]) {
  const t = performance.now();
  const res = await fetch(`${base}/api/chat/ask`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "x".repeat(mb * 1024 * 1024) }] }) });
  const text = await res.text();
  console.log(`${base} body ${mb} MB: HTTP ${res.status} in ${Math.round(performance.now() - t)} ms — ${text.slice(0, 120)}`);
}
