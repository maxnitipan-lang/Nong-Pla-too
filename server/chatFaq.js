// Ready-made answers, checked before the AI is called.
//
// A question that matches one of these is answered instantly and costs no AI
// tokens:
//   1. "Where is X / how do I get to X" — when the question names exactly one
//      building or department, answer from the building list and open the route.
//   2. The Q&A set in shared/data/chatFaq.json (greetings, college info,
//      off-topic questions…) — matched by similarity, so small wording changes
//      still hit.
// Anything else goes to the AI as before.

import faqData from "../shared/data/chatFaq.json" with { type: "json" };
import { describeLocation, locateBuilding } from "./buildingLocation.js";
import { COLLEGE_FACTS } from "../shared/collegeFacts.js";
import { GENERATED_ENTRIES, teacherAnswer } from "./chatFaqGenerated.js";

/** Hand-written answers first (they win a tie), then the ones built from the data files. */
const ENTRIES = [...faqData.entries, ...GENERATED_ENTRIES];
export const FAQ_ENTRY_COUNT = ENTRIES.length;
const CATEGORY_OF = new Map(ENTRIES.map(e => [e.id, e.category]));
/** The category of a ready answer ("คุยเล่น", "สาขาวิชา" …), by id. */
export const faqCategory = id => CATEGORY_OF.get(id) ?? null;

/** Minimum similarity (0–1) for a Q&A entry to count as the same question. */
export const FAQ_MIN_SCORE = 0.72;
/** Longer messages are usually real questions with details — leave them to the AI. */
const MAX_LENGTH = 80;

/** Lower-case, drop spaces/punctuation/polite particles and unify common Thai variants. */
export function normalizeQuestion(text) {
  return text
    .toLowerCase()
    .replace(/น้องปลาทู|ปลาทู/g, "")
    .replace(/ที่ไหน|ตรงไหน|แถวไหน/g, "ไหน")
    .replace(/อย่างไร|ยังไง|ไง/g, "ยังไง")
    .replace(/มั้ย|มั๊ย|ไหม/g, "ไหม")
    .replace(/ครับผม|ครับ|คับ|ค่ะ|คะ|จ้ะ|จ้า|จ๊ะ|นะ|หน่อย|ด้วย|ๆ/g, "")
    .replace(/[\s.,!?'"“”‘’()\-–—/:;]+/g, "")
    // Typed in a hurry or by voice, tone marks often go missing ("หองนำอยูไหน") — ignore them on both sides.
    .replace(/[็-์]/g, "")
    .replace(/อยุ/g, "อยู");
}

function bigrams(text) {
  const chars = Array.from(text);
  if (chars.length < 2) return chars;
  return chars.slice(0, -1).map((c, i) => c + chars[i + 1]);
}

/** Dice similarity of character pairs — works for Thai, which has no spaces between words. */
export function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const left = bigrams(a);
  const right = new Map();
  for (const g of bigrams(b)) right.set(g, (right.get(g) ?? 0) + 1);
  let shared = 0;
  for (const g of left) {
    const n = right.get(g) ?? 0;
    if (n > 0) {
      shared++;
      right.set(g, n - 1);
    }
  }
  return (2 * shared) / (left.length + bigrams(b).length);
}

function fill(template, settings) {
  return template
    .replace(/\{collegeName\}/g, settings.collegeName)
    .replace(/\{address\}/g, settings.address)
    .replace(/{email}/g, settings.contactEmail || COLLEGE_FACTS.email)
    .replace(/{phone}/g, COLLEGE_FACTS.phone)
    .replace(/{fax}/g, COLLEGE_FACTS.fax);
}

// ---------------------------------------------------------------- buildings

/** These patterns run on normalised text, which has no tone marks — so strip them from the patterns too. */
const plain = re => new RegExp(re.source.replace(/[็-์]/g, ""), re.flags);

/** Words that mean "where is it / take me there". */
// "ยังไง" alone is not about a place ("อยากเรียนช่างยนต์ต้องทำยังไง"), only "ไป…ยังไง" is.
const LOCATION_INTENT = plain(/ไหน|ทางไป|นำทาง|พาไป|^ไป|ไป\S{0,30}ยังไง|เส้นทาง/);
/** Clearly asking how to get somewhere ("ไป…", "ทางไป…", "พาไป…"). */
const GO_INTENT = plain(/^(จะ)?ไป|ทางไป|พาไป|นำทาง|เส้นทาง/);
/** Questions about studying, applying or comparing departments — not "where is it". */
const NOT_LOCATION = plain(/อยากเรียน|สมัคร|ต่างกัน|แตกต่าง|เรียนอะไร|ทำงานอะไร|ค่าเทอม|เหมาะกับ|ดีไหม|น่าเรียน|อันไหน|สาขาไหน|กว่ากัน|ยากกว่า|ง่ายกว่า|ดีกว่า/);
/** Generic words stripped from names so "สาขาวิชาช่างยนต์" also matches "ช่างยนต์". */
const GENERIC = plain(/^(สาขาวิชา|สาขา|หมวดวิชา|อาคาร|ตึก|งาน|ฝ่าย|ห้อง)/);

/** Keys per building object (the building list is cached for a minute, so the same objects come back). */
const keysCache = new WeakMap();
function buildingKeys(building) {
  let keys = keysCache.get(building);
  if (!keys) keysCache.set(building, (keys = computeBuildingKeys(building)));
  return keys;
}

/** Names people may use for a building: full name, pin name, its parts, departments inside. */
function computeBuildingKeys(building) {
  const names = [
    building.name,
    building.name.replace(/\s*ปี$/, ""), // "อาคาร 85 ปี" is also just "อาคาร 85"
    ...building.shortName.split("/"),
    ...(building.departments ?? []).map(d => d.name),
    ...building.floorsDetail.flatMap(f => f.rooms),
  ];
  const keys = new Set();
  const add = key => {
    if (key.length >= 3) keys.add(key);
    const core = key.replace(GENERIC, "");
    if (core.length >= 3) keys.add(core);
  };
  for (const name of names) {
    const key = normalizeQuestion(name);
    add(key);
    // "เมคคาทรอนิกส์และหุ่นยนต์" → also "เมคคาทรอนิกส์", "หุ่นยนต์" (short parts like "อาหาร" are too vague)
    for (const part of key.replace(GENERIC, "").split("และ")) if (part.length >= 6 && part !== key) add(part);
  }
  return Array.from(keys);
}

/**
 * The single building the question is about, or null when none fits or it is
 * ambiguous — e.g. "ก่อสร้าง" is part of two buildings' names, so let the AI ask.
 */
export function findBuildingInQuestion(question, buildings) {
  return findBuildingMatch(question, buildings)?.building ?? null;
}

/** Does the question name any building, department or room at all (even one of several)? */
export function namesAPlace(question, buildings) {
  const text = normalizeQuestion(question);
  return buildings.some(b => buildingKeys(b).some(k => text.includes(k)));
}

/** Like findBuildingInQuestion, plus the (normalised) words that matched. */
function findBuildingMatch(question, buildings) {
  const text = normalizeQuestion(question);
  const keysById = new Map(buildings.map(b => [b.id, buildingKeys(b)]));
  let best = null;
  let tie = false;
  for (const building of buildings) {
    const key = keysById
      .get(building.id)
      .filter(k => text.includes(k))
      .sort((x, y) => y.length - x.length)[0];
    if (!key) continue;
    if (!best || key.length > best.key.length) {
      best = { building, key };
      tie = false;
    } else if (key.length === best.key.length) {
      tie = true;
    }
  }
  if (!best || tie) return null;
  const winner = best;
  // Another building has a longer name that contains the matched words → the question is not specific enough.
  const ambiguous = buildings.some(
    b => b.id !== winner.building.id && keysById.get(b.id).some(k => k !== winner.key && k.includes(winner.key))
  );
  return ambiguous ? null : winner;
}

/** The department or room the matched words refer to, when it is not just the building itself. */
function matchedPlace(building, key) {
  if (normalizeQuestion(building.name).includes(key)) return null;
  const department = (building.departments ?? []).find(d => normalizeQuestion(d.name).includes(key));
  if (department) return { name: department.name, floor: department.floor };
  for (const floor of building.floorsDetail) {
    const room = floor.rooms.find(r => normalizeQuestion(r).includes(key));
    if (room) return { name: room, floor: floor.level };
  }
  return null;
}

/** "…อาคาร 1" + "ครับ" reads better with a space after a number or English word. */
const politely = text => `${text}${/[0-9A-Za-z.)]$/.test(text) ? " " : ""}ครับ`;

function buildingAnswer(question, buildings, kiosk) {
  const text = normalizeQuestion(question);
  if (!LOCATION_INTENT.test(text) || NOT_LOCATION.test(text)) return null;
  const match = findBuildingMatch(question, buildings);
  if (!match) return null;
  const { building, key } = match;
  const routable = Boolean(building.latitude && building.longitude);
  const where = describeLocation(locateBuilding(building, buildings, kiosk)) || `อยู่ในกลุ่ม${building.category}`;
  const place = matchedPlace(building, key);
  // The built-in data only lists floor 1 for every building — mention a floor once real per-floor
  // data has been entered (more than one floor listed), or when it is above floor 1.
  const floorKnown = building.floorsDetail.length > 1 || (place?.floor ?? 0) > 1;
  const floor = place?.floor && building.floors > 1 && floorKnown ? ` ชั้น ${place.floor}` : "";
  const sentences = [
    politely(
      place ? `${place.name} อยู่ที่ **${building.name}**${floor} ซึ่ง${where}` : `**${building.name}** ${where}`
    ),
    routable ? "ผมเปิดเส้นทางเดินให้บนแผนที่แล้วครับ" : "",
  ];
  return {
    reply: sentences.filter(Boolean).join(" "),
    routeToBuildingId: routable ? building.id : null,
    faqId: `building:${building.id}`,
  };
}

// ---------------------------------------------------------------- Q&A set

/** What the question is about: the question minus "where / how / go / room…" words. */
const QUESTION_WORDS = plain(/ห้อง|อยู่|ไหน|ยังไง|ไหม|อยาก|ต้องการ|ขอ|บอก|ทางไป|พาไป|ไป|ที่|มี|คือ|อะไร|เมื่อไร|กี่/g);
const topicOf = text => text.replace(QUESTION_WORDS, "");

/** Character pairs of a text, counted: { counts, size } — for comparing against many texts. */
function pairCounts(text) {
  const counts = new Map();
  const pairs = bigrams(text);
  for (const g of pairs) counts.set(g, (counts.get(g) ?? 0) + 1);
  return { counts, size: pairs.length };
}

/** similarity() for two texts whose pairs were counted in advance (same result, much faster). */
function pairSimilarity(a, b, textA, textB) {
  if (!textA || !textB) return 0;
  if (textA === textB) return 1;
  let shared = 0;
  for (const [g, n] of a.counts) shared += Math.min(n, b.counts.get(g) ?? 0);
  return (2 * shared) / (a.size + b.size);
}

/** Every sample question, normalised once (normalising ~2,000 questions per ask took ~13 ms). */
let questionIndex = null;
const indexOfQuestions = () =>
  (questionIndex ??= ENTRIES.flatMap(entry =>
    entry.questions.map(q => {
      const other = normalizeQuestion(q);
      const otherSubject = topicOf(other);
      return { entry, other, otherSubject, otherDigits: other.match(/\d+/g)?.join(","), pairs: pairCounts(other), subjectPairs: pairCounts(otherSubject) };
    })
  ));

/** Best-matching Q&A entry and its score. */
export function bestFaqMatch(question) {
  const text = normalizeQuestion(question);
  if (!text) return null;
  let best = null;
  const subject = topicOf(text);
  const digits = text.match(/\d+/g)?.join(",");
  const textPairs = pairCounts(text);
  const subjectPairs = pairCounts(subject);
  for (const { entry, other, otherSubject, otherDigits, pairs, subjectPairs: otherSubjectPairs } of indexOfQuestions()) {
    // "ห้องน้ำอยู่ไหน" shares "ห้อง…อยู่ไหน" with "ห้องผออยู่ไหน" — the subject must match too.
    if (subject && otherSubject && pairSimilarity(subjectPairs, otherSubjectPairs, subject, otherSubject) < 0.4) continue;
    // A bare word is too vague for a narrower question: "สมัคร" alone is not "สมัคร รด".
    if (subject && subject.length <= 6 && otherSubject.length - subject.length >= 2 && otherSubject.includes(subject)) continue;
    // Different numbers = a different thing: "อาคาร 85 ปี" is not "อาคาร 8", "ม.3" is not "ม.6".
    if (digits && otherDigits && digits !== otherDigits) continue;
    const score = pairSimilarity(textPairs, pairs, text, other);
    if (!best || score > best.score) best = { entry, score };
  }
  return best;
}

/** A ready-made answer for the latest question, or null to ask the AI. */
export function answerFromFaq(
  question,
  buildings,
  settings,
  /** The kiosk location when asked on the kiosk — answers then say how far it is from here. */
  kiosk = null,
  /** How close a question must be to a ready answer. Lower = looser (used when the AI is busy). */
  minScore = FAQ_MIN_SCORE
) {
  const trimmed = question.trim();
  if (!trimmed || trimmed.length > MAX_LENGTH) return null;

  const match = bestFaqMatch(trimmed);
  // "ไปช่างยนต์ยังไง" asks for the way — never answer it with an entry that isn't about a place
  // ("สมัครเรียนช่างยนต์ยังไง" looks alike but is about applying).
  const text = normalizeQuestion(trimmed);
  const asksTheWay = GO_INTENT.test(text);
  const entryAboutPlace = entry => entry.questions.some(q => GO_INTENT.test(normalizeQuestion(q)) || /ไหน/.test(q));
  if (match && match.score >= minScore && (!asksTheWay || entryAboutPlace(match.entry))) {
    const routeTo =
      match.entry.routeTo && buildings.some(b => b.id === match.entry.routeTo) ? match.entry.routeTo : null;
    return { reply: fill(match.entry.answer, settings), routeToBuildingId: routeTo, faqId: match.entry.id, action: match.entry.action ?? null };
  }
  return teacherAnswer(trimmed) ?? buildingAnswer(trimmed, buildings, kiosk);
}

/** The most-asked ready-made answers as they would be sent (settings filled in) — for making their voice in advance. */
export function readyAnswerTexts(settings, categories = ["ทักทาย", "ข้อมูลวิทยาลัย"]) {
  return ENTRIES.filter(entry => categories.includes(entry.category)).map(entry => fill(entry.answer, settings));
}
