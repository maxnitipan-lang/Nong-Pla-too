// "ตอนนี้ฉันอยู่ตรงไหน": where the visitor is on campus, from the phone's GPS (or the kiosk's spot).
//
// The phone sends its position with a chat question only when the visitor turned location on
// (web/js/app.js). It is used for that one answer: never stored, never put in the remembered answers.

import { FOOTBALL_FIELD_AREA } from "../shared/campusAreas.js";
import { COMPASS_EN, placeEn } from "../shared/placeNamesEn.js";
import { campusCentre, compass, distanceM, pointOf, roundM } from "./buildingLocation.js";

/** A point this far outside the outermost buildings still counts as "in the college". */
const CAMPUS_MARGIN_M = 40;
/** Closer than this to a building pin: "at" that building rather than "near" it. */
const AT_BUILDING_M = 20;
/** A second building this close is mentioned too. */
const SECOND_MAX_M = 60;
/** GPS worse than this (indoors, just switched on): say the answer is rough. */
const ROUGH_GPS_M = 50;
/** GPS this bad tells nothing on a campus this size. */
const USELESS_GPS_M = 300;
const CENTRE_RADIUS_M = 45;

const COMPASS_TH = ["ทิศเหนือ", "ทิศตะวันออกเฉียงเหนือ", "ทิศตะวันออก", "ทิศตะวันออกเฉียงใต้", "ทิศใต้", "ทิศตะวันตกเฉียงใต้", "ทิศตะวันตก", "ทิศตะวันตกเฉียงเหนือ"];
const toEnglish = direction => COMPASS_EN[COMPASS_TH.indexOf(direction)] ?? direction;

/** "Where am I?" in Thai or English (not "where is the library"). */
const WHERE_AM_I = [
  /(ฉัน|ผม|หนู|เรา|ตัวเอง|กู|ข้า|เค้า|ตอนนี้)(ตอนนี้)?อยู่(ที่|ตรง|ตึก|อาคาร|จุด|โซน|ส่วน|บริเวณ|แถว)?(ไหน|ใด)/,
  /(ที่นี่|ตรงนี้|แถวนี้)(คือ|เป็น)?(ที่|ตรง|ตึก|อาคาร)?(ไหน|อะไร)/,
  /(ตึก|อาคาร)นี้(คือ|เป็น|ชื่อ)?(ตึก|อาคาร)?(ไหน|อะไร)/,
  /นี่(คือ)?(ตึก|อาคาร)(ไหน|อะไร)/,
  /(ตำแหน่ง|พิกัด)(ของ)?(ฉัน|ผม|หนู|เรา|ตัวเอง|ปัจจุบัน)/,
  /\bwhere\s+(am\s+i|are\s+we)\b/i,
  /\bmy\s+(current\s+)?(location|position)\b/i,
  /\bwhat\s+(building|place)\s+is\s+this\b/i,
];

export function isWhereAmI(question) {
  const t = String(question ?? "").replace(/\s+/g, " ").trim();
  const thai = t.replace(/\s+/g, "");
  return WHERE_AM_I.some(re => re.test(re.flags.includes("i") ? t : thai));
}

/** Questions where the answer can depend on where the visitor stands ("ห้องน้ำใกล้สุด", "ไปตึก 5"). */
const ABOUT_PLACE = /ไหน|ไป|ใกล้|ไกล|ทาง|เดิน|ห่าง|ตรงนี้|ที่นี่|แถวนี้|where|near|far|way|walk|get to|how do i go/i;
export const asksAboutPlace = question => ABOUT_PLACE.test(String(question ?? ""));

/** { lat, lng, accuracy? } from the browser, or null when it is not a usable position. */
export function cleanPosition(position) {
  if (!position || typeof position !== "object") return null;
  const lat = Number(position.lat);
  const lng = Number(position.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const accuracy = Number(position.accuracy);
  return { lat, lng, accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null };
}

function insidePolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ai, bi] = polygon[i];
    const [aj, bj] = polygon[j];
    if (bi > p.lng !== bj > p.lng && p.lat < ((aj - ai) * (p.lng - bi)) / (bj - bi) + ai) inside = !inside;
  }
  return inside;
}

/** Is the point inside the box around all buildings (plus a margin)? */
function onCampus(here, points) {
  const lat = points.map(p => p.lat);
  const lng = points.map(p => p.lng);
  const mLat = CAMPUS_MARGIN_M / 111_320;
  const mLng = mLat / Math.cos((here.lat * Math.PI) / 180);
  return (
    here.lat >= Math.min(...lat) - mLat &&
    here.lat <= Math.max(...lat) + mLat &&
    here.lng >= Math.min(...lng) - mLng &&
    here.lng <= Math.max(...lng) + mLng
  );
}

/**
 * Where the point is: on campus or not, the nearest buildings (distance, and which way they are
 * from the visitor), and which part of the campus. null when there is nothing to compare with.
 */
export function placeOf(position, buildings) {
  const here = cleanPosition(position);
  if (!here) return null;
  const pins = buildings.map(b => ({ b, p: pointOf(b) })).filter(x => x.p);
  if (!pins.length) return null;
  const centre = campusCentre(pins.map(x => x.p));
  const nearby = pins
    .map(({ b, p }) => ({ id: b.id, name: b.name, distanceM: distanceM(here, p), direction: compass(here, p) }))
    .sort((a, b) => a.distanceM - b.distanceM);
  const inField = insidePolygon(here, FOOTBALL_FIELD_AREA);
  const field = inField ? nearby.find(n => n.id === "football-field") : null;
  const nearest = field ?? nearby[0];
  const second = nearby.find(n => n !== nearest && n.name !== nearest.name && n.distanceM <= SECOND_MAX_M) ?? null;
  const fromCentre = distanceM(centre, here);
  return {
    onCampus: inField || onCampus(here, pins.map(x => x.p)),
    inField,
    nearest: { ...nearest, distanceM: roundM(nearest.distanceM), at: inField || nearest.distanceM <= AT_BUILDING_M },
    second: second && { ...second, distanceM: roundM(second.distanceM) },
    zone: fromCentre <= CENTRE_RADIUS_M ? "บริเวณกลางวิทยาลัย" : `ฝั่ง${compass(centre, here)}ของวิทยาลัย`,
    zoneEn: fromCentre <= CENTRE_RADIUS_M ? "in the middle of the college" : `on the ${toEnglish(compass(centre, here))} side of the college`,
    awayM: fromCentre,
    accuracyM: here.accuracy == null ? null : Math.round(here.accuracy),
  };
}

const km = m => (m >= 1000 ? `${(m / 1000).toFixed(1)} กม.` : `${roundM(m)} เมตร`);
const kmEn = m => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${roundM(m)} m`);

/** The answer to "where am I", in words. `kioskName`: asked on the kiosk (its spot, not GPS). */
export function describePlace(place, { en = false, kioskName = null } = {}) {
  if (!place) return null;
  if (place.accuracyM != null && place.accuracyM > USELESS_GPS_M) {
    return en
      ? `Your phone's location is still too rough (about ${kmEn(place.accuracyM)} off) to tell where you are. Try again outdoors in a moment.`
      : `ตอนนี้ตำแหน่งจากมือถือยังคลาดเคลื่อนมาก (ประมาณ ${km(place.accuracyM)}) น้องปลาทูเลยบอกไม่ได้ว่าอยู่ตรงไหนครับ ลองออกมาที่โล่งแล้วถามใหม่อีกครั้งนะครับ`;
  }
  if (!place.onCampus) {
    return en
      ? `You are not at the college yet: it is about ${kmEn(place.awayM)} away. Ask again when you arrive and I will tell you where you are on campus.`
      : `ตอนนี้คุณยังไม่ได้อยู่ในวิทยาลัยครับ อยู่ห่างจากวิทยาลัยประมาณ ${km(place.awayM)} มาถึงแล้วถามใหม่ได้เลย น้องปลาทูจะบอกว่าอยู่ตรงไหนของวิทยาลัยครับ`;
  }
  const { nearest, second } = place;
  if (en) {
    const name = placeEn(nearest.name) ?? "a campus building";
    const start = kioskName ? `You are at the ${placeEn(kioskName) ?? "information kiosk"}, ` : "You are ";
    const where = nearest.at ? `${start}at ${name}` : `${start}near ${name} (about ${nearest.distanceM} m to the ${toEnglish(nearest.direction)})`;
    const also = second && placeEn(second.name) ? `, close to ${placeEn(second.name)}` : "";
    const rough = place.accuracyM != null && place.accuracyM > ROUGH_GPS_M ? ` Your GPS is about ${place.accuracyM} m off right now, so this is rough.` : "";
    return `${where}${also}, ${place.zoneEn}.${rough}`;
  }
  const start = kioskName ? `ตอนนี้คุณอยู่ที่${kioskName} ` : "ตอนนี้คุณ";
  const parts = [
    nearest.at
      ? `${start}อยู่ที่${nearest.name}${place.inField ? "" : " หรือข้างๆ อาคารนี้"}`
      : `${start}อยู่ใกล้${nearest.name} (ห่างประมาณ ${nearest.distanceM} เมตร อยู่ทาง${nearest.direction}ของคุณ)`,
    second && `และใกล้กับ${second.name}`,
    `อยู่${place.zone}`,
  ].filter(Boolean);
  const rough =
    place.accuracyM != null && place.accuracyM > ROUGH_GPS_M
      ? ` (ตอนนี้ GPS คลาดเคลื่อนได้ประมาณ ${place.accuracyM} เมตร ถ้าอยู่ในอาคาร ออกมาที่โล่งจะแม่นขึ้นครับ)`
      : "";
  return `${parts.join(" ")}ครับ${rough}`;
}

/** No position: on a phone, ask for location (the button turns GPS on). */
export function noPlaceReply(en = false) {
  return en
    ? "I don't know where you are yet. Tap the button below to turn on location, allow it, then ask me again."
    : "น้องปลาทูยังไม่รู้ตำแหน่งของคุณครับ กดปุ่มด้านล่างเพื่อเปิดตำแหน่ง (GPS) แล้วกดอนุญาต จากนั้นถามใหม่อีกครั้งได้เลยครับ";
}

/**
 * The full answer to "where am I", or null when the question is something else.
 * position = the phone's GPS; kiosk = { name, lat, lng } when asked on the kiosk.
 */
export function whereAmIAnswer(question, buildings, { position = null, kiosk = null, en = false, atKiosk = false } = {}) {
  if (!isWhereAmI(question)) return null;
  const spot = kiosk ? { lat: kiosk.lat, lng: kiosk.lng } : position;
  const place = placeOf(spot, buildings);
  if (!place && atKiosk) {
    // The admin has not set the kiosk's spot yet (ตั้งค่า → ตำแหน่งตู้): no GPS on a kiosk to fall back on.
    const reply = en
      ? "I don't know where this kiosk stands yet (its spot has not been set). The map shows every building around you."
      : "น้องปลาทูยังไม่รู้ว่าตู้นี้ตั้งอยู่ตรงไหนของวิทยาลัยครับ (ผู้ดูแลยังไม่ได้ตั้งตำแหน่งตู้) เปิดแผนที่ดูอาคารรอบๆ ได้เลยครับ";
    return { reply, routeToBuildingId: null, action: "open-map", source: "gps" };
  }
  if (!place) return { reply: noPlaceReply(en), routeToBuildingId: null, action: "enable-gps", source: "gps" };
  const reply = describePlace(place, { en, kioskName: kiosk?.name ?? null });
  return { reply, routeToBuildingId: null, action: place.onCampus ? "open-map" : null, source: "gps" };
}

/**
 * The phone's position when it can stand in for "here" (like the kiosk's spot): on campus and
 * accurate enough. Otherwise null, and answers do not talk about distances from the visitor.
 */
export function usableSpot(position, buildings) {
  const place = placeOf(position, buildings);
  if (!place?.onCampus || (place.accuracyM ?? 0) > USELESS_GPS_M) return null;
  const { lat, lng } = cleanPosition(position);
  return { lat, lng, place };
}
