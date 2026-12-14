import {
  buildingSearchText,
  walkMinutes,
  formatDistance,
} from "../directions.js";
import { planCampusRoute } from "/shared/walkNetwork.js";
import { placeEn } from "/shared/placeNamesEn.js";
import { englishKeysToThai } from "/shared/thaiKeyboard.js";
import {
  COLLEGE_FACTS as facts,
  PROGRAMMES,
  PROGRAMMES_AS_OF,
} from "/shared/collegeFacts.js";
import { esc } from "../util.js";
import { addFacilities } from "./facilities.js";
import { ui } from "./template.js";
export { ui };
export let places = [],
  starts = [],
  news = [],
  network = { nodes: [], edges: [] };
let index = [],
  getImage,
  origin;
export function bindData(state, graph, buildingLogo, shareOrigin) {
  ({ places, network } = addFacilities(state.buildings, graph));
  news = state.news;
  getImage = b => b.id === "parking-10" ? "/icons/parking-10.svg" : b.restroom ? "/icons/restroom.svg" : buildingLogo(b);
  origin = shareOrigin;
  index = makeIndex();
  // The kiosk's spot saved in admin (not the gate fallback): routes start here, "คุณอยู่ที่นี่".
  const k = state.kiosk;
  kioskStart =
    k && !k.fallback && Number.isFinite(k.lat) && Number.isFinite(k.lng)
      ? { id: "__kiosk", kiosk: true, name: "คุณอยู่ที่นี่ · " + (k.name || "ตู้น้องปลาทู"), lat: k.lat, lng: k.lng }
      : null;
  starts = [
    ...(kioskStart ? [kioskStart] : []),
    ...network.nodes.filter(n => n.gate || (n.buildingId && find(n.buildingId))),
  ];
}
export let kioskStart = null;
/** Where a route starts unless the visitor picks another spot: the kiosk, else the main gate. */
export const defaultStart = () => kioskStart ?? starts.find(n => n.gate);
export const find = id => places.find(b => b.id === id);
export function photo(b, style = "photo") {
  const img = getImage(b);
  return img && /^(?:\/[^/]|https:\/\/)/.test(img)
    ? '<img class="' +
        esc(style) +
        '" src="' +
        esc(img) +
        '" alt="' +
        esc(b.name) +
        '">'
    : "";
}
export const startName = n =>
  n.gate || n.kiosk
    ? n.name
    : find(n.buildingId).shortName +
      (n.entranceLabel ? " · " + n.entranceLabel : "");
export function routeTo(from, id) {
  if (!id || !find(id)) return null;
  const end = starts.find(n => n.buildingId === id);
  if (!end || !from || end === from) return null;
  const route = planCampusRoute(network, from, {
    ...end,
    name: find(id).name,
    stopAtEntrance: true,
  });
  if (!route?.path.length) return null;
  return {
    ...route,
    summary:
      formatDistance(route.distance) +
      " · เดินประมาณ " +
      walkMinutes(route.distance) +
      " นาที",
  };
}
export const handoff = id =>
  origin()+"/?map=3d&place="+encodeURIComponent(id)+"&openExternalBrowser=1";

const norm = s =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[\s?.\/-]/g, "")
    .replace(/ทะเบียณ|ทเบียน|ทะเบีน/g, "ทะเบียน")
    .replace("ห้องนำ้", "ห้องน้ำ")
    .replace("โรงอาหาน", "โรงอาหาร");
const makeIndex = () =>
  places.map(b => {
    const names = [
      b.name,
      b.shortName,
      b.id,
      placeEn(b.name),
      placeEn(b.shortName),
      ...(b.departments ?? []).map(d => d.name),
      ...(b.floorsDetail ?? []).flatMap(f => f.rooms),
    ]
      .filter(Boolean)
      .flatMap(n => n.split("/"))
      .map(norm);
    return {
      b,
      names,
      full: norm(buildingSearchText(b)) + " " + names.join(" "),
    };
  });
export function search(q) {
  if (!q.trim()) return places;
  const key = norm(q).replace(
    /ช่วยหา|ขอทราบ|อยากไป|อยากรู้|เส้นทางไป|พาไป|อยู่ตรงไหน|อยู่ที่ไหน|อยู่ไหน|ที่ไหน|ตรงไหน|ไปยังไง|อย่างไร|ไปทางไหน|อยู่ชั้นไหน|อยู่ชั้นอะไร|ครับ|ค่ะ|คะ|หน่อย|^ไป|^หา|^ขอ/g,
    ""
  );
  if (!key) return [];
  const keys = [key.replace("เพลินแฟร์","เพลินแฟ"), norm(englishKeysToThai(key) || "")].filter(Boolean);
  if (/^(ห้องน้ำ|ห้องนํ้า|toilets?|restrooms?|สุขา|wc)$/.test(key))
    return places.filter(b => b.restroom);
  if (key.includes("หิว")) keys.push("โรงอาหาร");
  return index
    .filter(({b}) => !b.restroom || keys.some(k => /ห้องน|สุขา|toilet|restroom|wc/.test(k)))
    .map(({ b, names, full }) => {
      let score = 0;
      for (let k of keys) {
        if (names.includes(k)) score = Math.max(score, 100);
        else if (names.some(n => n.includes(k))) score = Math.max(score, 85);
        else if (names.some(n => n.length >= 4 && k.includes(n)))
          score = Math.max(score, 75);
        else if (full.includes(k)) score = Math.max(score, 45);
      }
      return { score, b };
    })
    .filter(x => x.score)
    .filter((x, _, all) => x.score > 45 || !all.some(y => y.score > 45))
    .sort((a, b) => b.score - a.score)
    .map(x => x.b);
}
export const serviceItems = [
  ["file-pen-line", "สมัครเรียน", "สมัครเรียนอย่างไร?"],
  ["graduation-cap", "สาขาและหลักสูตร", "มีสาขาอะไรบ้าง?"],
  ["newspaper", "ข่าวและกิจกรรม", "ข่าวและกิจกรรม"],
  ["phone", "ติดต่อวิทยาลัย", "ติดต่อได้อย่างไร?"],
  ["clock", "เวลาทำการ", "วิทยาลัยเปิดกี่โมง?"],
  ["university", "รู้จักวิทยาลัย", "ประวัติวิทยาลัย"],
];
const link = (name, url) =>
  `<a class="action" target="_blank" rel="noopener noreferrer" href="${esc(url)}">${name} ${ui["external-link"]}</a>`;
export const mapButton = (id = "", label = "เปิดแผนที่") =>
  `<button data-place="${esc(id)}">${ui.map}${esc(label)}</button>`;
export function locationCard(b) {
  return {
    text: b.name + "\n" + b.description,
    more:
      photo(b) +
      mapButton(b.id, "ดูบนแผนที่") +
      `<button data-route="${esc(b.id)}">${ui.route}ดูเส้นทาง</button>`,
  };
}
export function answer(q) {
  const site = "https://" + facts.website,
    college = link("เว็บไซต์วิทยาลัย", site);
  if (/สมัคร|ค่าเทอม|มอบตัว|ค่าเรียน|รับเข้า/.test(q))
    return {
      text:
        "ตรวจสอบรอบรับสมัครและเอกสารที่ต้องใช้จากประกาศของวิทยาลัยก่อนนะคะ หากต้องการสอบถามเพิ่มเติม ติดต่อที่งานทะเบียน หรือโทร " +
        facts.phone,
      more: college + mapButton("personnel-registration", "แผนที่งานทะเบียน"),
    };
  if (
    /สาขาอะไร|^สาขาวิชา$|แผนกอะไร|เรียนอะไร|หลักสูตร|ปว[ชส]|เปิดสอน|มีสาขา/.test(
      q
    )
  ) {
    const levels = Object.keys(PROGRAMMES).filter(
      l => !q.includes("ปว") || q.includes(l.slice(0, 3))
    );
    return {
      text: "เลือกดูสาขาตามระดับที่สนใจได้เลยค่ะ",
      more:
        `<small>ข้อมูลหลักสูตร ณ ${PROGRAMMES_AS_OF} โปรดตรวจสอบรอบที่เปิดรับกับวิทยาลัยอีกครั้ง</small>` +
        (levels.length ? levels : Object.keys(PROGRAMMES))
          .map(
            l =>
              `<details ${levels.length === 1 ? "open" : ""}><summary>${l} · ${PROGRAMMES[l].length} สาขา</summary>${PROGRAMMES[l].map(p => esc(p[1])).join(" · ")}</details>`
          )
          .join("") +
        link("ข้อมูลหลักสูตร", site + "/data_1545"),
    };
  }
  if (/กี่โมง|เวลาเปิด|เวลาทำการ|เวลาปิด/.test(q))
    return {
      text:
        "เวลาทำการของวิทยาลัยคือ " +
        facts.officeHours +
        " โทรสอบถามก่อนเดินทางได้ที่ " +
        facts.phone +
        " ค่ะ",
    };
  if (/ติดต่อ|โทร|เบอร์|อีเมล|ที่อยู่วิทยาลัย/.test(q))
    return {
      text:
        facts.name +
        "\nโทร " +
        facts.phone +
        "  ·  " +
        facts.officeHours +
        "\n" +
        facts.email +
        "\n" +
        facts.address,
      more: college + mapButton("discipline-dept", "ประชาสัมพันธ์"),
    };
  if (/ประวัติ|ก่อตั้ง|รู้จักวิทยาลัย/.test(q))
    return { text: facts.history, more: college };
  if (/ข่าว|กิจกรรมวันนี้|วันนี้มี|ข่าวและกิจกรรม/.test(q))
    return {
      text: "หนูมีข่าวที่บันทึกไว้ค่ะ หากต้องการดูกิจกรรมวันนี้ กรุณาดูประกาศล่าสุดที่เว็บไซต์วิทยาลัย",
      more:
        news
          .slice(0, 3)
          .map(n => `<small>${esc(n.date)}</small>${esc(n.title)}<br>`)
          .join("") + link("ดูข่าวล่าสุด", site + "/news_325_1"),
    };
  if (/แผนที่$|แผนที่วิทยาลัย|ดูแผนที่/.test(q))
    return {
      text: "เลือกดูสถานที่บนแผนที่ 2D หรือสำรวจอาคารในโหมด 3D ได้เลยค่ะ",
      more: mapButton(),
    };
  if (/สวัสดี|หวัดดี|hello|^hi$/i.test(q))
    return {
      text: "สวัสดีค่ะ หนูน้องปลาทู ลองถามว่า “ห้องสมุดอยู่ไหน” หรือ “สมัครเรียนอย่างไร” ได้เลยค่ะ",
    };
  const matches = search(q);
  if (matches.length === 1) return locationCard(matches[0]);
  if (matches.length)
    return {
      text: "หมายถึงสถานที่ไหนคะ?",
      more: matches.map(b => mapButton(b.id, b.shortName)).join(""),
    };
  return {
    text: "หนูไม่พบคำตอบนี้ในข้อมูลที่บันทึกไว้ค่ะ ลองพิมพ์ชื่อสถานที่ หรือเลือกบริการวิทยาลัยได้เลยนะคะ",
    more:
      mapButton() +
      `<button data-services>${ui["layout-grid"]}บริการวิทยาลัย</button>`,
  };
}

// The original API assumes the map opens automatically. In V2 the visitor chooses when to open it.
export function routeText(text) {
  return text
    .replace(
      /(?:ผม|หนู)?เปิด(?:แผนที่)?เส้นทาง[^\n]{0,115}?แล้ว(?:ครับ|ค่ะ)\s*👇?/gu,
      "แตะ “ดูเส้นทาง” เพื่อเปิดแผนที่ได้เลยค่ะ"
    )
    .replace(
      /I've opened the walking route [^\n]*?on the map\.?\s*👇?/giu,
      "Tap “Directions” to see the walking route."
    );
}
