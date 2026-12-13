// Pull the latest "จดหมายข่าวประชาสัมพันธ์" items from the college website
// (https://www.sstc.ac.th/news_325_1) and upsert them into `campus_news`.
//
// The site has no API/RSS, so this scrapes the HTML. If the college changes
// their page markup this will stop finding items and throw a clear error —
// the admin sees it, hand-entered news keeps working, and nothing else breaks.

import * as cheerio from "cheerio";
import { clearCampusCache, upsertCampusNews } from "./db.js";
import { newsPhoto } from "../shared/newsImage.js";

const SITE_BASE = "https://www.sstc.ac.th/";
const NEWSLETTER_LIST_URL = "https://www.sstc.ac.th/news_325_1";
const ANNOUNCEMENT_LIST_URL = "https://www.sstc.ac.th/news_90_1";
const ACCENTS = ["#eb8b67", "#3c8f8d", "#bc7a3e", "#5b7da9", "#7e6aa8"];
const DEFAULT_LIMIT = 6;

/** Scrape (but do not save) the newest items of one news list on the college site. */
async function scrapeList({ listUrl, section, tag, limit, keep = () => true }) {
  // The college site sits behind Cloudflare, which turns away many data-centre
  // requests (Render gets 403). Ask like a normal browser first, then as our bot.
  const attempts = [
    {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "th-TH,th;q=0.9,en;q=0.8",
    },
    { "User-Agent": "Mozilla/5.0 (compatible; CampusGuideBot/1.0; +https://www.sstc.ac.th)" },
  ];
  let res = null;
  for (const headers of attempts) {
    res = await fetch(listUrl, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.ok) break;
  }
  if (!res || !res.ok) {
    const status = res?.status ?? 0;
    throw new Error(
      status === 403
        ? "เว็บวิทยาลัยปฏิเสธการดึงข่าวจากเซิร์ฟเวอร์ (HTTP 403 — Cloudflare บล็อก) — ดึงจากคอมพิวเตอร์ในวิทยาลัยแทนด้วยคำสั่ง pnpm news:sync"
        : `ดึงข่าวจากเว็บวิทยาลัยไม่สำเร็จ (HTTP ${status})`
    );
  }

  const $ = cheerio.load(await res.text());
  const items = [];

  $(".box-news article").each((_i, el) => {
    if (items.length >= limit) return false;

    const $el = $(el);
    const $titleLink = $el.find("h3.card-title a").first();
    const href = ($titleLink.attr("href") || $el.find("a.txt-link").first().attr("href") || "").trim();
    const idMatch = href.match(/(\d+)\s*$/);
    // The title lives in the <h3> link text, or a `title=` attr on any of the
    // article's links (the image link always carries it).
    const title =
      $titleLink.text().trim() ||
      $titleLink.attr("title")?.trim() ||
      $el.find("a.txt-link[title]").first().attr("title")?.trim() ||
      "";
    if (!idMatch || !title || !keep(title)) return;

    const numericId = idMatch[1];
    const rawDate = $el.find("time").first().text().replace(/ /g, " ").trim();
    const dateLabel = rawDate.replace(/^วันที่\s*/, "").trim() || rawDate || "—";

    const $img = $el.find("img").first();
    const imgSrc = ($img.attr("data-src") || $img.attr("src") || "").trim();
    let imageUrl = "";
    try {
      if (imgSrc) imageUrl = newsPhoto(new URL(imgSrc, SITE_BASE).href);
    } catch {
      imageUrl = "";
    }

    items.push({
      id: `sstc-${section}-${numericId}`,
      tag,
      title,
      excerpt: "",
      dateLabel,
      timeLabel: "ข่าวจากเว็บวิทยาลัย",
      accent: ACCENTS[items.length % ACCENTS.length],
      link: `${SITE_BASE}news-detail_${section}_${numericId}`,
      imageUrl,
      source: "sstc.ac.th",
      published: true,
      sortOrder: 100 + items.length,
    });

    return undefined;
  });

  if (items.length === 0) {
    throw new Error("ไม่พบรายการข่าวในหน้าเว็บวิทยาลัย — โครงสร้างหน้าเว็บอาจเปลี่ยน ต้องปรับ newsScraper.js");
  }

  // The list page has no summary, so read the first lines of each story (all at once; a story
  // that fails just keeps an empty excerpt).
  const headers = attempts[0];
  await Promise.all(
    items.map(async (item) => {
      item.excerpt = await fetchExcerpt(item.link, headers).catch(() => "");
    })
  );

  return items;
}

/** First ~180 characters of a story page's text (cut at a space), or "". */
async function fetchExcerpt(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return "";
  const $ = cheerio.load(await res.text());
  // Announcements are often just a file link: "ดาวน์โหลดไฟล์" is not a description.
  const text = $("table.textData").first().text().replace(/ดาวน์โหลดไฟล์/g, "").replace(/\s+/g, " ").trim();
  if (text.length < 25) return "";
  if (text.length <= 180) return text;
  const cut = text.slice(0, 180);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 120))}…`;
}

/** Monthly finance reports and teaching-material posts in the announcements list — not for visitors. */
const NOT_FOR_VISITORS = /รายงานตามเกณฑ์|รายงานผลการ|สื่อการสอน|สื่อการเรียน|แผนการจัดการเรียนรู้|ประกวดราคา|จัดซื้อ|จัดจ้าง/;

/** "19 ต.ค. 69" → sortable number (yymmdd), 0 when unknown. */
const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function dateKey(label) {
  const m = String(label ?? "").match(/(\d{1,2})\s+([ก-๙.]+)\s+(\d{2,4})/);
  const month = m ? THAI_MONTHS.indexOf(m[2]) : -1;
  return m && month >= 0 ? (Number(m[3]) % 100) * 10000 + (month + 1) * 100 + Number(m[1]) : 0;
}

/**
 * The newest newsletter stories plus the newest announcements (ประกาศ), newest first.
 * The announcements are extra: if that list fails, the newsletter still comes back.
 */
export async function scrapeCollegeNews(limit = DEFAULT_LIMIT) {
  const [newsletter, announcements] = await Promise.all([
    scrapeList({ listUrl: NEWSLETTER_LIST_URL, section: "325", tag: "จดหมายข่าว", limit }),
    scrapeList({ listUrl: ANNOUNCEMENT_LIST_URL, section: "90", tag: "ประกาศ", limit: 3, keep: (t) => !NOT_FOR_VISITORS.test(t) }).catch((error) => {
      console.warn("[News] announcements unavailable:", error instanceof Error ? error.message : error);
      return [];
    }),
  ]);
  return [...newsletter, ...announcements]
    .sort((a, b) => dateKey(b.dateLabel) - dateKey(a.dateLabel))
    .map((item, i) => ({
      ...item,
      excerpt: item.excerpt || (item.tag === "ประกาศ" ? "ประกาศอย่างเป็นทางการของวิทยาลัย — เปิดอ่านไฟล์ประกาศฉบับเต็มได้บนเว็บวิทยาลัย" : ""),
      sortOrder: 100 + i,
    }));
}

/** Scrape and upsert. Returns how many items were written. */
export async function syncCollegeNews() {
  const items = await scrapeCollegeNews();
  for (const item of items) {
    // A photo an admin added to the card stays (the college site often has none).
    await upsertCampusNews(item, { keepAdminImage: true });
  }
  clearCampusCache();
  return { imported: items.length };
}

const AUTO_SYNC_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Keep the college newsletter fresh without an admin pressing "sync": pull once
 * shortly after start-up, then every 6 hours. Needs a database (writes go to
 * `campus_news`); failures are logged and retried on the next tick.
 */
export function startNewsAutoSync() {
  if (!process.env.DATABASE_URL || process.env.NEWS_AUTO_SYNC === "0") return;
  const tick = async () => {
    try {
      const { imported } = await syncCollegeNews();
      console.log(`[News] synced ${imported} items from sstc.ac.th`);
    } catch (error) {
      console.log("[News] auto-sync skipped:", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(tick, 15_000).unref();
  setInterval(tick, AUTO_SYNC_EVERY_MS).unref();
}
