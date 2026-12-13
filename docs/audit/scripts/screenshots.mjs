// Screenshots of every kiosk and phone screen (local server, no database).
// Usage: node screenshots.mjs <base-url> <out-dir> <puppeteer-core path>
const [base, out, ppPath] = process.argv.slice(2);
const puppeteer = (await import(new URL(`file:///${ppPath.replace(/\\/g, "/")}/lib/esm/puppeteer/puppeteer-core.js`).href)).default;
const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new", args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];
async function page(w, h, mobile = false) {
  const p = await browser.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  p.on("pageerror", (e) => log.push(`pageerror ${w}x${h}: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && log.push(`console ${w}x${h}: ${m.text().slice(0, 160)}`));
  return p;
}
const shot = async (p, name) => { await p.screenshot({ path: `${out}/${name}.webp`, type: "webp", quality: 70 }); console.log("saved", name); };
// Kiosk: everything lives inside a shadow root.
const k = (p, js) => p.evaluate(`(() => { const r = [...document.querySelectorAll('*')].find(e => e.shadowRoot)?.shadowRoot; ${js} })()`);
const kclick = (p, sel) => k(p, `const el = r.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; el.click(); return 'ok';`);

for (const [w, h, tag] of [[1180, 820, "ipad-land"], [1920, 1080, "tv"], [820, 1180, "ipad-port"]]) {
  const p = await page(w, h);
  await p.goto(`${base}/?idle=600`, { waitUntil: "networkidle2" });
  await wait(1500);
  await shot(p, `kiosk-${tag}-01-attract`);
  await kclick(p, "#attract"); await wait(1200);
  await shot(p, `kiosk-${tag}-02-home`);
  if (tag !== "ipad-land") { await p.close(); continue; }
  // Ask a ready-answer question (no AI key on this server).
  await k(p, `const q = r.querySelector('#question'); q.value = 'ห้องน้ำอยู่ไหน'; q.dispatchEvent(new Event('input', {bubbles:true})); r.querySelector('#send').click();`);
  await wait(2500); await shot(p, `kiosk-${tag}-03-chat-answer`);
  for (const v of ["departments", "news", "services", "map"]) {
    await kclick(p, `nav [data-view="${v}"]`); await wait(v === "map" ? 3500 : 1200);
    await shot(p, `kiosk-${tag}-04-${v}`);
  }
  // Map: search, pick first result, route.
  await k(p, `const s = r.querySelector('#search'); s.value = 'ห้องสมุด'; s.dispatchEvent(new Event('input', {bubbles:true}));`);
  await wait(800); await shot(p, `kiosk-${tag}-05-map-search`);
  await k(p, `r.querySelector('#results button, #results [data-id], #results li')?.click();`);
  await wait(2500); await shot(p, `kiosk-${tag}-06-map-place`);
  await k(p, `[...r.querySelectorAll('button')].find(b => /เส้นทาง|นำทาง|ไปที่นี่|go/i.test(b.textContent))?.click();`);
  await wait(3000); await shot(p, `kiosk-${tag}-07-map-route`);
  await kclick(p, `[data-mode="2"]`); await wait(2500); await shot(p, `kiosk-${tag}-08-map-2d`);
  await kclick(p, `nav [data-view="departments"]`); await wait(1000);
  await k(p, `r.querySelector('#departments button, section:not([hidden]) article button, section:not([hidden]) .dept, section:not([hidden]) [data-dept]')?.click();`);
  await wait(1500); await shot(p, `kiosk-${tag}-09-department-detail`);
  await p.close();
}

// Phone /app
for (const [w, h, tag] of [[390, 844, "phone"], [320, 640, "phone320"], [768, 1024, "tablet"]]) {
  const p = await page(w, h, w < 768);
  await p.goto(`${base}/app`, { waitUntil: "networkidle2" }); await wait(1500);
  await shot(p, `app-${tag}-01-home`);
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2)); await wait(500);
  await shot(p, `app-${tag}-02-home-middle`);
  if (tag !== "phone") { await p.close(); continue; }
  await p.evaluate(() => window.scrollTo(0, 0));
  for (const v of ["map", "news", "departments"]) {
    await p.evaluate((v) => document.querySelector(`.mobile-nav [data-view="${v}"]`)?.click(), v); await wait(v === "map" ? 3000 : 1200);
    await shot(p, `app-${tag}-03-${v}`);
  }
  await p.evaluate(() => document.querySelector(`.mobile-nav [data-view="map"]`)?.click()); await wait(2500);
  await p.evaluate(() => document.querySelector("[data-action=list-open]")?.click()); await wait(800);
  await shot(p, `app-${tag}-04-place-list`);
  await p.evaluate(() => document.querySelector("[data-action=select]")?.click()); await wait(1500);
  await shot(p, `app-${tag}-05-place-card`);
  await p.evaluate(() => document.querySelector("[data-action=route]")?.click()); await wait(2500);
  await shot(p, `app-${tag}-06-route`);
  await p.evaluate(() => document.querySelector("[data-action=map-mode][data-mode=\"3d\"]")?.click()); await wait(4000);
  await shot(p, `app-${tag}-07-map-3d`);
  await p.evaluate(() => document.querySelector(`.mobile-nav [data-view="home"]`)?.click()); await wait(800);
  await p.evaluate(() => document.querySelector(".floating-ai,[data-action=chat]")?.click()); await wait(1200);
  await shot(p, `app-${tag}-08-chat-open`);
  await p.evaluate(() => { const t = document.querySelector("textarea, input[type=text]"); if (t) { t.value = "ค่าเทอมเท่าไหร่"; t.dispatchEvent(new Event("input", { bubbles: true })); t.form?.requestSubmit?.(); } });
  await wait(2500); await shot(p, `app-${tag}-09-chat-answer`);
  await p.close();
}
const a = await page(1280, 800);
await a.goto(`${base}/admin`, { waitUntil: "networkidle2" }); await wait(1000);
await shot(a, "admin-01-login");
console.log("--- errors ---\n" + (log.join("\n") || "none"));
await browser.close();
