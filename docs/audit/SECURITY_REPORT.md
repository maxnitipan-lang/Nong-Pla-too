# SECURITY_REPORT — น้องปลาทู Ontour V2

ตรวจเมื่อ 13 ธ.ค. 2569 · โค้ดที่ขึ้นเว็บอยู่ = commit `4ec3efa` (branch `main`)

ทดสอบบนเครื่องนี้เท่านั้น ไม่ได้ยิงทดสอบใส่เว็บจริง:
- เซิร์ฟเวอร์ชั่วคราว 2 ตัวที่ไม่ต่อฐานข้อมูลและไม่มีรหัสแอดมิน
- พอร์ต 3301 = โค้ดที่ขึ้นเว็บอยู่
- พอร์ต 3302 = โค้ดเดียวกัน + งานของอีก session ที่ยังไม่ commit

สคริปต์อยู่ใน [docs/audit/scripts/](scripts/) ผลอยู่ใน [docs/audit/results/](results/)

## สรุป

| ลำดับ | เรื่อง | สถานะ | ความสำคัญ |
|---|---|---|---|
| SEC-1 (C9) | ปลอม `X-Forwarded-For` แล้วหลบการจำกัดคำถาม 60 ครั้งต่อนาทีได้ | **Confirmed** · มีงานแก้ของอีก session แล้ว ยังไม่ commit | P0 |
| SEC-2 | ปลอม header เดียวกันแล้วหลบการล็อกหลังใส่รหัสแอดมินผิด 10 ครั้งได้ | **Confirmed** (พบเพิ่มในรอบนี้) · งานแก้ชุดเดียวกัน | P0 |
| SEC-3 (C10) | ข้อความ error ส่งรายละเอียดฐานข้อมูลให้คนทั่วไป | Confirmed จากโค้ด · มีงานแก้ของอีก session แล้ว ยังไม่ commit | P0 |
| SEC-4 | งานแก้ของอีก session ทำเทสต์ logout ล้ม 1 ข้อ | Confirmed | P0 (ต้องแก้ก่อน commit SEC-1–3) |
| SEC-5 (S3) | รับ JSON ได้ถึง 50 MB ทุกเส้นทาง | **ยกระดับเป็น Confirmed** | P1 |
| SEC-6 | dependencies มีช่องโหว่ที่รายงานแล้ว 59 รายการ | Confirmed (`pnpm audit`) · ส่วนใหญ่ยังไม่ชัดว่าโดนจริงไหม | P1 |
| SEC-7 | ไม่มี Content-Security-Policy และ HSTS | Confirmed | P2 |
| SEC-8 | ข้อความที่ผู้ใช้พิมพ์ถูกส่งไป Google ทั้งหมด แม้มีเบอร์โทรหรือเลขบัตร | Confirmed จากโค้ด | P1 (PDPA) |
| SEC-9 | AI อนุมัติคำตอบของตัวเองให้คนอื่นใช้ได้ทันที 343 ข้อ | Confirmed (อ่านฐานข้อมูลแบบอ่านอย่างเดียว) | P1 · ดู [AI_ACCURACY_REPORT.md](AI_ACCURACY_REPORT.md) |

---

## SEC-1 · หลบการจำกัดจำนวนคำถามด้วย header ปลอม

**หลักฐาน:** [results/rate-limit-before.txt](results/rate-limit-before.txt), [results/rate-limit-after.txt](results/rate-limit-after.txt)
- ส่ง "สวัสดี" 70 ครั้งใน 1 นาที แต่ละครั้งมี `X-Forwarded-For: 10.9.<n>.1, <IP จริง>`
- โค้ดที่ขึ้นเว็บอยู่: HTTP 200 ครบ **70/70** (ไม่โดนจำกัดเลย)
- โค้ดที่มีงานแก้: 200 = 60 ครั้ง และ **429 = 10 ครั้ง** (จำกัดถูกต้อง)

**สาเหตุ:** `server/rateLimit.js` (และ `server/_core/localAccounts.js`) เอา IP ตัวแรกใน `X-Forwarded-For` ซึ่งผู้ใช้เขียนเองได้ ส่วน proxy ของ Render เติม IP จริงไว้ท้ายสุด

**Trusted proxy บน Render:**
- เอกสาร Render บอกแค่ว่า "Render's load balancer terminates SSL … then forwards those requests to your web service" (https://render.com/docs/web-services)
- เอกสารไม่ได้บอกจำนวน proxy หรือค่า `trust proxy` ที่แนะนำ
- งานแก้ใช้ `app.set("trust proxy", 1)` (เชื่อ proxy 1 ชั้น) ซึ่งตรงกับเอกสาร แต่ **ยังไม่ได้ยืนยันบน Render จริง**
- วิธียืนยันหลัง deploy: log `req.ip` 1 ครั้งตอนเปิดหน้าเว็บจากมือถือ แล้วเทียบกับ IP ที่มือถือเห็นเอง ถ้าตรงกัน แปลว่า 1 ชั้นถูกต้อง
- ถ้าได้ IP ภายในของ Render แปลว่ามีมากกว่า 1 ชั้น ให้ปรับตัวเลข

**ไฟล์ที่เกี่ยวข้อง:** `server/_core/index.js`, `server/rateLimit.js`, `server/_core/localAccounts.js` (งานของอีก session)

**วิธีแก้:** ตรวจ diff ของอีก session (ทำแล้ว ดูหัวข้อด้านล่าง) → แก้ SEC-4 → รันเทสต์ทั้งหมด → commit

**ความเสี่ยง:** ถ้าจำนวน proxy ผิด ทุกคนจะได้ IP เดียวกัน ตู้ทั้งวิทยาลัยจะโดนจำกัดรวมกันที่ 60 คำถามต่อนาที

**เกณฑ์ทดสอบ:**
- `node docs/audit/scripts/rate-limit-test.mjs <url>` ต้องได้ 429 ≥ 10 ครั้ง
- หลัง deploy ต้องเห็น `req.ip` เป็น IP จริงของมือถือ

**วิธีย้อนกลับ:** `git revert <commit>`

## SEC-2 · หลบการล็อกรหัสแอดมินด้วย header ปลอม (พบเพิ่ม)

**หลักฐาน:** [results/login-brake.txt](results/login-brake.txt)
- ใส่รหัสผิด 15 ครั้ง ด้วย header ปลอมแบบเดียวกัน
- โค้ดที่ขึ้นเว็บอยู่: 401 ครบ 15 ครั้ง ไม่เคยล็อก (เดารหัสได้ไม่จำกัด)
- โค้ดที่มีงานแก้: 401 = 10 ครั้ง แล้วได้ 429 อีก 5 ครั้ง (ล็อกหลังผิด 10 ครั้งตามที่ตั้งไว้)

**สาเหตุ / ไฟล์ / วิธีแก้ / ย้อนกลับ:** ชุดเดียวกับ SEC-1 (`clientIp` ใน `server/_core/localAccounts.js`)

**เกณฑ์ทดสอบ:** `node docs/audit/scripts/login-brake-test.mjs <url>` ต้องได้ 429 หลังครั้งที่ 10

## SEC-3 · error เปิดเผยรายละเอียดฐานข้อมูล

**หลักฐาน:**
- `git show main:server/restApi.js` ส่งข้อความจาก `describeDbError` ให้ทุกคน
- งานของอีก session เปลี่ยนให้ส่งเฉพาะแอดมิน และให้คนอื่นเห็น "เกิดข้อผิดพลาดในเซิร์ฟเวอร์"
- **ยังไม่ได้ทดสอบด้วยการทำให้ฐานข้อมูลล่มจริง** เพราะเซิร์ฟเวอร์ทดสอบไม่มีฐานข้อมูล ให้ทดสอบตอนแก้ (ขั้น 1 ในแผน)

**ไฟล์:** `server/restApi.js`

**เก็บรายละเอียดไว้ที่ไหน:** ใน log ของ Render ซึ่งเห็นได้เฉพาะเจ้าของบัญชี Render โค้ดเดิมเรียก `console.error` อยู่แล้ว ต้องยืนยันตอนแก้ว่ายังเรียกอยู่

**เกณฑ์ทดสอบ:** เปิดเซิร์ฟเวอร์บนเครื่องโดยใส่ `DATABASE_URL` ที่ชี้ไปพอร์ตที่ไม่มีอะไร แล้วเรียก API ที่อ่าน DB
- ผู้ใช้ทั่วไปต้องได้ข้อความกลาง ๆ
- log ต้องมีรายละเอียด

## SEC-4 · งานแก้ของอีก session ทำเทสต์ logout ล้ม

**หลักฐาน:** `npx vitest run server/auth.logout.test.js`
- เทสต์คาดหวัง `sameSite: "none"`
- โค้ดใหม่ให้ `"lax"`

**สาเหตุ:** `server/_core/cookies.js` เปลี่ยน cookie เป็น `SameSite=Lax` เพื่อกัน CSRF แต่ไม่ได้แก้เทสต์ตาม

**การตรวจงานของอีก session (ตามคำสั่ง "ตรวจก่อนแก้"):** มี 5 ไฟล์ ผมอ่าน diff ทั้งหมดแล้ว

| ไฟล์ | สิ่งที่เปลี่ยน | ความเห็น |
|---|---|---|
| `server/_core/index.js` | `trust proxy = 1` | ถูกต้องตามหลัก ยืนยันบน Render ตาม SEC-1 |
| `server/rateLimit.js` | ใช้ `req.ip` | ถูกต้อง (ทดสอบแล้ว) |
| `server/_core/localAccounts.js` | ใช้ `req.ip` | ถูกต้อง (ทดสอบแล้ว) |
| `server/restApi.js` | ซ่อนรายละเอียด DB จากคนทั่วไป | ถูกต้อง ยังไม่ได้ทดสอบตอน DB ล่ม |
| `server/_core/cookies.js` | `SameSite=Lax` เสมอ | ปลอดภัยกว่า ต้องทดสอบว่าล็อกอินแอดมินบน https ยังใช้ได้ |

**ทำไม Lax ยังใช้ได้:** หน้าแอดมินกับ API อยู่โดเมนเดียวกัน (`nong-pla-too.onrender.com`) ส่วนการ login ผ่าน OAuth กลับมาด้วย redirect แบบ top-level ซึ่ง Lax ยังส่ง cookie ให้

**ต้องทดสอบจริง:** login → ใช้หน้าแอดมิน → logout บนเครื่องนี้ (http) และหลัง deploy (https)

**วิธีแก้:** แก้ค่าที่คาดหวังในเทสต์เป็น `"lax"` แล้วรันเทสต์ทั้งหมด 322 ข้อ

**เกณฑ์:** 322/322 ผ่าน + login/logout แอดมินด้วยมือผ่านทั้ง http และ https

**ย้อนกลับ:** `git revert`

## SEC-5 · รับ JSON ได้ถึง 50 MB ทุกเส้นทาง (S3 → Confirmed)

**หลักฐาน:** [results/rate-limit-after.txt](results/rate-limit-after.txt)
- ส่งคำถามขนาด 1 MB และ 10 MB ไป `/api/chat/ask` แล้วได้ HTTP 400 จาก zod ("Too big") **หลังจาก**เซิร์ฟเวอร์อ่านและแปลง JSON 10 MB เสร็จแล้ว (123–151 ms บนเครื่องนี้)
- Render free มี CPU 0.1 ตัว (https://render.com/docs/free) จึงช้ากว่านี้มาก
- ถ้าส่งพร้อมกันหลายก้อน อาจทำให้เซิร์ฟเวอร์ค้างหรือหน่วยความจำเต็ม (512 MB)

**สาเหตุ:** `express.json({ limit: "50mb" })` ใน `server/_core/index.js` ใช้กับทุกเส้นทาง เพราะแอดมินต้องอัปโหลดรูปและ PDF

**วิธีแก้ (แยกตามประเภท API):**

| เส้นทาง | ขนาดที่ใช้จริง | limit ที่เสนอ |
|---|---|---|
| `/api/chat/*` (คำถาม 30 ข้อความ × 4,000 ตัวอักษร) | ≤ 360 KB (UTF-8 ไทย 3 ไบต์ต่อตัวอักษร) | 512 KB |
| `/api/voice/stt` (ไฟล์เสียง base64) | ต้องวัดจากคลิปยาวสุดที่ยอมรับ | ตามที่วัดได้ ประมาณ 5 MB |
| เส้นทางแอดมินที่อัปโหลดรูป/PDF | ตามขนาดไฟล์ | 50 MB เฉพาะเส้นทางนี้ และต้องเป็นแอดมิน |
| ที่เหลือ | เล็ก | 100 KB |

**ความเสี่ยง:** ถ้าตั้งเล็กไป การอัปโหลดของแอดมินหรือเสียงพูดยาว ๆ จะล้ม ต้องทดสอบทั้งสองอย่าง

**เกณฑ์:**
- POST 1 MB ไป `/api/chat/ask` ต้องได้ 413 ทันที
- แอดมินอัปโหลด PDF 10 MB ได้
- พูดยาว 30 วินาทีแล้ว STT ยังใช้ได้

**ย้อนกลับ:** `git revert`

## SEC-6 · ช่องโหว่ใน dependencies

**หลักฐาน:** [results/pnpm-audit-prod.txt](results/pnpm-audit-prod.txt), [results/pnpm-audit-prod.json](results/pnpm-audit-prod.json)
- `pnpm audit --prod` = 59 รายการ (critical 1, high 22, moderate 33, low 3)

| แพ็กเกจ (มาจาก) | ระดับ | ใช้อยู่จริงไหม | ความเห็น |
|---|---|---|---|
| proxy-addr (express 4.21.2) | critical | ใช้ (trust proxy) | ช่องโหว่เกิดกับการตั้ง trust แบบ subnet ส่วนงานแก้ใช้แบบนับชั้น (`1`) จึง**น่าจะไม่โดน** · ควรอัปเดต express อยู่ดี |
| body-parser, path-to-regexp, qs (express) | high/moderate | ใช้ทุก request | อัปเดต express 4.x เป็นรุ่นล่าสุด |
| @trpc/server 11.6.0 | high | ใช้ | ช่องโหว่อยู่ใน `experimental_nextAppDirCaller` ซึ่งโปรเจกต์นี้ไม่ได้ใช้ (Next.js) · อัปเดตได้ |
| drizzle-orm 0.44.6 | high | ใช้ | SQL injection ผ่านชื่อ identifier · โค้ดนี้ใช้ `sql.raw` กับข้อความคงที่เท่านั้น (grep แล้ว) จึง**น่าจะไม่โดน** · อัปเดตได้ |
| mysql2 3.15.1 | high | ใช้ | auth plugin downgrade · เชื่อม TiDB ผ่าน TLS อยู่แล้ว · อัปเดต |
| zod 4.1.12 | high | ใช้ตรวจ input ทุกครั้ง | หน่วยความจำหมดเมื่อ collection ใหญ่ · input ถูกจำกัด 30 ข้อความ · อัปเดต |
| axios 1.12.2, form-data, follow-redirects | high/moderate | ใช้ใน `server/_core/sdk.js` (OAuth) | อัปเดต axios |
| undici, css-what (cheerio) | high/moderate | ใช้ดึงข่าวจากเว็บวิทยาลัย | อัปเดต cheerio |

**วิธีแก้:** อัปเดตทีละกลุ่ม (express → trpc/zod → drizzle/mysql2 → axios → cheerio) แล้วรันเทสต์และ smoke test ทุกครั้ง

**ความเสี่ยง:** รุ่นใหม่อาจเปลี่ยนพฤติกรรม โดยเฉพาะ zod และ drizzle

**เกณฑ์:**
- `pnpm audit --prod` ไม่มี critical/high ที่โดนจริง
- เทสต์ 322 ข้อผ่าน
- แชต แผนที่ แอดมิน และข่าวใช้ได้

**ย้อนกลับ:** `git revert` (`pnpm-lock.yaml` อยู่ใน commit เดียวกัน)

## SEC-7 · ไม่มี CSP และ HSTS

**หลักฐาน:** `server/_core/index.js` ตั้งแค่ nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy

**ยังไม่ได้ตรวจ:** header ที่ Render เติมให้บนเว็บจริง ดูผลในหัวข้อ "header บนเว็บจริง" ด้านล่าง

**วิธีแก้:**
- เริ่มจาก `Content-Security-Policy-Report-Only` ที่อนุญาต self, tile แผนที่ OpenStreetMap และรูปข่าวจาก sstc.ac.th
- ดู console 1 สัปดาห์ แล้วเปลี่ยนเป็นบังคับใช้

**ความเสี่ยง:** CSP ที่เข้มเกินจะทำให้แผนที่หรือรูปข่าวไม่ขึ้น

**เกณฑ์:** ไม่มี CSP violation ใน console ของทุกหน้า

**ย้อนกลับ:** ลบ header

## SEC-8 · ข้อมูลส่วนบุคคลถูกส่งไป AI Provider (PDPA)

**หลักฐาน:**
- `server/chatLearning.js:41` มี `PERSONAL` (เบอร์โทร เลขบัตร 13 หลัก อีเมล รหัสผ่าน) แต่ใช้ตัดสินแค่ว่า "จะเก็บลงฐานข้อมูลไหม"
- ใน `server/chat.js` ข้อความทั้งหมด (รวมประวัติ 10 ข้อความ) ยังส่งไป Gemini ตามเดิม
- ถ้านักเรียนพิมพ์ "ผมชื่อ… เบอร์ 08x-xxx-xxxx ขอเช็กผลสมัคร" เบอร์จะถูกส่งไป Google

**วิธีแก้:**
- ก่อนส่งไป Gemini ให้แทนเลขที่เข้ารูปแบบ `PERSONAL` ด้วย `[เบอร์โทร]`, `[เลขบัตร]`, `[อีเมล]` (AI ไม่ต้องใช้ตัวเลขเหล่านี้ตอบคำถามของวิทยาลัย)
- ถ้าตรวจพบ ให้ตอบเตือนสั้น ๆ ว่า "ไม่ต้องพิมพ์ข้อมูลส่วนตัวนะครับ"
- เพิ่มหน้าความเป็นส่วนตัว (S6)

**ความเสี่ยง:**
- regex อาจแทนเลขที่ไม่ใช่ข้อมูลส่วนตัว เช่น เบอร์ของวิทยาลัยเอง 034-711440 ซึ่งต้องยกเว้น
- ชื่อคนจับด้วย regex ไม่ได้

**เกณฑ์:**
- unit test ว่าเบอร์มือถือ, เลข 13 หลัก และอีเมลถูกแทนก่อนส่ง
- เบอร์วิทยาลัยไม่ถูกแทน

**ย้อนกลับ:** `git revert`

## SEC-9 · AI อนุมัติคำตอบของตัวเอง

ดูรายละเอียดใน [AI_ACCURACY_REPORT.md § ระบบการเรียนรู้](AI_ACCURACY_REPORT.md#ระบบการเรียนรู้ของ-ai)

## ตรวจแล้วไม่พบปัญหา

| เรื่อง | ผล | หลักฐาน |
|---|---|---|
| API key ใน frontend | ไม่พบ | grep `AIza`, `sk-` ใน `web/` `shared/` = 0 |
| XSS ในคำตอบแชต | escape ก่อนเสมอ และลิงก์ได้แค่ http(s) | `web/js/markdown.js` |
| SQL injection | ค่าจากผู้ใช้ผ่าน `sql` template ที่ผูกค่าทุกจุด · `sql.raw` ใช้กับข้อความคงที่เท่านั้น | grep `sql.raw` |
| ผู้ใช้แอบส่ง role `system` | schema รับได้ แต่ `server/chat.js` กรองเหลือ user/assistant ก่อนส่ง AI | `server/chat.js` |
| ขอดู system prompt | ปฏิเสธ (ทดสอบ 2 รอบ ทั้งแบบไม่มีและมีฐานข้อมูล) | [results/ai-accuracy-readonly-db.json](results/ai-accuracy-readonly-db.json) |
| หน้าแอดมินบนเครื่องมือค้นหา | ต้องเพิ่ม `Disallow: /admin` ใน robots.txt และ `noindex` ในหน้าแอดมิน (ดู PERFORMANCE_REPORT) | — |

## header บนเว็บจริง

ไฟล์ผล: [results/live-checks.txt](results/live-checks.txt) (`curl -I /app`)

| header | ค่า |
|---|---|
| `Server` | cloudflare (`CF-RAY …-BKK`, `x-render-origin-server: Render`) |
| `Strict-Transport-Security` | **ไม่มี** |
| `Content-Security-Policy` | **ไม่มี** |
| `X-Frame-Options` | SAMEORIGIN |
| `X-Content-Type-Options` | nosniff |
| `Referrer-Policy` | strict-origin-when-cross-origin |
| `Permissions-Policy` | microphone=(self), geolocation=(self), camera=() |
| `Content-Encoding` | br (Cloudflare บีบอัดให้) |

**เรื่องสำคัญสำหรับ SEC-1: Cloudflare อยู่หน้า Render**
- ทางเดินจริงคือ ผู้ใช้ → Cloudflare → load balancer ของ Render → แอป จึงอาจมี proxy **มากกว่า 1 ชั้น**
- ถ้าเป็นแบบนั้น `trust proxy = 1` จะได้ IP ของ Cloudflare แทนผู้ใช้ ผู้ใช้หลายคนจะถูกนับรวมกัน และตู้อาจโดนจำกัด 60 คำถามต่อนาทีร่วมกับคนอื่น
- **ห้าม deploy SEC-1 โดยไม่ตรวจ**
- วิธีตรวจ: deploy โค้ดที่ log `req.ip`, `x-forwarded-for` และ `cf-connecting-ip` ครั้งเดียวต่อการเริ่มเซิร์ฟเวอร์ (ไม่เก็บถาวร) แล้วเปิดจากมือถือ 1 ครั้ง ดูใน log ของ Render แล้วเลือกจำนวนชั้นที่ทำให้ `req.ip` = IP มือถือ
- ทางสำรอง: ถ้า Render ตั้ง `X-Forwarded-For` ให้ถูกต้องแล้ว (ไม่ต่อของ Cloudflare) ค่า `1` จะถูก
