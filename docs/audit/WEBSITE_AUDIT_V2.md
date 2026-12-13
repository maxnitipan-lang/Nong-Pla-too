# WEBSITE_AUDIT_V2 — น้องปลาทู Ontour V2 (ฉบับสมบูรณ์)

ตรวจเมื่อ 13 ธ.ค. 2569 · เว็บจริง https://nong-pla-too.onrender.com · โค้ด `main` = `team-v2` (commit `4ec3efa`)

**ยังไม่ได้แก้โค้ดหรือ deploy** · ทุกตัวเลขวัดจริงในรอบนี้และมีไฟล์ผลใน [results/](results/) · ข้อที่ยังวัดไม่ได้เขียนว่า "ยังไม่ได้วัด"

| รายงาน | เนื้อหา |
|---|---|
| [UX_UI_AUDIT.md](UX_UI_AUDIT.md) | ทุกหน้าของตู้และมือถือ พร้อมภาพ 35 ภาพ |
| [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) | cold start, Lighthouse, เสียง A–D, prompt, SEO |
| [AI_ACCURACY_REPORT.md](AI_ACCURACY_REPORT.md) | 64 คำถาม × 2 โหมด, ระบบการเรียนรู้ |
| [SECURITY_REPORT.md](SECURITY_REPORT.md) | rate limit, proxy, error, body, dependencies, PDPA |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | แผน 6 ระยะ + สถานะทุกประเด็น |

## สิ่งที่เปลี่ยนจากรายงานฉบับแรก

| เรื่อง | ฉบับแรก | ฉบับนี้ | เหตุผล |
|---|---|---|---|
| สาเหตุหลักที่ "AI ช้า" | เซิร์ฟเวอร์หลับเกือบตลอดเวลา (C1, Confirmed) | **C1 ลดเป็น Suspected** · สาเหตุที่ยืนยันได้คือ **เสียงพูด 4.4–7.7 วิ** | รอ 18 นาที 2 รอบ เซิร์ฟเวอร์ตอบ 0.23 / 0.70 วิ · หน้าเว็บที่เปิดอยู่ ping ทุก 10 นาที (`web/js/app.js:1514`) ซึ่งฉบับแรกไม่เห็น |
| ข้อเสนอ "ให้ตู้ ping เอง" | ข้อเสนออันดับ 1 | **ตัดออก** | มีอยู่แล้วในโค้ด |
| ความแม่นยำ AI | 46/50 | 58/64 (ไม่มี DB) · 56/64 (DB จริงอ่านอย่างเดียว) + 1 ข้อที่ regex ให้ผ่านแต่ผิด (A6 ม.6) | เพิ่มคำถามต่อเนื่อง/เปลี่ยนหัวข้อ/กำกวม และทดสอบกับ DB โดยไม่เขียนข้อมูล |
| การตรวจคำตอบด้วย Gemini ครั้งที่ 2 | เปลืองโควตา | เปลืองโควตา **และ AI อนุมัติคำตอบตัวเองไปแล้ว 343 ข้อ** (แอดมิน 17) ซึ่งใช้ตอบทุกคนก่อน FAQ | อ่าน DB แบบอ่านอย่างเดียว |
| S3 body 50 MB | Suspected | Confirmed | ทดสอบส่ง 10 MB แล้วเซิร์ฟเวอร์อ่านทั้งก้อนก่อนปฏิเสธ |
| ความปลอดภัย rate limit | Confirmed จากโค้ด | Confirmed ด้วยการทดสอบ + **พบเพิ่ม: หลบการล็อกรหัสแอดมินได้** + **Cloudflare อยู่หน้า Render** จึงต้องตรวจจำนวน proxy ก่อน deploy | |
| ความเร็วหน้าเว็บ | ยังไม่ได้วัด | Lighthouse เว็บจริง: ตู้ 83 / มือถือ 56 | |

## ช่องที่ฉบับแรกเว้นไว้

| ช่อง | ผล |
|---|---|
| **COLD_START_RESULT** | **ยังวัด cold start ไม่ได้** · 2 รอบที่รอ 18 นาที เซิร์ฟเวอร์ไม่หลับ (0.23 วิ, 0.70 วิ) · Render ระบุว่าการตื่น "takes about one minute" · วิธีวัดต่อ: รัน `scripts/cold-start.sh` ตอน 05:30 หรือดู Events ใน Render · [results/cold-start.txt](results/cold-start.txt) |
| **COLD_START_ROW** | GitHub Action รันห่างกัน 8–16 ชม. (จริง) แต่หน้าเว็บที่เปิดค้าง ping ทุก 10 นาที · ทดลอง 2 รอบไม่พบการหลับ → Suspected |
| **ROBOTS_ROW** | เว็บจริง `/robots.txt` และ `/sitemap.xml` = HTTP 404 (ตอบ JSON) · `/admin` มี `noindex` แล้ว · [results/live-checks.txt](results/live-checks.txt) |
| **PAGE_SPEED_SECTION** | ดู [PERFORMANCE_REPORT § 3](PERFORMANCE_REPORT.md#3-หน้าเว็บ-lighthouse--network) |

## Architecture (ยืนยันเพิ่ม)

เหมือนฉบับแรก ([../../WEBSITE_AUDIT.md](../../WEBSITE_AUDIT.md) ข้อ 1) และเพิ่ม:
- **Cloudflare อยู่หน้า Render** (`Server: cloudflare`, `CF-RAY …-BKK`) และบีบอัด Brotli ให้: `app.js` 89 → 26 KB, `app.css` 76 → 16.5 KB
- **เสียง:** มี 3 เส้นทาง: Gemini TTS / เสียงในเครื่อง (`engine: "device"`) / คลิปที่เก็บใน DB (`tts_audio` มี 322 คลิป ประมาณ 650 KB ต่อคลิป)
- **ระบบเรียนรู้:** คำถามใหม่ → บันทึก → ถาม Gemini ซ้ำ → ถ้าตรงกัน AI อนุมัติเอง → ใช้ตอบทุกคนก่อน FAQ

## ผลวัดสำคัญ (รวม)

| สิ่งที่วัด | ค่า | ไฟล์ |
|---|---|---|
| คำตอบ AI ทั้งรอบ (เว็บจริง, ผู้ใช้เห็น) | 1.75–2.13 วิ | ฉบับแรก |
| Gemini อย่างเดียว | ค่ากลาง 1.06–1.11 วิ | `results/ai-accuracy-*.json` |
| FAQ (เซิร์ฟเวอร์, มี DB) | ค่ากลาง 119 ms | เดียวกัน |
| เสียงเริ่มพูด (Gemini TTS) | ทั้งคำตอบ 7.7 วิ / ประโยคเดียว 4.4 วิ | `results/voice-timing.txt` |
| เสียงจากคลิปที่เก็บไว้ | 0.06 วิ (ครั้งแรก 0.64) | `results/tts-store-check.txt` |
| เสียงในเครื่อง (Windows) | เริ่มใน 0.05 วิ · iPad ยังไม่ได้วัด | วัดในเบราว์เซอร์ |
| System prompt | 11,700–14,000 token (อาคาร 35%) | `results/prompt-sections-*.txt` |
| Lighthouse ตู้ / มือถือ (เว็บจริง) | 83 / 56 · LCP 0.9 / 4.6 วิ · CLS ≈ 0 | `results/lighthouse/` |
| การตอบสนองต่อการกด (desktop) | ไม่มีครั้งไหนช้าเกิน 16 ms (5 ครั้ง) · iPad ยังไม่ได้วัด | — |
| Rate limit ด้วย header ปลอม | ก่อนแก้ 70/70 ผ่าน · หลังแก้ 60 ผ่าน + 10 ถูกจำกัด | `results/rate-limit-*.txt` |
| ล็อกรหัสแอดมิน | ก่อนแก้ ไม่ล็อกเลย · หลังแก้ ล็อกหลังผิด 10 ครั้ง | `results/login-brake.txt` |
| Dependencies | 59 ช่องโหว่ (critical 1, high 22) | `results/pnpm-audit-prod.*` |

## ปัญหาทั้งหมด เรียงตามความสำคัญ

ตารางเต็มพร้อมหลักฐาน สาเหตุ วิธีแก้ ไฟล์ ความเสี่ยง เกณฑ์ทดสอบ และวิธีย้อนกลับ อยู่ในรายงานย่อยแต่ละฉบับ ด้านล่างเป็นดัชนี

| ลำดับ | ปัญหา | ประเภท | ความสำคัญ | รายงาน | ระยะ |
|---|---|---|---|---|---|
| A6/A7 | AI บอกว่าสาขาที่ไม่ได้ระบุ "รับ ม.6" รับ ม.6 ได้ | Confirmed (เทียบกับไฟล์ประกาศ) · รองานทะเบียนยืนยัน | P0 | AI_ACCURACY | 0.4 |
| SEC-1/2 (C9) | หลบ rate limit และการล็อกรหัสแอดมินด้วย header ปลอม | Confirmed | P0 | SECURITY | 0.1–0.2 |
| SEC-3 (C10) | error เปิดเผยรายละเอียด DB | Confirmed (โค้ด) | P0 | SECURITY | 0.1 |
| SEC-4 | งานแก้ของอีก session ทำเทสต์ logout ล้ม | Confirmed | P0 | SECURITY | 0.1 |
| A1/A2/A3 (C3) | อีเมล (ไทย/อังกฤษ) และ "สมัคร" ได้คำตอบผิด | Confirmed | P0–P1 | AI_ACCURACY | 0.3 |
| C2 | เสียงเริ่มพูดช้า 4.4–7.7 วิ | Confirmed | P1 | PERFORMANCE §4 | 2.3–2.4 |
| A4/A5/A9 (C4) | คำถามต่อเนื่องได้ FAQ ทั่วไป หรือถูกเปิดเส้นทางผิดจังหวะ | Confirmed | P1 | AI_ACCURACY | 1.1–1.2 |
| SEC-9 (C6) | AI อนุมัติคำตอบของตัวเอง 343 ข้อ + เรียก Gemini 2 ครั้งต่อคำถามใหม่ | Confirmed | P1 | AI_ACCURACY | 1.3 |
| S2 | ยกเลิกคำถามแล้วเซิร์ฟเวอร์ยังทำต่อ (AI + เสียง) · timeout รวมยาวได้เกิน 60 วิ | Confirmed (โค้ด) | P1 | PERFORMANCE §2 | 1.4 |
| SEC-8 | เบอร์โทร/เลขบัตรที่ผู้ใช้พิมพ์ถูกส่งไป Gemini | Confirmed (โค้ด) | P1 | SECURITY | 1.5 |
| SEC-5 (S3) | รับ body 50 MB ทุกเส้นทาง | Confirmed | P1 | SECURITY | 1.6 |
| SEC-6 | dependencies มีช่องโหว่ | Confirmed | P1 | SECURITY | 4.5 |
| U-K1/U-K2 | ตู้ไม่มีเมนูแผนที่ · เมนูขยับและชื่อปุ่มเปลี่ยน | Confirmed | P1 | UX_UI | 3.1 |
| U-K3/U-M4 | ไม่มีหน้าข้อมูลการสมัคร | Confirmed | P1 | UX_UI | 3.2 |
| U-M1 (C15) | ปุ่มลอยบังเนื้อหามือถือ | Confirmed | P1 | UX_UI | 3.3 |
| U-M3 | มือถือไม่ให้ GPS แล้วไปต่อไม่ได้ | Confirmed | P1 | UX_UI | 3.4 |
| C1 | เว็บหลับในเวลาทำการ | **Suspected** | P1 ถ้ายืนยัน | PERFORMANCE §1 | 2.5 |
| S1 | โควตาเสียงอาจหมด | Suspected | P1 | PERFORMANCE §4 | 2.3 |
| C7 | prompt 11.7k–14k token | Confirmed | P2 | PERFORMANCE §5 | 2.2 |
| C8 | อ่าน DB ซ้ำทุกคำถาม (+100 ms) | Confirmed | P2 | PERFORMANCE | 2.1 |
| C5/A8 | เปิดเส้นทางแต่ไม่บอกชื่ออาคาร | Confirmed | P2 | AI_ACCURACY | 1.2 |
| U-K4 | ขั้นเส้นทางซูมใกล้ ใช้ทิศ | Confirmed | P2 | UX_UI | 3.5 |
| U-M2 | แผนที่มือถือแน่น | Confirmed | P2 | UX_UI | 3.3 |
| U-M5 | จำนวนสาขา 15 กับ 16 | Confirmed | P2 | UX_UI | 0.5 / 3.x |
| U-K5/U-M6/U-K6 | คำบนหน้าจอสับสน · เปิดตู้ไม่ขึ้นหน้าแตะเพื่อเริ่ม | Confirmed | P2 | UX_UI | 3.6 |
| C11/C12/SEO | robots, sitemap, meta, OG, หน้าที่อ่านได้โดยไม่ต้องใช้ JS, JSON-LD | Confirmed | P2 | PERFORMANCE §6 | 4.1–4.2 |
| P1/P2/P3 | `/app` มือถือ TBT 1.4 วิ, LCP 4.6 วิ | Confirmed | P2 | PERFORMANCE §3 | 4.3 |
| C13/C16/E2 | ปุ่มลองใหม่ ตัวอักษร 11 px ปุ่มถามเรื่องสาขา | Confirmed / Enhancement | P2 | UX_UI | 3.7 |
| S6 | ไม่มีคำชี้แจง AI และนโยบายความเป็นส่วนตัว | Confirmed | P2 | UX_UI | 3.8 |
| SEC-7 | ไม่มี CSP/HSTS | Confirmed | P2 | SECURITY | 4.4 |
| S5 | ข้อมูลหลักสูตร/รับสมัครต้องยืนยัน | Suspected | P0 ถ้าผิด | AI_ACCURACY | 0.5 |
| C14, U-K7, U-K8, P4 | auto-scroll, รูปข่าว, หน้าบริการ, cache | Confirmed / Suspected | P3 | UX_UI / PERFORMANCE | 5 |
| S4 | console error service worker | Suspected · ไม่แก้จนกว่าพบบน iPad | P3 | IMPLEMENTATION_PLAN | — |
| E1 | Streaming | ไม่ทำ (เหตุผลในแผน) | — | IMPLEMENTATION_PLAN | — |
| E3 | Server-Timing | Enhancement · ทำก่อนแก้ความเร็ว | P1 | PERFORMANCE | 0.6 |
| E4 | ชุดทดสอบใน repo | **ทำแล้ว** | — | AI_ACCURACY | — |

## หลักฐานทั้งหมดใน Repository

```
docs/audit/
  WEBSITE_AUDIT_V2.md  UX_UI_AUDIT.md  PERFORMANCE_REPORT.md
  AI_ACCURACY_REPORT.md  SECURITY_REPORT.md  IMPLEMENTATION_PLAN.md
  scripts/   ai-accuracy.mjs, readonly-db.mjs, readonly-selftest.mjs, prompt-sections.mjs,
             voice-timing.mjs, tts-store-check.mjs, learning-stats.mjs, learning-followups.mjs,
             rate-limit-test.mjs, login-brake-test.mjs, cold-start.sh, live-checks.sh,
             lighthouse-summary.py, screenshots.mjs, screenshots-kiosk-flows.mjs
  results/   ai-accuracy-*.json/.log, prompt-sections-*.txt, voice-timing.txt, tts-store-check.txt,
             learning-*.txt, rate-limit-*.txt, login-brake.txt, cold-start.txt, live-checks.txt,
             pnpm-audit-prod.*, lighthouse/ (HTML + summary)
  screenshots/  35 ภาพ (.webp)
```

**ข้อควรระวังก่อน commit:**
- `results/ai-accuracy-*.json` และ `learning-*.txt` มีคำถามตัวอย่างจากฐานข้อมูลจริง 1 ข้อ ("ต้องเป็นค่ะ") ที่ไม่มีข้อมูลส่วนบุคคล
- ไม่มีคีย์หรือรหัสผ่านในไฟล์ใด ๆ (สคริปต์อ่าน `.env` ผ่าน dotenv และไม่พิมพ์ค่า)
- **โฟลเดอร์นี้ยังไม่ได้ commit** รอคุณสั่ง
