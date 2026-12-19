// Kiosk presentation only. The server, data loaders and PlatooChat stay shared with the phone.
import {
  installLanguage,
  isEnglish,
  english,
  englishAnswer,
} from "./language.js";
import { markup, ui } from "./template.js";
import {
  bindData,
  routeText,
  search,
  find,
  answer,
  mapButton,
} from "./data-v2.js";
import { campus } from "./map-v2.js";
import { esc } from "../util.js";
import { unlockAudio } from "../voice.js";
import { renderMarkdown } from "../markdown.js";
import { makeBulletin } from "./bulletin.js";
import { apiPost } from "../api.js";
import { buildingHouses, walkMinutes } from "../directions.js";
import { COLLEGE_FACTS } from "/shared/collegeFacts.js";
import { placeEn } from "/shared/placeNamesEn.js";
import { GREETING_PHRASE } from "/shared/speechText.js";
import { fillQrCodes } from "../qr.js";

const actions = {
  "dept-quiz": "เกมเลือกสาขา",
  "open-departments": "ดูสาขาวิชาทั้งหมด",
  "open-news": "ดูข่าวสาร",
  "open-map": "เปิดแผนที่",
};
const phases = {
  idle: ["แตะหรือพิมพ์ถามได้เลย", "greeting", "", "แตะเพื่อพูด"],
  listening: ["กำลังฟังอยู่ค่ะ", "jump", "listen", "พูดจบแล้ว"],
  transcribing: ["กำลังแปลงเสียง", "search", "wait", "หยุด"],
  thinking: ["กำลังค้นหาข้อมูล", "search", "wait", "หยุด"],
  preparing: ["กำลังเตรียมเสียง…", "point", "answered", "แตะเพื่อพูด"],
  speaking: ["กำลังอ่านคำตอบ", "point", "talk", "หยุดพูด"],
};
export function mountKiosk({
  atKiosk = true, // false: the same V2 page on a phone (no tap-to-start, no reset, no forced voice)
  installer = null, // phone only: the "add to home screen" offer (state lives in app.js)
  markerHtml,
  newsUrl,
  newsKind,
  newsWhen,
  chat,
  state,
  go,
  runChatAction,
  buildingLogo,
  shareOrigin,
  network,
  armIdle,
  onReset,
}) {
  const host = document.createElement("div");
  host.id = "kiosk-v2";
  host.dataset.device = atKiosk ? "kiosk" : "phone";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = markup;
  // Invisible until kiosk-v2.css has loaded, so nobody sees the page without its styles.
  host.style.display = "none";
  const sheet = root.querySelector('link[rel="stylesheet"]');
  const ready = new Promise(resolve => {
    sheet.addEventListener("load", resolve, { once: true });
    sheet.addEventListener("error", resolve, { once: true });
    setTimeout(resolve, 8000); // never wait forever on a slow connection
  }).then(() => (host.style.display = ""));
  document.body.prepend(host);
  const $ = s => root.querySelector(s),
    log = $("#log"),
    input = $("#question"),
    dialog = $("dialog");
  const classic = document.querySelector("#root");
  let current = null,
    visited = false,
    warning,
    endTimer,
    initial = true,
    toastTimer;
  bindData(state, network, buildingLogo, shareOrigin);
  const displayNews = makeBulletin($("#bulletin"), newsUrl, newsKind, newsWhen, !atKiosk);
  // Nong Platoo reads the route aloud (like the classic kiosk): distance, time, the first turns.
  function sayRoute(route, place) {
    if (!route || !place || !chat.s.settings.speakReplies) return;
    const en = isEnglish();
    const metres = Math.round(route.distance);
    const minutes = walkMinutes(route.distance);
    const steps = route.steps
      .filter(s => s.maneuver !== "arrive")
      .map(s => (en ? s.instructionEn : s.instruction) + (s.distance >= 1 ? (en ? ` ${Math.round(s.distance)} metres` : ` ${Math.round(s.distance)} เมตร`) : ""));
    const text = en
      ? `To ${placeEn(place.name) ?? place.name}: ${metres} metres, about ${minutes} minutes. ${steps.join(", then ")}.`
      : `ไป${place.name} ${metres} เมตร เดินประมาณ ${minutes} นาทีค่ะ ${steps.join(" แล้ว")}`;
    void chat.speakReply(text, chat.session);
  }
  const map = campus({ root, toast, modal, markerHtml, say: sayRoute });
  function syncTheme() {
    const dark = state.theme === "dark";
    host.dataset.theme =
      classic.dataset.theme =
      document.body.dataset.v2Theme =
        state.theme;
    const toggle = $("#theme");
    toggle.innerHTML = dark ? ui.sun : ui.moon;
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.title = dark ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด";
    map.setDark(dark);
  }
  syncTheme();
  const language = installLanguage(root, document.querySelector("#app"));
  $("#theme").onclick = () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("theme", state.theme);
    } catch {
      /* kiosk storage disabled */
    }
    syncTheme();
  };
  function toast(t) {
    clearTimeout(toastTimer);
    $("#toast").textContent = t;
    $("#toast").hidden = false;
    toastTimer = setTimeout(() => ($("#toast").hidden = true), 4300);
  }
  function modal(title, body) {
    if (dialog.open) dialog.close();
    dialog.innerHTML = `<div class="row"><h2 id="title">${esc(title)}</h2><button aria-label="ปิด" data-close>${ui.x}</button></div>${body}`;
    dialog.showModal();
  }
  function conversation(open) {
    const opening = open && $("#conversation").hidden;
    $("#intro").hidden = open;
    $("#conversation").hidden = !open;
    // Only when the conversation comes into view (C14: not on every new message).
    if (opening) log.scrollTop = log.scrollHeight;
  }
  const ocean = $("#ocean");
  const side = $("#sideChat"),
    askHere = $("#askHere"),
    assistant = $("#assistant");
  const inChat = () => current === "home" || side.open;
  // Move the existing controls so voice, drafts and conversation stay in sync.
  function openChat() {
    if (!inChat()) {
      map.stop();
      map.muteGuide();
      assistant.hidden = false;
      side.append(ocean, assistant, $("#toast"));
      side.showModal();
      askHere.setAttribute("aria-expanded", "true");
      if (chat.s.messages.length > 1) conversation(true);
    }
    log.scrollTop = log.scrollHeight;
    if (!matchMedia("(pointer: coarse)").matches)
      input.focus({ preventScroll: true });
  }
  function closeChat() {
    if (!side.open) return;
    if (chat.s.phase !== "idle") chat.stopAll();
    stopReply();
    side.close();
    askHere.setAttribute("aria-expanded", "false");
    $("#home").prepend(ocean, assistant);
    $(".shell").append($("#toast"));
    assistant.hidden = current === "news";
  }
  askHere.onclick = openChat;
  $("#closeChat").onclick = closeChat;
  $("#fullChat").onclick = () => {
    closeChat();
    go("home");
  };
  side.oncancel = e => {
    e.preventDefault();
    closeChat();
  };
  side.onclick = e => {
    if (e.target !== side) return;
    const r = side.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeChat();
  };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let replyTimer;
  function stopReply() {
    clearTimeout(replyTimer);
    delete ocean.dataset.reply;
  }
  function animateReply(text) {
    stopReply();
    if (reduce.matches || !inChat()) return;
    ocean.dataset.reply = "on";
    // An offline reply can arrive in the same frame as the previous one.
    for (const el of [$("#fish"), $(".jaw")]) {
      for (const animation of el.getAnimations()) animation.currentTime = 0;
    }
    replyTimer = setTimeout(
      stopReply,
      Math.min(14000, Math.max(4200, text.length * 75))
    );
  }
  function level(value) {
    if (reduce.matches || !["listen", "talk"].includes(ocean.dataset.state))
      return;
    ocean.dataset.meter = "on";
    ocean.style.setProperty(
      "--level",
      Math.min(1, Math.max(0, value)).toFixed(3)
    );
  }
  function status(s) {
    let [label, pose, mode, button] = phases[s.phase];
    if (s.phase === "idle" && s.messages.length > 1) {
      label = "ถามต่อได้เลยค่ะ";
      pose = "point";
      mode = "answered";
    }
    if (!navigator.onLine && s.phase === "idle")
      label = "ไม่มีอินเทอร์เน็ต · ตอบเรื่องพื้นฐาน";
    if (s.phase === "idle" && s.messages.at(-1)?.offline)
      label = "ตอบจากข้อมูลพื้นฐานของวิทยาลัย";
    if (ocean.dataset.state !== mode) {
      stopReply();
      ocean.dataset.state = mode;
      ocean.removeAttribute("data-meter");
      ocean.style.removeProperty("--level");
    }
    $("#status").textContent = label;
    const image = $("#pose");
    const src = "/mascots/" + pose + ".webp";
    if (image.getAttribute("src") !== src) image.src = src;
    image.alt = "น้องปลาทู " + label;
    $("#mic span").textContent = button;
    $("#sound").setAttribute("aria-pressed", String(s.settings.speakReplies));
    $("#sound").setAttribute(
      "aria-label",
      s.settings.speakReplies ? "ปิดเสียงอ่านข้อความ" : "เปิดเสียงอ่านข้อความ"
    );
    $("#sound").title = $("#sound").getAttribute("aria-label");
    $("#sound").innerHTML =
      ui[s.settings.speakReplies ? "volume-2" : "volume-x"] +
      `<span>${s.settings.speakReplies ? "เสียงเปิด" : "เสียงปิด"}</span>`;
    $("#send").disabled = chat.busy;
    input.placeholder = s.interim || "พิมพ์ถามน้องปลาทูได้เลยค่ะ";
  }
  // What visitors usually ask next, by topic of the question just asked.
  const FOLLOW_UPS = [
    [/สมัคร|เอกสาร|ค่าเทอม/, ["ต้องเตรียมเอกสารอะไรบ้าง?", "ค่าเทอมเท่าไหร่?", "มีสาขาอะไรบ้าง?"]],
    [/สาขา|เรียน|หลักสูตร/, ["จบแล้วทำงานอะไรได้บ้าง?", "สมัครเรียนอย่างไร?", "ค่าเทอมเท่าไหร่?"]],
    [/ติดต่อ|โทร|เวลา/, ["เวลาทำการกี่โมง?", "งานทะเบียนอยู่ที่ไหน?", "ห้องน้ำอยู่ไหน?"]],
    [/อยู่ไหน|อยู่ที่ไหน|อาคาร|ห้อง|ไปยังไง|จอดรถ/, ["ห้องน้ำอยู่ไหน?", "ที่จอดรถอยู่ตรงไหน?", "ติดต่อได้อย่างไร?"]],
  ];
  const FOLLOW_DEFAULT = ["สมัครเรียนอย่างไร?", "มีสาขาอะไรบ้าง?", "ห้องน้ำอยู่ไหน?"];
  function followUps(q) {
    const list = FOLLOW_UPS.find(([re]) => re.test(q))?.[1] || FOLLOW_DEFAULT;
    const asked = q.replace(/[?？\s]/g, "");
    const picks = list.filter(x => x.replace(/[?？\s]/g, "") !== asked).slice(0, 3);
    // data-ask stays Thai (the click handler translates it); the label follows the language.
    const label = x => (isEnglish() ? english(x) : x);
    return `<div class="follow"><small>${isEnglish() ? "Ask next" : "ถามต่อได้เลยค่ะ"}</small>${picks.map(x => `<button data-ask="${esc(x)}">${esc(label(x))}</button>`).join("")}</div>`;
  }
  function extras(m, q, i) {
    let html = m.extra || "";
    if (!m.offline) {
      const matches = search(q);
      const b =
        find(m.routeToBuildingId) ||
        (!m.routeToBuildingId &&
        matches.length === 1 &&
        !/สมัคร|ติดต่อ|หลักสูตร/.test(q)
          ? matches[0]
          : null);
      if (b)
        html +=
          mapButton(b.id, "ดูบนแผนที่") +
          `<button data-route="${esc(b.id)}">${ui.route}ดูเส้นทาง</button>`;
      if (Object.hasOwn(actions, m.action) && !(m.action === "open-map" && b))
        html += `<button data-action-name="${esc(m.action)}">${actions[m.action]}</button>`;
      if (
        !b &&
        !m.action &&
        /สมัครเรียน/.test(q) &&
        find("personnel-registration")
      )
        html += mapButton("personnel-registration", "แผนที่งานทะเบียน");
      if (!m.action && /สาขาอะไร/.test(q))
        html +=
          '<button data-action-name="open-departments">ดูสาขาวิชาทั้งหมด</button>';
    }
    if (i === chat.s.messages.length - 1 && !m.offline) html += followUps(q);
    if (m.feedback)
      html += m.rated
        ? "<small>ขอบคุณสำหรับความคิดเห็นค่ะ</small>"
        : `<div class="rating"><small>คำตอบนี้ช่วยได้ไหมคะ</small><button class="rate" data-rate="${i}" data-good="1">มีประโยชน์</button><button class="rate" data-rate="${i}" data-good="0">ยังไม่ตรงคำถาม</button></div>`;
    return html;
  }
  // C14: follow new messages only when the visitor is already at the bottom. Someone who scrolled
  // up to read an earlier answer stays there and gets a "new messages" button instead.
  const newMsg = $("#newMsg");
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  function showNewest(smooth = false) {
    newMsg.hidden = true;
    const last = log.lastElementChild;
    if (!last) return;
    // A long answer: show its beginning, not its end. A short one (or a question): the bottom.
    const fromTop = last.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
    const top = Math.min(log.scrollHeight - log.clientHeight, log.scrollTop + fromTop);
    const target = last.classList.contains("mine") || last.classList.contains("pending") ? log.scrollHeight : top;
    log.scrollTo({ top: target, behavior: smooth ? "smooth" : "instant" });
  }
  log.addEventListener("scroll", () => {
    if (!newMsg.hidden && nearBottom()) newMsg.hidden = true;
  }, { passive: true });
  newMsg.onclick = () => showNewest(true);
  function update(s, prev) {
    status(s);
    const follow = nearBottom();
    const before = log.childElementCount;
    const reply = s.messages.at(-1);
    if (
      s.messages.length > 1 &&
      reply?.role === "assistant" &&
      ocean.dataset.state === "answered" &&
      (prev.phase === "thinking" ||
        prev.messages.length < s.messages.length ||
        prev.messages.at(-1)?.role === "user")
    ) {
      animateReply(reply.content || "");
    }
    if (s.notice && prev.notice !== s.notice) toast(s.notice);
    if (s.messages !== prev.messages) {
      const fragment = document.createDocumentFragment();
      s.messages.forEach((m, i) => {
        if (i === 0) return;
        const mine = m.role === "user",
          el = document.createElement("div");
        el.className = mine ? "msg mine" : "msg";
        if (mine) el.textContent = m.content;
        else
          el.innerHTML = `<div class="reply">${renderMarkdown(chat.say(m.content))}</div><div>${extras(m, s.messages[i - 1]?.content || "", i)}</div>`;
        fragment.append(el);
      });
      log.replaceChildren(fragment);
      conversation(s.messages.length > 1);
    }
    log.querySelector(".pending")?.remove();
    if (s.phase === "thinking" && s.messages.at(-1)?.role === "user") {
      log.insertAdjacentHTML(
        "beforeend",
        '<div class="pending">กำลังค้นหาข้อมูลให้ค่ะ…</div>'
      );
    }
    if (s.messages !== prev.messages && s.messages.length <= 1) newMsg.hidden = true; // chat cleared
    else if (log.childElementCount > before || (s.messages !== prev.messages && s.messages.length > prev.messages.length)) {
      if (follow) showNewest();
      else newMsg.hidden = false;
    }
  }
  function fallback(q) {
    const en = (isEnglish() && !/[ก-๙]/.test(q)) || /^[a-z]/i.test(q);
    const local = en ? englishAnswer(q) : answer(q);
    if (en && local.id)
      local.more =
        mapButton(local.id, "Show on map") +
        '<button data-route="' +
        esc(local.id) +
        '">' +
        ui.route +
        "Directions</button>";
    if (en && local.view)
      local.more =
        '<button data-view="' +
        local.view +
        '">' +
        {
          map: "Open map",
          services: "Campus services",
          departments: "Programs",
          news: "News",
        }[local.view] +
        "</button>";
    chat.set({
      phase: "idle",
      messages: [
        ...chat.s.messages,
        {
          role: "assistant",
          offline: true,
          content: en
            ? local.text
            : "ตอนนี้หนูตอบได้แค่เรื่องพื้นฐานของวิทยาลัยนะคะ\n\n" +
              local.text,
          extra: local.more || "",
        },
      ],
    });
  }
  function ask(q) {
    if (!q.trim()) {
      input.focus();
      return;
    }
    if (chat.busy) return;
    if (!inChat()) {
      go("home");
    }
    chat.stopAll();
    input.value = "";
    unlockAudio();
    if (navigator.onLine) void chat.ask(q, false);
    else {
      chat.set({
        messages: [...chat.s.messages, { role: "user", content: q }],
      });
      fallback(q);
    }
  }
  function mic() {
    if (!inChat()) openChat();
    if (!chat.canListen && chat.s.phase === "idle") {
      toast("ใช้ไมโครโฟนไม่ได้ ตรวจสิทธิ์ไมค์ หรือพิมพ์คำถามได้เลยค่ะ");
      input.focus();
      return;
    }
    chat.onMic();
  }
  function clear() {
    chat.stopAll();
    chat.set({ messages: chat.s.messages.slice(0, 1), notice: null });
    $("#resume")?.remove();
    input.value = "";
    conversation(false);
  }
  function reset() {
    closeChat();
    visited = false;
    clearTimeout(endTimer);
    warning = false;
    dialog.close();
    dialog.replaceChildren();
    clear();
    map.reset();
    chat.set({
      settings: { ...chat.s.settings, speakReplies: true, handsFree: true },
    });
    greeted = false;
    $("#toast").hidden = true;
    $("#toast").textContent = "";
    root.activeElement?.blur();
    onReset();
    sleep();
  }
  // "Tap to start" screen (like the classic kiosk) while nobody is using the kiosk.
  const attract = $("#attract");
  // P3-2 (QA 19 Dec): a visitor who reads no Thai picks English right on this screen.
  const attractLang = $("#attractLang");
  function sleep() {
    if (!attract.hidden) return;
    attract.hidden = false;
    attractLang.hidden = false;
    const qr = attract.querySelector(".qr");
    if (!qr.dataset.qr) {
      qr.dataset.qr = `${shareOrigin()}/?openExternalBrowser=1`;
      void fillQrCodes(attract);
    }
  }
  function wake() {
    if (attract.hidden) return;
    attract.hidden = true;
    attractLang.hidden = true;
    armIdle();
  }
  // The tap that wakes the kiosk also unlocks sound, so Nong Platoo greets (see greet()).
  attract.onclick = wake;
  // Picking a language also starts; the greeting that follows is in that language.
  attractLang.onclick = event => {
    const pick = event.target.closest("[data-pick-lang]");
    if (!pick) return;
    language.set(pick.dataset.pickLang === "en");
    wake();
  };
  // Opening the kiosk in the morning starts on the same screen as after a quiet spell, so the
  // first visitor's tap also unlocks the sound and gets the greeting. A phone starts straight in.
  if (atKiosk) sleep();
  function confirmEnd(auto = false) {
    if (warning) return;
    warning = auto;
    if (chat.s.phase !== "idle") chat.stopAll();
    map.stop();
    modal(
      auto ? "ยังใช้งานอยู่ไหมคะ?" : "จบการใช้งาน?",
      `<p>${auto ? "ระบบจะล้างบทสนทนาและจุดหมายในอีก 20 วินาที" : "บทสนทนาและจุดหมายของคุณจะถูกล้างออกจากหน้าจอนี้"}</p><div class="row"><button class="ghost" data-close>ใช้งานต่อ</button><button class="primary" id="confirm">จบการใช้งาน</button></div>`
    );
    $("#confirm").onclick = reset;
    if (auto) endTimer = setTimeout(reset, 20000);
  }
  dialog.onclose = () => {
    if (dialog.open) return;
    warning = false;
    clearTimeout(endTimer);
    dialog.replaceChildren();
    armIdle();
  };
  $("#end").onclick = () => confirmEnd();
  $("#mic").onclick = mic;
  $("#clear").onclick = clear;
  $("#composer").onclick = e => {
    if (!e.target.closest("button")) input.focus();
  };
  $("#composer").onsubmit = e => {
    e.preventDefault();
    ask(input.value);
    input.focus({ preventScroll: true });
  };
  $("#sound").onclick = () => {
    unlockAudio();
    const enabled = !chat.s.settings.speakReplies;
    if (chat.s.phase === "speaking" || chat.s.phase === "preparing") chat.stopAll();
    chat.set({ settings: { ...chat.s.settings, speakReplies: enabled } });
    if (enabled && chat.s.phase === "idle" && inChat())
      void chat.speakReply(
        chat.s.messages.length > 1 &&
          chat.s.messages.at(-1)?.role === "assistant"
          ? chat.s.messages.at(-1).content
          : isEnglish()
            ? "Hi, I’m Nong Platoo"
            : "สวัสดีค่ะ หนูน้องปลาทู",
        chat.session
      );
  };
  $("#suggest").onclick = () => {
    chat.stopAll();
    conversation(false);
    if (!$("#resume"))
      $(".quick h2").insertAdjacentHTML(
        "beforeend",
        `<button id="resume">${ui["messages-square"]} กลับแชต</button>`
      );
    $("#resume").onclick = () => conversation(true);
  };
  // 5.3 (U-K8): the services page answers on the spot (phone, e-mail, hours, where to apply)
  // instead of repeating the menu. Facts come from shared/collegeFacts.js (www.sstc.ac.th data_1547).
  function renderServices() {
    const f = COLLEGE_FACTS;
    const registration = state.buildings.find(b => buildingHouses(b, /งานทะเบียน/));
    // A phone or a computer with a mouse can call, write or open the site with a tap/click; the
    // touch-screen kiosk shows the details to note down (a link there would leave the kiosk).
    const links = !atKiosk || matchMedia("(hover: hover) and (pointer: fine)").matches;
    const phone = links ? `<a href="tel:${esc(f.phone.replace(/\D/g, ""))}">${esc(f.phone)}</a>` : `<b>${esc(f.phone)}</b>`;
    const email = links ? `<a href="mailto:${esc(f.email)}">${esc(f.email)}</a>` : `<b>${esc(f.email)}</b>`;
    const site = links ? `<a href="https://${esc(f.website)}" target="_blank" rel="noopener">${esc(f.website)}</a>` : `<b>${esc(f.website)}</b>`;
    const ask = (q, label = "ถามน้องปลาทู") => `<button class="ghost" data-ask="${esc(q)}">${ui["message-circle-more"]}<span>${label}</span></button>`;
    $(".servicesList").innerHTML = `
      <article class="service-card">
        <h2>${ui.phone}<span>ติดต่อวิทยาลัย</span></h2>
        <dl><dt>โทรศัพท์</dt><dd>${phone}</dd><dt>อีเมล</dt><dd>${email}</dd><dt>เว็บไซต์</dt><dd>${site}</dd><dt>ที่อยู่</dt><dd>${esc(f.address)}</dd></dl>
      </article>
      <article class="service-card">
        <h2>${ui.clock}<span>เวลาทำการ</span></h2>
        <p class="service-big">${esc(f.officeHours)}</p>
        ${ask("วิทยาลัยเปิดกี่โมง?")}
      </article>
      <article class="service-card">
        <h2>${ui["file-pen-line"]}<span>สมัครเรียน</span></h2>
        <p>สอบถามการสมัคร วันรับสมัคร และเอกสารที่ต้องใช้ ได้ที่งานทะเบียน</p>
        <div class="service-actions">
          ${registration ? `<button class="primary" data-route="${esc(registration.id)}">${ui.route}<span>ทางไปงานทะเบียน</span></button>` : ""}
          ${ask("สมัครเรียนอย่างไร?")}
          <button class="ghost" data-action-name="dept-quiz">${ui["graduation-cap"]}<span>เกมเลือกสาขา</span></button>
        </div>
      </article>
      <article class="service-card">
        <h2>${ui.university}<span>รู้จักวิทยาลัย</span></h2>
        <p>ก่อตั้งเมื่อ ${esc(f.founded)}</p>
        <p>${esc(f.identity)}</p>
        ${ask("ประวัติวิทยาลัย", "อ่านประวัติ")}
      </article>`;
  }
  renderServices();

  // Phone: offer to install the app (Android/Chrome gives a prompt; iPhone needs Share → Add to Home Screen).
  function refreshInstall() {
    $("#install")?.remove();
    if (!installer || installer.dismissed()) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (!installer.canPrompt() && !ios) return;
    $("#intro").insertAdjacentHTML("afterbegin", `<div id="install" class="install-bar">
      <img src="/icons/icon-192.png" width="40" height="40" alt="">
      <p><strong>ติดตั้งแอปน้องปลาทู</strong><span>${installer.canPrompt() ? "เปิดจากหน้าจอโฮมได้ทันที" : "แตะ แชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”"}</span></p>
      ${installer.canPrompt() ? `<button class="primary" data-install>ติดตั้ง</button>` : ""}
      <button class="install-close" data-install-close aria-label="ไม่ต้องติดตั้ง">${ui.x}</button>
    </div>`);
    const bar = $("#install");
    bar.querySelector("[data-install]")?.addEventListener("click", async () => {
      await installer.install();
      refreshInstall();
    });
    bar.querySelector("[data-install-close]").addEventListener("click", () => {
      installer.dismiss();
      refreshInstall();
    });
  }
  refreshInstall();
  window.addEventListener("appinstalled", () => {
    installer?.dismiss();
    refreshInstall();
  });
  root.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if ("chatHere" in d) openChat();
    if (b.id === "homeButton" && chat.s.messages.length > 1)
      $("#suggest").click();
    if (
      side.open &&
      (d.view || d.actionName || "services" in d || "place" in d || d.route)
    )
      closeChat();
    if (
      (d.view === "map" ||
        d.actionName === "open-map" ||
        d.place != null ||
        d.route) &&
      current === "map"
    ) {
      map.open(3);
      map.select(null);
    }
    if (d.view && d.view !== current) go(d.view);
    if (d.ask) ask(isEnglish() ? english(d.ask) : d.ask);
    if (d.actionName) runChatAction(d.actionName);
    if ("services" in d) go("services");
    if ("place" in d || d.route) {
      go("map");
      map.select(d.place || d.route, !!d.route);
    }
    if ("close" in d) dialog.close();
    if (d.rate) {
      const m = chat.s.messages[Number(d.rate)];
      if (!m?.feedback || m.rated) return;
      const good = d.good === "1";
      chat.set({
        messages: chat.s.messages.map(x =>
          x === m ? { ...m, rated: true } : x
        ),
      });
      void apiPost("chat/feedback", { token: m.feedback, good }).catch(
        () => undefined
      );
    }
  });
  function show(view) {
    if (view !== current) closeChat();
    askHere.hidden = view === "home";
    if (view !== "home") visited = true;
    const bulletin = view === "news";
    const usesV2 = bulletin || ["home", "map", "services"].includes(view);
    $("#assistant").hidden = bulletin && !side.open;
    $("#bulletin").hidden = !bulletin;
    if (bulletin) displayNews(state.news, current !== view, state.newsLoaded !== false);
    if (view !== current) {
      stopReply();
      if (current === "map") map.leave();
      if (chat.s.phase !== "idle") chat.stopAll();
      current = view;
    }
    classic.hidden = usesV2;
    classic.style.display = usesV2 ? "none" : "";
    host.classList.toggle("old-page", !usesV2);
    if (usesV2) document.querySelector("#app").replaceChildren();
    root
      .querySelectorAll("main>section")
      .forEach(s => (s.hidden = s.id !== (bulletin ? "home" : view)));
    root
      .querySelectorAll("nav button")
      .forEach(b =>
        b.dataset.view === view
          ? b.setAttribute("aria-current", "page")
          : b.removeAttribute("aria-current")
      );
    if (!usesV2) {
      initial = false;
      return false;
    }
    if (view === "map" && !$("#surface").childElementCount) {
      map.open(3);
      if (initial && state.selectedId) map.select(state.selectedId);
    }
    initial = false;
    if (view === "home") log.scrollTop = log.scrollHeight;
    if (view === "services") renderServices(); // the registration building may have loaded since
    if (view === "home") refreshInstall(); // Chrome's install offer may have arrived since
    return true;
  }
  chat.inline = { update, fallback, routeText, level };
  // The movable robot has no verified fixed position. Do not use the saved kiosk coordinates for chat.
  chat.atKiosk = false;
  // The kiosk talks by default (visitors should hear Platoo without finding a button).
  // Like the classic kiosk: ask by voice and the mic opens again after the answer (hands-free).
  // A phone keeps the visitor's own choice (people in a classroom or on a bus may not want sound).
  if (atKiosk)
    chat.set({
      settings: { ...chat.s.settings, handsFree: true, speakReplies: true },
    });
  // Browsers only allow sound after a tap: any tap on the kiosk unlocks it for the reply.
  root.addEventListener("pointerdown", unlockAudio, { capture: true });
  // The first tap of a visit: Nong Platoo says hello, unless that tap already asked something
  // or opened the mic. (Later the robot's "arrived" signal greets instead, see platooDemo.)
  let greeted = false;
  function greet() {
    greeted = true;
    if (!chat.s.settings.speakReplies || chat.s.phase !== "idle" || chat.s.messages.length > 1) return;
    void chat.speakReply(isEnglish() ? "Hi, I’m Nong Platoo. How can I help?" : GREETING_PHRASE, chat.session);
  }
  root.addEventListener("pointerdown", () => {
    if (!greeted) setTimeout(() => !greeted && greet(), 400);
  }, { capture: true });
  window.addEventListener("offline", () => status(chat.s));
  window.addEventListener("online", () => status(chat.s));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      map.stop();
      if (chat.s.phase !== "idle") chat.stopAll();
    }
  });
  const seen = new Set();
  window.platooDemo = {
    event({ type, id, verified }) {
      if (
        !verified ||
        !id ||
        seen.has(id) ||
        ![
          "ROBOT_READY",
          "HAND_DETECTED",
          "ROBOT_APPROACHING",
          "ROBOT_ARRIVED",
          "ROBOT_BLOCKED",
          "ROBOT_DISCONNECTED",
          "SESSION_END",
        ].includes(type)
      )
        return false;
      seen.add(id);
      if (seen.size > 128) seen.delete(seen.values().next().value);
      if (type === "ROBOT_ARRIVED") {
        wake();
        go("home");
        armIdle();
        toast("แตะไมค์ หรือพิมพ์คำถามได้เลยค่ะ");
        greeted = false;
        greet();
      }
      if (type === "SESSION_END") reset();
      return true;
    },
  };
  return {
    ready,
    show,
    openChat,
    mic,
    select: map.select,
    /** Phone deep link (?place=…&go=1, the kiosk QR): open the map and start walking there. */
    navigate(id) {
      go("map");
      map.navigate(id);
    },
    sync(graph) {
      bindData(state, graph, buildingLogo, shareOrigin);
      map.reload();
    },
    warn() {
      if (!attract.hidden) return;
      if (map.tracking) return armIdle();
      if (
        visited ||
        dialog.open ||
        current !== "home" ||
        chat.s.messages.length > 1 ||
        input.value ||
        chat.s.phase !== "idle" ||
        !chat.s.settings.speakReplies
      )
        confirmEnd(true);
      else sleep(); // nothing to clear: go straight to the tap-to-start screen
    },
  };
}
