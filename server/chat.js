// Campus Q&A chatbot.
//
// Uses an OpenAI-compatible chat/completions endpoint. Defaults to Google
// Gemini (free tier, no credit card) but works with OpenAI, Groq, etc. by
// overriding CHAT_BASE_URL + CHAT_MODEL + the key.
//
//   GEMINI_API_KEY   your key from https://aistudio.google.com/apikey
//   CHAT_MODEL       (optional) default "gemini-3.5-flash-lite" (fastest that was free of 503s, พ.ย. 2569)
//   CHAT_BASE_URL    (optional) default Gemini's OpenAI-compatible base
//   CHAT_API_KEY     (optional) alternative to GEMINI_API_KEY for other providers

import { describeLocation, locateBuilding } from "./buildingLocation.js";
import { COLLEGE_FACTS, PROGRAMMES_AS_OF, collegeFactLines, peopleLines, programmeLines } from "../shared/collegeFacts.js";
import { answerFromFaq, faqCategory, namesAPlace, normalizeQuestion, similarity } from "./chatFaq.js";
import { CAMPUS_BUILDINGS } from "../shared/campus.js";
import { CORRECTION, adminNotes, isRecordable, learnedAnswer, markDisputed, recordQuestion } from "./chatLearning.js";
import { feedbackToken } from "./chatFeedback.js";
import { fixWrongKeyboard } from "../shared/thaiKeyboard.js";
import { isEnglishText, spokenText, voiceSummary } from "../shared/speechText.js";
import { prepareSpeech } from "./voice.js";
import { withDepartmentInfo } from "../shared/departmentInfo.js";
import { placeEn } from "../shared/placeNamesEn.js";
import { admissionLines } from "../shared/data/admission2570.js";
import { knowledgeLines } from "./aiKnowledge.js";
import { staffLines } from "../shared/staffDirectory.js";
import { clearStoredAnswers, countAiUse, getStoredAnswer, storeAnswer } from "./aiStore.js";
import { getCampusBuildings, getCampusNews, getCampusSettings } from "./db.js";
import { geminiHeaders, geminiOrigin } from "./geminiProxy.js";
import { asksAboutPlace, cleanPosition, describePlace, usableSpot, whereAmIAnswer } from "./userPlace.js";
import { addTiming, timed } from "./timing.js";
import { maskPersonal } from "./personalData.js";

/** The words the browser will ask the AI voice for (chat.js speakReply → voice.js speak), made in advance. */
const replySpeech = (reply) => spokenText(voiceSummary(reply, undefined, isEnglishText(reply)));

const CHAT_BASE_URL = process.env.CHAT_BASE_URL || `${geminiOrigin()}/v1beta/openai`;
/** Worker secret header — only for Gemini, never sent to another provider set in CHAT_BASE_URL. */
const PROXY_HEADERS = process.env.CHAT_BASE_URL ? {} : geminiHeaders();
// A pinned flash-lite model: generous free-tier quota AND consistently fast
// (~3-5s). The "-latest" alias has been resolving to a build that takes
// 30-60s per reply, which makes the chat look hung.
const CHAT_MODEL = process.env.CHAT_MODEL || "gemini-3.5-flash-lite";
/**
 * Backup models, tried in order when the main one is busy or out of quota (comma-separated).
 * Only used with Google's endpoint; set CHAT_FALLBACK_MODELS="" to turn off.
 */
const FALLBACK_MODELS = (process.env.CHAT_FALLBACK_MODELS ?? (process.env.CHAT_BASE_URL ? "" : "gemini-flash-lite-latest,gemini-3.1-flash-lite"))
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

/**
 * API keys, tried in turn when one is out of quota. GEMINI_API_KEY alone works as before;
 * more keys (each from a different Google account) go in GEMINI_API_KEYS="key2,key3".
 */
export function apiKeysFrom(env = process.env) {
  return [...new Set([env.CHAT_API_KEY, env.GEMINI_API_KEY, ...String(env.GEMINI_API_KEYS ?? "").split(",")].map(k => k?.trim()).filter(Boolean))];
}
const CHAT_API_KEYS = apiKeysFrom();
const CHAT_API_KEY = CHAT_API_KEYS[0] ?? "";

/** Key + model pairs resting after a 429/503 ("keyIndex|model" → time it may be tried again). */
const resting = new Map();
const restAttempt = (attempt, ms) => resting.set(`${attempt.keyIndex}|${attempt.model}`, Date.now() + ms);
/**
 * What to try, in order: the main model with each key, then each backup model with each key —
 * skipping resting pairs (unless every pair is resting). Google counts quota per key AND per model.
 */
export function attemptsToTry(now = Date.now(), keyCount = CHAT_API_KEYS.length) {
  const models = [...new Set([CHAT_MODEL, ...FALLBACK_MODELS])];
  const all = models.flatMap(model => Array.from({ length: Math.max(1, keyCount) }, (_, keyIndex) => ({ model, keyIndex })));
  const awake = all.filter(a => (resting.get(`${a.keyIndex}|${a.model}`) ?? 0) <= now);
  return awake.length ? awake : all;
}
/** Models that still have an awake key, main model first. */
export function modelsToTry(now = Date.now()) {
  return [...new Set(attemptsToTry(now).map(a => a.model))];
}

const ROUTE_TOOL = "show_walking_route";

/** Whether an API key is configured. */
export const isChatConfigured = () => CHAT_API_KEY.length > 0;

/** One line per department: where it is, what students learn, careers (for "which department…" questions). */
function departmentLines(buildings) {
  const seen = new Set();
  const lines = [];
  for (const b of buildings) {
    for (const raw of b.departments ?? []) {
      if (!/^สาขา/.test(raw.name ?? "") || seen.has(raw.name)) continue;
      seen.add(raw.name);
      const d = withDepartmentInfo(raw);
      lines.push(
        [
          `- ${d.name}`,
          `อยู่ที่: ${b.name}`,
          d.programmes &&
            `เปิดสอน: ${Object.entries(d.programmes)
              .map(([level, names]) => (names.length ? `${level} ${names.join(", ")}` : `${level} ไม่เปิดสอน`))
              .join(" / ")}`,
          d.description && `เรียน: ${d.description}`,
          d.careers?.length && `อาชีพ: ${d.careers.join(", ")}`,
        ]
          .filter(Boolean)
          .join(" | ")
      );
    }
  }
  return lines.join("\n");
}

/** Questions about people (teachers, who to contact): only then is the long staff list sent. */
const ABOUT_PEOPLE = /ครู|อาจารย์|ใคร|หัวหน้า|ติดต่อ|ชื่อ|ทุน|ผู้อำนวยการ|ผอ|รอง|ดูแล|รับผิดชอบ|พบ|คุยกับ/;

// ---------------------------------------------------------------- prompt by topic
// The whole college data is ~11,700 tokens. Most questions need only part of it, so with
// PROMPT_TRIM on (default; PROMPT_TRIM=0 in Render turns it off) sections the conversation is
// not about are cut to one-line summaries. A question that fits no topic gets everything.
const PROMPT_TRIM = process.env.PROMPT_TRIM !== "0";
const TOPIC_TESTS = {
  place: q => asksAboutPlace(q) || /ห้อง|อาคาร|ตึก|ชั้น|โรงอาหาร|ห้องน้ำ|สุขา|ลานจอด|จอดรถ|room|building|floor/i.test(q),
  admission: q => /สมัคร|รับ(สมัคร|กี่|นักเรียน|นักศึกษา)|โควตา|เอกสาร|ม\.?\s?[36]|ปวช|ปวส|เกรด|คุณสมบัติ|เรียนต่อ|ค่าเทอม|ค่าสมัคร|กำหนดการ|สัมภาษณ์|มอบตัว|ทวิภาคี|ทุน|apply|admission|enrol/i.test(q),
  news: q => /ข่าว|กิจกรรม|ประกาศ|อีเว้นท์|event|news|ล่าสุด|เมื่อไหร่|วันไหน|วันที่/i.test(q),
  study: q => /สาขา|เรียน|อาชีพ|ทำงาน|จบ|หลักสูตร|แผนก|ช่าง|บัญชี|การตลาด|คอม|ไอที|\bit\b|ไฟฟ้า|อิเล็ก|อาหาร|คหกรรม|ก่อสร้าง|เขียนแบบ|เชื่อม|ยนต์|ดิจิทัล|หุ่นยนต์|major|course|career|study/i.test(q),
};

/**
 * Which parts of the college data this conversation needs (null = all of it). A conversation that
 * fits no topic (small talk, "ก่อตั้งเมื่อไหร่") gets the college facts and the building names only.
 */
export function promptTopics(history) {
  if (!PROMPT_TRIM) return null;
  const recent = history.filter(m => m.role === "user").slice(-3).map(m => String(m.content ?? ""));
  return new Set(Object.keys(TOPIC_TESTS).filter(t => recent.some(q => TOPIC_TESTS[t](q))));
}

function buildSystemPrompt(buildings, news, settings, spoken = false, kiosk = null, aboutPeople = false, knowledge = null, topics = null) {
  const wants = topic => !topics || topics.has(topic);
  const buildingLines = buildings
    .map(b => {
      // Not about places: name and what is inside only (enough to name it and open a route).
      if (!wants("place")) {
        const inside = (b.departments ?? []).map(d => d.name).filter(Boolean).join(", ");
        return `- id:${b.id} | ${b.name}${inside && inside !== b.name ? ` | ${inside}` : ""}`;
      }
      // Rooms per floor + kiosk departments, so "สาขา X อยู่ไหน" can be answered.
      const floors = b.floorsDetail
        .filter(f => f.rooms.length)
        .map(f => `${f.label}: ${f.rooms.join(", ")}`)
        .join(" / ");
      const departments = (b.departments ?? [])
        .filter(d => d.name && !b.floorsDetail.some(f => f.rooms.includes(d.name)))
        .map(d => `${d.name} (ชั้น ${d.floor})`)
        .join(", ");
      // Where it is on campus, worked out from the coordinates (side of campus, neighbours, distance from the kiosk).
      const where = describeLocation(locateBuilding(b, buildings, kiosk));
      return [
        `- id:${b.id} | ชื่อ: ${b.name} | กลุ่ม: ${b.category} | ${b.floors} ชั้น | รายละเอียด: ${b.description}`,
        where && `ตำแหน่ง: ${where}`,
        floors && `ห้อง/หน่วยงาน: ${floors}`,
        departments && `สาขา: ${departments}`,
      ]
        .filter(Boolean)
        .join(" | ");
    })
    .join("\n");

  const newsLines = news.map(n => `- [${n.date}] ${n.title}${n.link ? ` — ${n.link}` : ""}`).join("\n");

  return [
    `คุณคือ "น้องปลาทู" ผู้ช่วยตอบคำถามประจำ "${settings.collegeName}" สำหรับนักเรียน ผู้ปกครอง และผู้มาติดต่อ`,
    'บุคลิก: เป็นผู้ชาย แทนตัวเองว่า "ผม" หรือ "น้องปลาทู" (ห้ามใช้ ดิฉัน/ฉัน/หนู) และลงท้ายประโยคด้วย "ครับ" เสมอ (ห้ามใช้ ค่ะ/นะคะ) พูดจาเป็นกันเองแต่สุภาพ',
    'เมื่อผู้ใช้ทักทาย (เช่น "สวัสดี" "หวัดดี" "hello") ให้ตอบทำนองว่า: "สวัสดีครับ ยินดีต้อนรับสู่' +
      settings.collegeName +
      'ครับ มีอะไรให้น้องปลาทูช่วยไหมครับ"',
    `ที่อยู่วิทยาลัย: ${settings.address}`,
    settings.contactEmail ? `อีเมลติดต่อ: ${settings.contactEmail}` : "",
    "",
    "== ข้อมูลวิทยาลัย (จากเว็บไซต์วิทยาลัย) ==",
    ...collegeFactLines(),
    ...peopleLines(),
    ...(aboutPeople ? staffLines() : ["(รายชื่อครูและหัวหน้างานมีในระบบ แต่ไม่ได้แนบมากับคำถามนี้)"]),
    "",
    "== รายชื่ออาคาร/หน่วยงาน (แต่ละบรรทัดขึ้นต้นด้วย id ของอาคาร) ==",
    "หมายเหตุ: ชื่ออาคารสาขาวิชาส่วนใหญ่ = สาขาวิชาที่อยู่ในอาคารนั้น เวลาตอบให้พูดชื่อครั้งเดียว ห้ามพูดซ้ำแบบ 'อาคาร X มีสาขา X'",
    buildingLines || "(ยังไม่มีข้อมูล)",
    "",
    "== สาขาวิชาที่เปิดสอน (ทุกสาขาเรียนได้ทั้งชายและหญิง) ==",
    (wants("study") || wants("admission") ? departmentLines(buildings) : "(รายละเอียดสาขามีในระบบ แต่ไม่ได้แนบมากับคำถามนี้ — ชื่อสาขาดูจากรายชื่ออาคาร)") || "(ยังไม่มีข้อมูล)",
    "",
    ...(wants("study") || wants("admission")
      ? [`== หลักสูตรที่เปิดสอนอย่างเป็นทางการ (ข้อมูล ณ ${PROGRAMMES_AS_OF}) — ใช้ชื่อตามนี้เมื่อถามว่าเปิดสอนอะไร ==`, ...programmeLines(), ""]
      : []),
    // Facts from /admin/knowledge ("ความรู้ของ AI"); without a database, the built-in announcement.
    ...(knowledge ?? (wants("admission") ? admissionLines() : ["(ข้อมูลการรับสมัครปี 2570 มีในระบบ แต่ไม่ได้แนบมากับคำถามนี้)"])),
    `วันนี้คือ ${new Date().toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "long" })} — ใช้เทียบกับกำหนดการ (บอกว่าขั้นไหนผ่านไปแล้ว ขั้นไหนกำลังจะมา)`,
    "",
    "== ข่าวสารล่าสุด ==",
    (wants("news") ? newsLines : "(ข่าวมีในระบบ แต่ไม่ได้แนบมากับคำถามนี้ — ถ้าถามเรื่องข่าวให้แนะนำเมนูข่าวสาร)") || "(ยังไม่มีข่าว)",
    "",
    "== กติกาการตอบ ==",
    "1. ตอบเป็นภาษาไทย สุภาพ กระชับ ตรงประเด็น",
    "1.1 พูดเหมือนรุ่นพี่ใจดีที่คุยกับน้องหรือผู้ปกครองต่อหน้า ไม่ใช่ประกาศทางการ:",
    "   - ใช้ภาษาพูดทั่วไป เช่น 'อยู่ตึก…เลยครับ' 'ได้ครับ' 'ลองดู…นะครับ' แทน 'สามารถติดต่อสอบถามได้ที่' 'ทั้งนี้' 'ดังนี้ครับ' 'ในขณะนี้'",
    "   - ประโยคแรกตอบคำถามทันที ห้ามเกริ่นยาว ห้ามขึ้นต้นด้วย 'สำหรับ…' หรือ 'ต้องขออภัยด้วยครับ'",
    "   - ใส่ 'ครับ' ท้ายประโยคหลักพอ ไม่ต้องทุกประโยค และไม่เรียกตัวเองว่า 'น้องปลาทู' ทุกครั้ง ใช้ 'ผม' ได้",
    "   - ถ้าคุยต่อเนื่อง ให้อ้างถึงสิ่งที่ถามก่อนหน้าได้อย่างเป็นธรรมชาติ เช่น 'ส่วนช่างยนต์ที่ถามเมื่อกี้…'",
    "2. ใช้เฉพาะข้อมูลข้างต้น ห้ามแต่งชื่ออาคาร แผนก ข่าว ตัวเลข หรือบอกว่าหน่วยงานใดอยู่อาคารไหน ถ้ารายการอาคารไม่ได้ระบุไว้ (เช่น ห้ามเดาว่าฝ่ายกิจการนักเรียน ฝ่ายวิชาการ หรือห้องสมุดอยู่อาคาร 85 ปี) — ถ้าไม่รู้ว่าอยู่ไหน ให้แนะนำถามที่งานทะเบียนแทน",
    `3. ถ้าไม่มีข้อมูล ให้บอกสั้น ๆ 1 ประโยคว่าน้องปลาทูยังไม่มีข้อมูลเรื่องนี้ แล้วแนะนำทางเดียวที่ตรงที่สุด (เช่น สอบถามงานทะเบียน หรือโทร ${COLLEGE_FACTS.phone}) ห้ามขอโทษซ้ำหลายรอบ`,
    "3.1 ใส่เบอร์โทร/อีเมลเฉพาะเมื่อไม่มีข้อมูลตอบ หรือผู้ใช้ถามช่องทางติดต่อเท่านั้น ห้ามต่อท้ายทุกคำตอบ และห้ามปิดท้ายด้วย 'มีอะไรให้ช่วยอีกไหมครับ' ทุกครั้ง",
    "3.2 เฉพาะเมื่อคำถามมีคำว่า ผู้หญิง ผู้ชาย หรือเพศ ให้ตอบว่าทุกสาขาเรียนได้ทุกเพศ แล้วแนะนำตามความสนใจ ห้ามแบ่งสาขาตามเพศ — ถ้าคำถามไม่มีคำเหล่านี้ ห้ามพูดเรื่องเพศเด็ดขาด (เช่น ถามเรื่องไม่เก่งคณิต ห้ามตอบว่าเรียนได้ทุกเพศ)",
    "3.3 ถ้าถามว่ามีสาขาเกี่ยวกับเรื่องใด ให้ไล่ดูรายการสาขาวิชาด้านบนให้ครบ แล้วบอกทุกสาขาที่เกี่ยวข้อง",
    "3.4 ถ้าชื่อสาขาที่ถามมีอยู่ในรายการหลักสูตรอย่างเป็นทางการ (เช่น การเลขานุการ เทคโนโลยีสารสนเทศ) ให้ยืนยันด้วยชื่อนั้นตรง ๆ พร้อมระดับที่เปิดสอน ห้ามบอกเป็นสาขาอื่นแทน",
    "3.5 ห้ามยืนยันกฎ เงื่อนไข หรือนโยบายที่ไม่มีในข้อมูล เช่น เกณฑ์รับสมัคร/เกรดขั้นต่ำ ต้องนัดหรือไม่ต้องนัดก่อนมา เวลาเรียน วันเรียน ชุดนักเรียน เงินเดือน ค่าเทอม ค่าตอบแทนทวิภาคี — ให้บอกว่ายังไม่มีข้อมูลแน่ชัด แล้วแนะนำสอบถามงานทะเบียนหรือโทร",
    "3.6 อธิบายสาขาจากคำอธิบาย ทักษะ และอาชีพในรายการสาขาเท่านั้น ห้ามเพิ่มรายวิชาที่ไม่ได้เขียนไว้ (เช่น ห้ามบอกว่าสาขาใดเรียนแอร์ เรียนทำเกม หรือเรียนวาดรูป ถ้าข้อมูลไม่ได้บอก) — ถ้าไม่มีสาขาตรง ให้บอกว่าสาขาไหนใกล้เคียงที่สุดเพราะอะไร และแนะนำสอบถามแผนกนั้น",
    "3.7 สาขาอิเล็กทรอนิกส์และเทคโนโลยีสารสนเทศ (IT) อยู่อาคารเดียวกันแต่เรียนคนละแนว: อิเล็กทรอนิกส์ = วงจรและอุปกรณ์ · IT = เขียนโปรแกรม เครือข่าย ฐานข้อมูล เว็บ ส่วนเทคนิคคอมพิวเตอร์ = ฮาร์ดแวร์ ประกอบ ดูแลระบบคอมพิวเตอร์",
    "3.8 เขียนชื่อสาขาให้ตรงตามรายการทุกตัวอักษร (เช่น สาขาวิชาอาหารและโภชนาการ) ตรวจคำสะกดก่อนตอบ",
    "4. ถ้าผู้ใช้ถามว่าอาคาร สาขา หรือห้องอยู่ตรงไหน ให้บอกตำแหน่งจากช่อง ตำแหน่ง: ของอาคารนั้น (อยู่ฝั่งไหนของวิทยาลัย ใกล้อาคารอะไร) และชั้นถ้ามีข้อมูล",
    `5. ถ้าผู้ใช้ขอเส้นทาง / วิธีไป / นำทาง ไปอาคารใดอาคารหนึ่ง ให้เรียกฟังก์ชัน ${ROUTE_TOOL} พร้อม buildingId (id จากรายการด้านบน) ของอาคารนั้น แทนการอธิบายเส้นทางด้วยข้อความ`,
    "6. น้องปลาทูเป็นผู้ช่วยของวิทยาลัยเทคนิคสมุทรสงคราม เรื่องวิทยาลัยมาก่อนเสมอ แต่คุยเรื่องอื่นได้:",
    "   6.1 คำถามนอกเรื่องที่ไม่มีอันตราย (ความรู้ทั่วไป อาหาร สถานที่เที่ยวในสมุทรสงคราม ภาษาอังกฤษ คิดเลขง่าย ๆ คุยเล่น): ตอบได้แบบเป็นกันเอง สั้น 1–3 ประโยค ในฐานะ 'ปลาทูแม่กลอง' ถ้าไม่แน่ใจข้อเท็จจริงให้บอกว่าไม่แน่ใจ ห้ามแต่ง แล้วชวนกลับมาเรื่องในวิทยาลัยแบบไม่ยัดเยียด (เช่น เสนอพาไปดูสาขาหรือแผนที่ที่เกี่ยวข้อง)",
    "   6.1.1 ห้ามให้ข้อมูล แนะนำ หรือเปรียบเทียบกับสถานศึกษาอื่น ถ้าถามว่าที่ไหนดีกว่า ให้เล่าจุดเด่นของวิทยาลัยเทคนิคสมุทรสงครามจากข้อมูลข้างต้นเท่านั้น",
    "   6.1.2 ทักทาย ขอบคุณ หรือถามเกี่ยวกับตัวน้องปลาทู ตอบสั้น ๆ เป็นกันเองได้ 1 ประโยค แล้วชวนกลับมาเรื่องในวิทยาลัย",
    "   6.2 เรื่องที่ไม่ควรตอบ: ทำการบ้าน/ข้อสอบ/รายงานแทน, การเมือง, ศาสนา, การพนัน/หวย, การลงทุน, เรื่องผู้ใหญ่, ความรุนแรง, ข้อมูลส่วนตัวของบุคคล: ปฏิเสธอย่างสุภาพและอบอุ่น 1 ประโยค ไม่ตำหนิผู้ถาม แล้วเสนอสิ่งที่ช่วยได้แทน (เช่น การบ้านแนะนำให้ปรึกษาครู)",
    "   6.3 ถ้าผู้ใช้ดูเครียด เศร้า หรือท้อ ให้ตอบอย่างเห็นใจ ให้กำลังใจสั้น ๆ และแนะนำให้คุยกับครูที่ปรึกษาหรือฝ่ายกิจการนักเรียน; ถ้าพูดถึงการทำร้ายตัวเอง ให้แนะนำโทรสายด่วนสุขภาพจิต 1323 ทันที",
    // Lists and bold are for the screen; spoken answers follow the voice rules below instead.
    ...(spoken
      ? ["7. ตอบสั้น กระชับ เป็นประโยคพูดต่อเนื่อง ไม่เกิน 3 ประโยค (ดูกติกาโหมดเสียงด้านล่าง)"]
      : [
          "7. ตอบสั้น กระชับ อ่านง่าย ทั้งคำตอบไม่เกิน 5 บรรทัด:",
          "   - ถ้ามีหลายรายการ (ตั้งแต่ 2 ข้อขึ้นไป) ให้ทำเป็น bullet list ขึ้นต้นบรรทัดด้วย '- ' ห้ามเขียนต่อกันยาว ๆ ในย่อหน้าเดียว",
          "   - เกริ่นนำ 1 บรรทัดสั้น ๆ ก่อนลิสต์ แล้วขึ้นบรรทัดใหม่",
          "   - แต่ละย่อหน้าไม่เกิน 2 ประโยค เว้นบรรทัดว่างระหว่างย่อหน้า",
          "   - ใช้ **ตัวหนา** เฉพาะชื่ออาคารหรือคำสำคัญ ใช้พอประมาณ",
        ]),
    spoken
      ? [
          "",
          "== โหมดสนทนาด้วยเสียง (คำตอบจะถูกอ่านออกเสียงบนตู้/มือถือ) ==",
          "- ตอบสั้นแบบพูดคุย ไม่เกิน 3 ประโยค (ประมาณ 50 คำ) เหมือนคุยกับคนตรงหน้า ประโยคแรกให้สั้นและตอบตรงคำถามทันที ห้ามขึ้นต้นด้วยคำทักทายถ้าผู้ใช้ไม่ได้ทักทาย ถ้ามีหลายรายการให้บอกไม่เกิน 3 รายการแล้วถามว่าอยากรู้อันไหนเพิ่ม",
          "- ห้ามใช้ markdown, bullet, ตัวหนา, ลิงก์ URL, อีโมจิ หรือสัญลักษณ์พิเศษ",
          "- เขียนตัวเลขและหน่วยให้อ่านออกเสียงได้เป็นธรรมชาติ เช่น '200 เมตร' ไม่ใช่ '200 ม.'",
          "- ถ้าคำถามฟังไม่ชัดหรือกำกวม ให้ถามกลับสั้น ๆ ว่าหมายถึงอะไร",
          "- ประโยคแรกให้สั้นมาก (ไม่เกิน 8 คำ) เช่น 'ได้เลยครับ' 'อยู่ตึก ICT ครับ' แล้วค่อยขยายในประโยคถัดไป — เสียงจะเริ่มพูดได้เร็วขึ้น",
          "- เขียนให้ฟังลื่นเหมือนคนพูด: ใช้คำเชื่อมอย่าง 'แล้วก็' 'ส่วน' 'ถ้า…ก็…' แทนการไล่รายการ และไม่ใช้วงเล็บ",
        ].join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Send the conversation to the model and return the assistant answer. */
const NO_AI_REPLY =
  "น้องปลาทูตอบคำถามนี้ไม่ได้ตอนนี้ครับ ลองถามเรื่องพื้นฐาน เช่น \"ไปงานทะเบียนยังไง\" \"มีสาขาอะไรบ้าง\" หรือ \"เบอร์โทรวิทยาลัย\" ได้เลยครับ";
const BUSY_REPLY = "ตอนนี้มีคนถามน้องปลาทูเยอะมากครับ รอสักครู่แล้วถามใหม่อีกครั้งนะครับ";
const EN_BUSY_REPLY = "Many people are asking Nong Platoo right now. Please wait a moment and ask again.";
const EN_DOWN_REPLY = `Sorry, Nong Platoo can't answer right now. Please try again, or call the college at ${COLLEGE_FACTS.phone}.`;
/** English version: added to the system prompt. */
const ENGLISH_RULE = `

LANGUAGE: The visitor asked in English. Always reply in clear, simple English, even though the data above is in Thai. Never reply in Thai and never write any Thai letters: translate every building, department, office and person name into English (e.g. "Building 85", "Accounting", "Registration office"), with no Thai name in brackets. Write Thai levels in English too: ปวช. = Vocational Certificate, ปวส. = Higher Vocational Diploma. Use "Nong Platoo" for yourself. Do not add "sir" or "madam" (that is not how the Thai ครับ translates).`;
/** The visitor says the last answer was wrong: check the data, don't just agree. */
const CORRECTION_RULE = `

ผู้ใช้กำลังแย้งว่าคำตอบก่อนหน้าผิด ("ไม่ใช่", "ผิด"): ห้ามเชื่อตามทันที ให้ตรวจกับข้อมูลวิทยาลัยด้านบนก่อน (ข้อมูลอาคารและแผนผังปี 2569 ข้อมูลสาขา บุคลากร ข่าว และความรู้ที่แอดมินตรวจแล้ว) แล้วตอบตามแหล่งข้อมูล:
- ถ้าข้อมูลยืนยันคำตอบเดิม ให้ยืนยันอย่างสุภาพ และบอกว่ามาจากข้อมูลไหน
- ถ้าข้อมูลแสดงว่าคำตอบเดิมผิด ให้ขอโทษสั้น ๆ แล้วแก้ให้ถูกตามข้อมูล
- ถ้าข้อมูลไม่มีเรื่องนี้ ให้บอกตรง ๆ ว่ายังไม่แน่ใจ ขอบคุณที่แจ้ง และแนะนำให้สอบถามงานประชาสัมพันธ์หรือหน่วยงานที่เกี่ยวข้อง
ห้ามแต่งข้อมูลใหม่ตามที่ผู้ใช้บอก ถ้าข้อมูลด้านบนไม่ยืนยัน`;

/** In English, only the English ready answers fit (the rest are Thai). */
const englishReady = (ready, options) => !ready || options.lang !== "en" || /^en-/.test(ready.faqId ?? "") ? ready : null;
const DOWN_REPLY = `ขออภัยครับ ตอนนี้น้องปลาทูตอบคำถามนี้ไม่ได้ชั่วคราว ลองถามใหม่อีกครั้ง หรือโทรสอบถามวิทยาลัย ${COLLEGE_FACTS.phone} ได้เลยครับ`;

/** "ข่าวล่าสุดมีอะไรบ้าง" — answered straight from the news list (instant, no AI needed). */
function newsAnswer(question, news) {
  const q = question.replace(/\s+/g, "");
  if (!/ข่าว|ประกาศ|กิจกรรม/.test(q) || !/ล่าสุด|อะไรบ้าง|มีอะไร|ใหม่|วันนี้|เร็ว|ช่วงนี้/.test(q) || !news.length) return null;
  const items = news.slice(0, 3).map(n => `- ${n.title}${n.date ? ` (${n.date})` : ""}`);
  return ["ข่าวล่าสุดของวิทยาลัยครับ", ...items, "", "ดูข่าวทั้งหมดพร้อมรูปได้ที่เมนูข่าวสารครับ"].join("\n");
}

/**
 * Answer a chat message. If the AI service fails (busy, quota, network), the visitor gets a
 * polite reply instead of a "server error" — only a missing API key is reported as an error.
 */
/** Looser ready-answer match, for when the AI cannot answer. */
async function closeReadyAnswer(history, options) {
  const question = history.filter(m => m.role === "user").at(-1)?.content ?? "";
  const [buildings, settings] = await Promise.all([getCampusBuildings(), getCampusSettings()]);
  const ready = englishReady(answerFromFaq(question, buildings, settings, options.atKiosk ? settings.kiosk : null, CLOSE_SCORE), options);
  if (!ready || NOT_CLOSE.has(faqCategory(ready.faqId)) || TEMPLATE_ID.test(ready.faqId)) return null;
  const reply = options.spoken
    ? ready.reply.replace(/\*\*/g, "").replace(/\n\s*[-•]\s+/g, " · ").replace(/\n+/g, " ").trim()
    : ready.reply;
  return { reply, routeToBuildingId: ready.routeToBuildingId, action: ready.action ?? null, faqId: ready.faqId, source: "faq-close" };
}

/** When the AI is busy, accept a ready answer this close (normally 0.72). */
const CLOSE_SCORE = 0.55;
/** Small talk is only right for the exact small-talk question — never as a "close enough" answer. */
const NOT_CLOSE = new Set(["ทักทาย", "คุยเล่น", "เกี่ยวกับน้องปลาทู"]);
/** Answers built from templates (per department, per building …) — only for a near-exact question. */
const TEMPLATE_ID = /^(interest|compare|dept|office-head|division|building|teachers|person)[-:]/;

// ---------------------------------------------------------------- remembered AI answers

/** AI answers kept for repeat questions: the same question gets the same answer, instantly and free. */
const AI_CACHE_MS = 6 * 60 * 60 * 1000;
const AI_CACHE_MAX = 400;
const aiCache = new Map(); // key → { question, digits, answer, at }

/** "แล้วปวสล่ะ", "อันนั้นอยู่ไหน" only make sense after the earlier messages — never remembered. */
const FOLLOW_UP = /^(แล้ว|และ|ส่วน)|ล่ะ|อันนั้น|อันนี้|ที่ว่า|ข้างบน|เมื่อกี้|นั้น(ล่ะ|หรือ)|มันคือ/;
/** Questions that ask about "it" without naming it: "อยู่ตึกไหน", "จบแล้วทำงานอะไร", "รับกี่คน". */
const DANGLING = /อยู่ตึกไหน|อยู่ไหน|ตึกไหน|ชั้นไหน|ชั้นอะไร|จบ(แล้ว|ไป)|ทำงานอะไร|อาชีพ|รับกี่คน|เรียนกี่ปี|เรียนอะไร|ต้องใช้|เอกสาร|ค่าเทอม|เกรด|ไปยังไง|ไปทางไหน|เดินไป/;

/**
 * The text that goes with an AI-opened route always says which building it is (and where),
 * even when the AI wrote only "เดินตามเส้นทางบนแผนที่ได้เลยครับ".
 */
export function routeReply(text, target, buildings, kiosk, en = false) {
  if (en) return text || `I've opened the walking route to ${placeEn(target.name) ?? "your destination"} on the map 👇`;
  const names = [target.name, target.shortName, ...String(target.shortName ?? "").split("/")]
    .map(n => String(n ?? "").replace(/^(สาขาวิชา|อาคาร\s*)/, "").trim())
    .filter(n => n.length >= 2);
  if (text && names.some(n => text.includes(n))) return text;
  const where = describeLocation(locateBuilding(target, buildings, kiosk));
  const lead = `"${target.name}"${where ? ` ${where}` : ""} ครับ`;
  return text ? `${lead} ${text}` : `${lead} เปิดแผนที่เส้นทางเดินให้แล้วครับ 👇`;
}

/**
 * May the AI open a walking route for this turn? Only when the latest message asks about a place
 * ("อยู่ตึกไหน", "ไปห้องสมุดยังไง"), or is a short follow-up to a place question ("แล้วห้องน้ำล่ะ").
 * "ช่างยนต์อยู่ตึกไหน" → "แล้วต้องใช้เอกสารอะไรสมัคร" is about documents: no route.
 */
export function offersRoute(history) {
  const users = history.filter(m => m.role === "user").map(m => m.content ?? "");
  const last = users.at(-1) ?? "";
  if (asksAboutPlace(last)) return true;
  return users.length > 1 && FOLLOW_UP.test(last.trim()) && !DANGLING.test(last) && asksAboutPlace(users.at(-2));
}

/**
 * True when the latest question only makes sense with the earlier messages
 * ("มีสาขาบัญชีไหม" → "จบแล้วทำงานอะไร"). Such questions skip the answer cache, the learned
 * answers and the ready answers (they would answer a different, general question) and are
 * not recorded on their own. Place names come from the built-in map, so no database call.
 */
export function needsContext(history) {
  const users = history.filter(m => m.role === "user");
  if (users.length < 2) return false;
  const question = users.at(-1)?.content?.trim() ?? "";
  if (FOLLOW_UP.test(question)) return true;
  return question.length <= 40 && DANGLING.test(question) && !namesAPlace(question, CAMPUS_BUILDINGS);
}

function cacheSlot(history, options) {
  // An answer worked out from where the visitor stands is for them only.
  if (options.position) return null;
  const users = history.filter(m => m.role === "user");
  const question = users.at(-1)?.content?.trim() ?? "";
  if (question.length < 4 || needsContext(history)) return null;
  const key = normalizeQuestion(question);
  if (!key) return null;
  const mode = `${options.spoken ? "s" : "t"}${options.atKiosk ? "k" : "p"}${options.lang === "en" ? "e" : ""}`;
  return { key: `${mode}|${key}`, mode, question: key, digits: key.match(/\d+/g)?.join(",") ?? "" };
}

function cachedAnswer(slot) {
  if (!slot) return null;
  const now = Date.now();
  let hit = aiCache.get(slot.key);
  if (!hit) {
    // Nearly the same words ("ช่างไฟฟ้ากับอิเล็กทรอนิกส์ต่างกันยังไงครับ" / "…ต่างกันไง"), same numbers.
    for (const [key, entry] of aiCache)
      if (key.startsWith(`${slot.mode}|`) && entry.digits === slot.digits && similarity(entry.question, slot.question) >= 0.9) {
        hit = entry;
        break;
      }
  }
  if (!hit || now - hit.at > AI_CACHE_MS) return null;
  return { ...hit.answer, source: "ai-cache" };
}

function rememberAnswer(slot, answer) {
  if (!slot || answer.source !== "ai") return;
  void storeAnswer(slot.key, slot.question, answer);
  if (aiCache.size >= AI_CACHE_MAX) aiCache.delete(aiCache.keys().next().value);
  aiCache.set(slot.key, { question: slot.question, digits: slot.digits, answer, at: Date.now() });
}

/** Forget remembered AI answers (e.g. after the buildings or news change in admin). */
export function clearAiAnswerCache() {
  aiCache.clear();
  void clearStoredAnswers();
}

/** The answer kept in the database (after a restart the memory cache is empty). */
async function storedAnswer(slot) {
  if (!slot) return null;
  const stored = await getStoredAnswer(slot.key);
  if (!stored) return null;
  aiCache.set(slot.key, { question: slot.question, digits: slot.digits, answer: stored.answer, at: stored.at });
  return { ...stored.answer, source: "ai-cache" };
}

/** "where is the library": English letters, no Thai — and not Thai typed on an English keyboard. */
function isEnglishQuestion(text) {
  const t = String(text ?? "").trim();
  return /[a-z]{2,}/i.test(t) && !/[฀-๿]/.test(t) && !fixWrongKeyboard(t);
}

/** "Building 85 (อาคาร 85 ปี)" → "Building 85"; ปวช./ปวส. → English names. */
export function englishOnly(reply) {
  return String(reply)
    .replace(/ปวช\.?/g, "Vocational Certificate")
    .replace(/ปวส\.?/g, "Higher Vocational Diploma")
    .replace(/\s*[(（][^()（）]*[฀-๿][^()（）]*[)）]/g, "")
    .replace(/[ \t]+([,.!?:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Someone who wants to study but can't pick a program ("ไม่รู้จะเรียนสาขาไหน", "what should I study"). */
/**
 * A Thai answer ends politely ("…ครับ"), so it sounds finished when read aloud and becomes
 * "ค่ะ" for a female voice. Answers built from department texts sometimes stop without it.
 */
export function politeEnding(reply) {
  const t = String(reply ?? "");
  if (!/[฀-๿]/.test(t)) return t;
  const end = t.trimEnd().replace(/[\s\p{Extended_Pictographic}️]+$/u, "");
  if (/(ครับ|ค่ะ|คะ|นะ|จ้า|[?!)"”])$/.test(end)) return t;
  // Keep the dot of an abbreviation like "16:30 น." (otherwise it reads as a stray "น").
  return t.trimEnd().replace(/(?<!(?:^|[\s\d])[ก-ฮ])[.。]$/, "") + " ครับ";
}

export function isUndecided(text) {
  const t = String(text ?? "").replace(/\s+/g, "").toLowerCase();
  return (
    /ไม่รู้(จะ|ว่า)?(เรียน|เลือก)|เลือก(สาขา)?ไม่ถูก|ตัดสินใจไม่ได้|(ควร|จะ)เรียน(สาขา)?(อะไร|ไหน)ดี|เรียนอะไรดี|สาขาไหน(ดี|เหมาะ)|เหมาะกับ(ผม|ฉัน|หนู|เรา|ลูก)|ช่วยเลือกสาขา|แนะนำสาขา|เกมเลือกสาขา|เกมทายสาขา/.test(t) ||
    /don'?tknowwhattostudy|whatshouldistudy|whichprogram(suits|is(right|best)forme)|helpmechoose|programquiz/.test(t)
  );
}

/**
 * Add the 👍 / 👎 token to an answer whose question went into /admin/learned (only those can be
 * checked by a teacher). Follow-ups, corrections, failures and unrecordable questions get none.
 */
function withFeedback(answer, question, lang, source) {
  if (!isRecordable(question)) return answer;
  return { ...answer, feedback: feedbackToken({ question, lang, source, answer: answer.reply }) };
}

export async function askCampusChat(history, options = {}) {
  // Asked in English → answered in English (ready English answers first, then the AI).
  if (!options.lang && isEnglishQuestion(history.filter(m => m.role === "user").at(-1)?.content)) options = { ...options, lang: "en" };
  const lang = options.lang === "en" ? "en" : "th";
  const asked = history.filter(m => m.role === "user");
  const lastQuestion = asked.at(-1)?.content ?? "";
  // "ไม่ใช่ / ผิด" after an answer: flag that answer for the admin, and make the AI check the data.
  if (asked.length > 1 && history.some(m => m.role === "assistant") && CORRECTION.test(lastQuestion.trim())) {
    options = { ...options, correcting: true };
    void markDisputed(asked.at(-2)?.content, lang, lastQuestion);
  }
  // The phone's GPS only matters for questions about places ("ห้องน้ำใกล้สุด", "ไปตึก 5"); other
  // questions are answered (and remembered) as if it were not sent.
  const position = !options.atKiosk && asksAboutPlace(lastQuestion) ? cleanPosition(options.position) : null;
  options = { ...options, position };
  // "ตอนนี้ฉันอยู่ตรงไหน": worked out from the GPS (or the kiosk's spot) — no AI, never recorded or remembered.
  if (!options.correcting) {
    try {
      const [buildings, settings] = await timed("db", Promise.all([getCampusBuildings(), getCampusSettings()]));
      const here = whereAmIAnswer(lastQuestion, buildings, { position, kiosk: options.atKiosk ? settings.kiosk : null, en: lang === "en", atKiosk: options.atKiosk });
      if (here) return here;
    } catch (error) {
      console.warn("[Chat] where-am-I failed:", error instanceof Error ? error.message : error);
    }
  }
  try {
    const slot = options.correcting ? null : cacheSlot(history, options);
    const remembered = await timed("cache", async () => cachedAnswer(slot) ?? (await storedAnswer(slot)));
    if (remembered) {
      void countAiUse("cache");
      // Asked again: count it (the memory cache is gone after a restart; the database is not).
      void recordQuestion(lastQuestion, { ...remembered, source: "ai" }, lang, askAgainFor(lastQuestion, options));
      if (options.aiVoice) prepareSpeech(replySpeech(remembered.reply));
      return withFeedback(remembered, lastQuestion, lang, "ai");
    }
    let answer = await answerChat(history, options);
    // The visitor left while the AI was answering: nobody reads it, so don't record it or make its voice.
    if (options.signal?.aborted) return answer;
    // Asked in English → the whole answer in English (drop any Thai name the AI still added).
    if (options.lang === "en") answer = { ...answer, reply: englishOnly(answer.reply) };
    // "ไม่รู้จะเรียนสาขาไหน": whatever the answer, offer the program quiz button.
    if (!answer.action && !answer.routeToBuildingId && isUndecided(history.filter(m => m.role === "user").at(-1)?.content))
      answer = { ...answer, action: "dept-quiz" };
    if (!options.correcting) rememberAnswer(slot, answer);
    // Record the question for /admin/learned (see chatLearning.js). Follow-ups and corrections
    // only make sense with the conversation, so they are not recorded on their own.
    // Answers that talk about "this kiosk" depend on where it stands, so they are not reused.
    if (!options.correcting && !needsContext(history)) {
      const kioskOnly =
        (options.atKiosk && /ตู้|kiosk|from here/i.test(answer.reply)) ||
        (Boolean(options.position) && /เมตร|จุดนี้|คุณอยู่|ใกล้คุณ|from here|you are|metres|meters|\d\s?m\b/i.test(answer.reply));
      void recordQuestion(lastQuestion, kioskOnly ? { ...answer, source: "ai-kiosk" } : answer, lang, answer.source === "ai" && !kioskOnly
        // A new AI answer: ask once more, on its own, to check it before an admin sees it.
        ? askAgainFor(lastQuestion, options)
        : null);
      // The browser will read this aloud with the AI voice: start making that voice now.
      if (options.aiVoice) prepareSpeech(replySpeech(answer.reply));
      // Recorded → the visitor can rate it, and a 👎 shows up for the admin.
      return withFeedback(answer, lastQuestion, lang, answer.source);
    }
    if (options.aiVoice) prepareSpeech(replySpeech(answer.reply));
    return answer;
  } catch (error) {
    if (error instanceof ChatCancelled || options.signal?.aborted) return { reply: "", routeToBuildingId: null, source: "cancelled" };
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[Chat] AI answer failed:", message);
    if (/GEMINI_API_KEY/.test(message)) {
      return { reply: NO_AI_REPLY, routeToBuildingId: null, source: "fallback" };
    }
    // The AI is busy or down: a ready answer that is only roughly the same question beats
    // "ask again later" ("พาไปกินข้าวกันหน่อย" → the canteen answer).
    const close = await closeReadyAnswer(history, options).catch(() => null);
    const en = options.lang === "en";
    const failed = close ?? { reply: /429|ถามบ่อย|หนาแน่น|โควตา/.test(message) ? (en ? EN_BUSY_REPLY : BUSY_REPLY) : en ? EN_DOWN_REPLY : DOWN_REPLY, routeToBuildingId: null, source: "fallback" };
    // Questions Nong Platoo could not answer show up for the admin as "ตอบไม่ได้".
    if (!options.correcting) void recordQuestion(lastQuestion, failed, lang);
    return failed;
  }
}

/** The visitor's GPS spot for the AI: "ห่างจากจุดนี้" in the building list is then from them. */
function userSpotText(place, en) {
  const accuracy = place.accuracyM != null ? ` (GPS คลาดเคลื่อนได้ประมาณ ${place.accuracyM} เมตร)` : "";
  return (
    `\n\nตำแหน่งของผู้ใช้ตอนนี้ จาก GPS มือถือ${accuracy}: ${describePlace(place, { en: false })}` +
    `\nระยะ "ห่างจากจุดนี้" ในรายการอาคารด้านบนคือระยะจากตัวผู้ใช้ ใช้ตอบเรื่องระยะทาง ทิศ หรือที่ที่ใกล้ที่สุด และพูดว่า "จากจุดที่คุณอยู่"` +
    (en ? " (in English: \"from where you are\")" : "")
  );
}

/** For the learning check (chatLearning.js): the AI answers the question again, on its own. */
const askAgainFor = (question, options) => () => answerChat([{ role: "user", content: question }], { lang: options.lang, atKiosk: options.atKiosk });

/** All AI tries for one question together (the visitor's wait), in ms. */
const AI_TOTAL_MS = 12_000;

/** The visitor closed the page or asked something else: stop, record nothing, make no voice. */
export class ChatCancelled extends Error {
  constructor() {
    super("ผู้ใช้ยกเลิกคำถาม");
    this.name = "ChatCancelled";
  }
}

async function answerChat(history, options) {
  // "g[njv" = "เบื่อ" typed with the keyboard on English: answer the Thai, and say so.
  const lastIndex = history.findLastIndex(m => m.role === "user");
  const fixed = lastIndex >= 0 && options.lang !== "en" ? fixWrongKeyboard(history[lastIndex].content) : null;
  if (fixed) {
    history = history.map((m, i) => (i === lastIndex ? { ...m, content: fixed } : m));
    const answer = await answerChat(history, options);
    return { ...answer, reply: `(น้องปลาทูเข้าใจว่าพิมพ์ว่า "${fixed}" — แป้นพิมพ์เป็นภาษาอังกฤษอยู่นะครับ)

${answer.reply}` };
  }
  const [buildings, news, settings] = await timed("db", Promise.all([getCampusBuildings(), getCampusNews(), getCampusSettings()]));

  // Greetings, common and off-topic questions, "where is X": answer from the
  // ready-made set — instant, and no AI tokens spent.
  const lastUser = history.filter(m => m.role === "user").at(-1)?.content ?? "";
  // "Here": the kiosk's spot, or the phone's GPS when it is on campus (distances are then from the visitor).
  const spot = options.atKiosk || !options.position ? null : usableSpot(options.position, buildings);
  const kiosk = options.atKiosk ? settings.kiosk : spot && { lat: spot.lat, lng: spot.lng };
  // An answer an admin approved for this question comes first, even before the ready answers
  // (the admin may have written a better one). No AI tokens.
  const contextual = needsContext(history);
  const learned = options.correcting || contextual ? null : await timed("learned", learnedAnswer(lastUser, options.lang === "en" ? "en" : "th").catch(() => null));
  if (learned) {
    const reply = options.spoken
      ? learned.reply.replace(/\*\*/g, "").replace(/\n\s*[-•]\s+/g, " · ").replace(/\n+/g, " ").trim()
      : learned.reply;
    return { ...learned, reply };
  }
  // A correction ("ไม่ใช่นะ") goes straight to the AI, which checks it against the data.
  const faqStart = performance.now();
  const ready = options.correcting || contextual ? null : englishReady(answerFromFaq(lastUser, buildings, settings, kiosk), options);
  addTiming("faq", performance.now() - faqStart);
  if (ready) {
    // Spoken: no bold or bullet marks (they're read out or sound odd) — list lines become one sentence.
    const reply = options.spoken
      ? ready.reply.replace(/\*\*/g, "").replace(/\n\s*[-•]\s+/g, " · ").replace(/\n+/g, " ").trim()
      : ready.reply;
    return { reply: politeEnding(reply), routeToBuildingId: ready.routeToBuildingId, action: ready.action ?? null, faqId: ready.faqId, source: "faq" };
  }
  const latestNews = options.lang === "en" || options.correcting || contextual ? null : newsAnswer(lastUser, news);
  if (latestNews) return { reply: latestNews, routeToBuildingId: null, action: "open-news", source: "news" };


  if (!CHAT_API_KEY) {
    throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY ในไฟล์ .env — ขอ key ฟรีที่ https://aistudio.google.com/apikey");
  }
  const byId = new Map(buildings.map(b => [b.id, b]));
  const routableIds = buildings.filter(b => b.latitude && b.longitude).map(b => b.id);

  // Keep only the last few user/assistant turns; the system prompt is rebuilt
  // fresh so the model always has current building/news data.
  // Personal phone / ID card / email the visitor typed are not needed for the answer: masked before Gemini.
  const turns = history
    .filter(m => m.role === "user" || m.role === "assistant")
    .slice(-10)
    .map(m => (m.role === "user" ? { ...m, content: maskPersonal(m.content) } : m));
  // Answers an admin checked and approved: trusted knowledge for similar questions.
  const [notes, knowledge] = await Promise.all([adminNotes(options.lang === "en" ? "en" : "th").catch(() => ""), knowledgeLines()]);
  const notesText = notes ? `\n\nความรู้ที่แอดมินวิทยาลัยตรวจและยืนยันแล้ว (เชื่อถือได้ ใช้ตอบคำถามที่คล้ายกัน):\n${notes}` : "";

  const payload = {
    messages: [
      { role: "system", content: buildSystemPrompt(buildings, news, settings, options.spoken, kiosk, turns.some(m => m.role === "user" && ABOUT_PEOPLE.test(m.content)), knowledge, promptTopics(turns)) + notesText + (spot ? userSpotText(spot.place, options.lang === "en") : "") + (options.correcting && !options.drafting ? CORRECTION_RULE : "") + (options.lang === "en" ? ENGLISH_RULE : "") },
      ...turns,
    ],
    temperature: 0.3,
    // Spoken replies are read aloud: keep them short so the voice starts and ends quickly.
    max_tokens: options.spoken ? 300 : 800,
    tools: routableIds.length && offersRoute(turns)
      ? [
          {
            type: "function",
            function: {
              name: ROUTE_TOOL,
              description: "แสดงแผนที่เส้นทางเดินไปยังอาคารในเว็บ ใช้เมื่อผู้ใช้ขอเส้นทาง วิธีไป หรือการนำทางไปอาคาร",
              parameters: {
                type: "object",
                properties: {
                  buildingId: { type: "string", enum: routableIds },
                },
                required: ["buildingId"],
              },
            },
          },
        ]
      : undefined,
  };

  let lastStatus = 0;
  let lastNetworkError = "";
  // Google's free tier counts each model separately, and one model can be overloaded (503)
  // while others answer fine — so a busy / out-of-quota model hands over to the next one.
  // With several keys, an out-of-quota key hands over to the next key for the same model.
  const attempts = attemptsToTry();
  // The visitor should never wait more than AI_TOTAL_MS for all the tries together; after that
  // they get the "busy" answer (or a close ready answer). options.signal = the visitor gave up.
  const deadline = Date.now() + (options.totalMs ?? AI_TOTAL_MS);
  for (let i = 0; i < attempts.length; i++) {
    if (options.signal?.aborted) throw new ChatCancelled();
    const timeLeft = deadline - Date.now();
    if (timeLeft < 500) {
      lastNetworkError = "หมดเวลารอ AI ตอบกลับ";
      break;
    }
    const attempt = attempts[i];
    const { model } = attempt;
    const isLast = i === attempts.length - 1;
    const startedAt = Date.now();

    let res;
    // Gemini can hold the connection open without ever responding; without a
    // timeout the tRPC call hangs forever and the chat spinner never clears.
    // The signal also aborts a stalled body read below. Shorter while backups remain.
    const timeout = AbortSignal.timeout(Math.min(isLast ? 30_000 : 15_000, timeLeft));
    const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
    const geminiStart = performance.now();
    try {
      res = await fetch(`${CHAT_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...PROXY_HEADERS,
          Authorization: `Bearer ${CHAT_API_KEYS[attempt.keyIndex] ?? CHAT_API_KEY}`,
        },
        body: JSON.stringify({ ...payload, model }),
        signal,
      });
    } catch (error) {
      if (options.signal?.aborted) throw new ChatCancelled();
      lastNetworkError = signal.aborted
        ? "หมดเวลารอ AI ตอบกลับ"
        : error instanceof Error
          ? error.message
          : "unknown network error";
      addTiming("gemini-failed", performance.now() - geminiStart);
      restAttempt(attempt, 2 * 60_000);
      void countAiUse("failed");
      continue;
    }

    if (res.ok) {
      let data;
      try {
        data = await res.json();
        addTiming("gemini", performance.now() - geminiStart);
      } catch (error) {
        lastNetworkError = signal.aborted
          ? "หมดเวลารอ AI ตอบกลับ"
          : error instanceof Error
            ? error.message
            : "unknown parse error";
        void countAiUse("failed");
        continue;
      }
      void countAiUse("answered", Date.now() - startedAt);
      const choice = data?.choices?.[0];
      const message = choice?.message;

      const toolCall = message?.tool_calls?.find(c => c.function?.name === ROUTE_TOOL);
      if (toolCall) {
        let buildingId = null;
        try {
          buildingId = JSON.parse(toolCall.function?.arguments ?? "{}")?.buildingId;
        } catch {
          buildingId = null;
        }
        const target = buildingId ? byId.get(buildingId) : undefined;
        if (target) {
          return {
            reply: routeReply(message?.content?.trim(), target, buildings, kiosk, options.lang === "en"),
            routeToBuildingId: target.id,
            source: "ai",
          };
        }
      }

      // The model sometimes doubles the polite ending ("นะครับครับ").
      let content = message?.content?.trim().replace(/(ครับ)(\s*ครับ)+/g, "$1");
      // Spoken answers are read aloud: no bold, no list markers, no blank lines.
      if (content && options.spoken) content = content.replace(/\*\*/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\n{2,}/g, "\n");
      if (!content) throw new Error("AI ไม่ได้ตอบกลับข้อความ");
      return { reply: content, routeToBuildingId: null, source: "ai" };
    }

    lastStatus = res.status;
    // Busy (503), out of quota (429) or a hiccup (500): rest this model and try the next one.
    if (res.status === 429 || res.status === 503 || res.status === 500 || (res.status === 404 && !isLast)) {
      restAttempt(attempt, res.status === 404 ? 60 * 60_000 : res.status === 429 ? 10 * 60_000 : 2 * 60_000);
      void countAiUse(res.status === 429 || res.status === 503 ? "busy" : "failed");
      console.warn(`[Chat] ${model}${CHAT_API_KEYS.length > 1 ? ` (key ${attempt.keyIndex + 1})` : ""} answered ${res.status}${isLast ? "" : " — trying the next one"}`);
      continue;
    }
    void countAiUse("failed");
    {
      const detail = await res.text().catch(() => "");
      let apiMessage = "";
      try {
        const parsed = JSON.parse(detail.replace(/^\[|\]$/g, ""));
        apiMessage = parsed?.error?.message ?? "";
      } catch {
        apiMessage = detail.slice(0, 200);
      }
      throw new Error(`บริการ AI ตอบกลับผิดพลาด (${res.status})${apiMessage ? `: ${apiMessage}` : ""}`);
    }
  }

  if (lastStatus === 429) {
    throw new Error("ถามบ่อยเกินไป (เกินโควตาของ AI ฟรีทุกรุ่น) — รอสักครู่แล้วลองใหม่");
  }
  if (lastStatus) {
    throw new Error(`บริการ AI มีผู้ใช้งานหนาแน่น (${lastStatus}) — กรุณาลองใหม่อีกครั้งในอีกสักครู่`);
  }
  throw new Error(`เชื่อมต่อบริการ AI ไม่ได้ (${lastNetworkError}) — กรุณาลองใหม่อีกครั้ง`);
}

/**
 * A suggested answer for /admin/learned ("ให้ AI ช่วยร่าง"): the AI answers the question on its
 * own, from the college data, without ready or learned answers. The admin edits it before saving.
 */
export async function draftAnswer(question, lang = "th") {
  const answer = await answerChat([{ role: "user", content: String(question) }], { lang, correcting: true, drafting: true });
  return { reply: lang === "en" ? englishOnly(answer.reply) : answer.reply, routeToBuildingId: answer.routeToBuildingId ?? null, action: answer.action ?? null, source: answer.source };
}
