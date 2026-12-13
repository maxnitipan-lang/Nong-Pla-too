import { ui } from "./template.js";
import { esc } from "../util.js";
import { fillQrCodes } from "../qr.js";

const safeUrl = value =>
  typeof value === "string" && /^(?:https?:\/\/|\/[^/])/i.test(value)
    ? value
    : "";
const covers = {
  apply: "graduation-cap",
  award: "university",
  notice: "file-pen-line",
  activity: "newspaper",
};
export function makeBulletin(panel, newsUrl, newsKind, newsWhen, onPhone = false) {
  const $ = s => panel.querySelector(s);
  // A phone opens the college's page with a tap; scanning a QR on the same phone is impossible.
  const phoneLink = (link, text) =>
    `<a class="primary news-link" href="${esc(link)}" target="_blank" rel="noopener">${ui.newspaper} ${text}</a>`;
  if (onPhone) $(".read-news").outerHTML = phoneLink(newsUrl, "ดูประกาศล่าสุดบนเว็บวิทยาลัย");
  const empty = panel.innerHTML;
  let data,
    category = "",
    position = 0;
  const media = item => {
    const src = safeUrl(item.image),
      key = newsKind(item).id;
    return `<span class="story-art ${key}">${ui[covers[key]]}${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ""}</span>`;
  };
  panel.addEventListener(
    "error",
    e => {
      if (e.target.matches("img")) e.target.remove();
    },
    true
  );
  function list(focusIndex) {
    const kinds = [
      ...new Map(data.map(n => [newsKind(n).id, newsKind(n)])).values(),
    ];
    const shown = data
      .map((item, i) => ({ item, i }))
      .filter(({ item }) => !category || newsKind(item).id === category);
    panel.innerHTML = `<div class="feed-head"><h1>ข่าวสารและกิจกรรม</h1><span>${shown.length} รายการ</span></div>
    ${kinds.length > 1 ? `<div class="feed-tabs">${[{ id: "", label: "ทั้งหมด" }, ...kinds].map(k => `<button data-kind="${k.id}" aria-pressed="${category === k.id}">${esc(k.label)}</button>`).join("")}</div>` : ""}
    <div id="stories" tabindex="0" role="region" aria-label="รายการข่าว">${shown
      .map(({ item, i }) => {
        const title =
          String(item.title || "")
            .replace(/^ประกาศ\s*วิทยาลัยเทคนิคสมุทรสงคราม\s*(เรื่อง\s*)?/, "")
            .trim() || item.title;
        return `<button class="story" data-story="${i}">${media(item)}
       <span class="story-text"><small>${esc(newsKind(item).label)}<time>${esc(newsWhen(item))}</time></small>
       <strong>${esc(title)}</strong>${item.excerpt ? `<span>${esc(item.excerpt)}</span>` : ""}</span>${ui["chevron-right"]}</button>`;
      })
      .join("")}</div>
    <div class="feed-controls"><button data-all-news>${onPhone ? ui.newspaper + " ข่าวทั้งหมด" : ui["scan"] + " ดูข่าวบนมือถือ"}</button><button data-step="-1" aria-label="ข่าวก่อนหน้า">${ui["chevron-up"]}</button><button data-step="1" aria-label="ข่าวถัดไป">${ui["chevron-down"]}</button></div>`;
    const feed = $("#stories");
    feed.scrollTop = position;
    function edges() {
      $('[data-step="-1"]').disabled = feed.scrollTop <= 1;
      $('[data-step="1"]').disabled =
        feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 1;
    }
    resize.disconnect();
    resize.observe(feed);
    feed.onscroll = edges;
    edges();
    if (focusIndex != null)
      $(`[data-story="${focusIndex}"]`)?.focus({ preventScroll: true });
  }
  const resize = new ResizeObserver(() => $("#stories")?.onscroll?.());
  function detail(i) {
    const item = data[i],
      link = safeUrl(item?.link) || newsUrl;
    resize.disconnect();
    position = $("#stories").scrollTop;
    panel.innerHTML = `<div class="feed-head"><button data-return="${i}">${ui["arrow-left"]} กลับรายการข่าว</button></div>
     <div class="story-detail" tabindex="0">${
       item
         ? `<small>${esc(newsKind(item).label)} · ${esc(newsWhen(item))}</small>
      <h2>${esc(item.title)}</h2>${safeUrl(item.image) ? media(item) : ""}
      ${item.excerpt ? `<p>${esc(item.excerpt)}</p>` : ""}`
         : ""
     }
     ${onPhone ? phoneLink(link, item?.link ? "อ่านข่าวเต็มบนเว็บวิทยาลัย" : "ดูประกาศล่าสุดบนเว็บวิทยาลัย") : `<div class="read-news"><div class="qr" data-qr="${esc(link)}" role="img" aria-label="QR ข่าวสารวิทยาลัย"></div>
     <div><h2>${item?.link ? "อ่านข่าวนี้บนมือถือ" : "ดูประกาศล่าสุดบนมือถือ"}</h2><p>สแกนด้วยกล้องมือถือเพื่อเปิดข่าวเต็มบนเว็บวิทยาลัย</p></div></div>`}</div>`;
    void fillQrCodes(panel);
    $("[data-return]").focus({ preventScroll: true });
  }
  panel.addEventListener("click", e => {
    const d = e.target.closest("button")?.dataset;
    if (!d) return;
    if ("story" in d) detail(Number(d.story));
    if ("allNews" in d) detail(-1);
    if ("return" in d) list(Number(d.return));
    if ("kind" in d) {
      category = d.kind;
      position = 0;
      list();
    }
    if (d.step) {
      const feed = $("#stories");
      feed.scrollBy({
        top: Number(d.step) * feed.clientHeight * 0.85,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
  });
  return (items, fresh) => {
    if (data === items && !fresh) return;
    data = items;
    category = "";
    position = 0;
    panel.classList.toggle("with-news", items.length > 0);
    if (items.length) {
      list();
      return;
    }
    resize.disconnect();
    panel.innerHTML = empty;
    if (onPhone) return;
    $(".qr").dataset.qr = newsUrl;
    void fillQrCodes(panel);
  };
}
