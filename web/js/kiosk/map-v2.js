import {
  places,
  network,
  ui,
  find,
  photo,
  search,
  starts,
  startName,
  defaultStart,
  routeTo,
  handoff,
} from "./data-v2.js";
import { CAMPUS_OVERVIEW } from "/shared/campus.js";
import {
  FOOTPRINTS,
  makeProjector,
  placeBuildings,
  setFootprints,
  withWalkways,
} from "./placement.js";
import { guidance } from "./guidance.js";
import { routeDriver } from "./route-driver.js";
import { flat } from "./flat.js";
import { fillQrCodes } from "../qr.js";
import { esc } from "../util.js";
import { withDepartmentInfo } from "/shared/departmentInfo.js";
const center = CAMPUS_OVERVIEW.mapCenter,
  project = makeProjector(center);
// Keep a single destination and number when two departments share a building.
const pinDepartments = {
  "ict-building": [/เมคคาทรอนิกส์|หุ่นยนต์/],
  commerce: [/การตลาด|ค้าปลีก/, /บัญชี/],
  "building-10": [/ธุรกิจดิจิทัล/, /เขียนแบบเครื่องกล/],
};
function departmentPins(b) {
  const patterns = pinDepartments[b.id] ?? [];
  return patterns.map(pattern => b.departments?.find(d =>
    d.floor <= b.floors && pattern.test(d.name)
  )).filter(Boolean).map(withDepartmentInfo)
    .filter(d => /^(?:\/[^/]|https:\/\/)/.test(d.logo));
}
export function campus({ toast, modal, root, markerHtml, say = () => undefined }) {
  const $ = s => root.querySelector(s);
  let foot = null;
  const surface = $("#surface"),
    results = $("#results"),
    input = $("#search");
  const pointers = new Map();
  const previousLists = [];
  let groupIds = null, returnToDepartments = null;
  function clearOrigin() {
    previousLists.length = 0;
    groupIds = returnToDepartments = null;
  }
  let camera,
    canvas,
    layout,
    selected,
    route,
    routeMode = false,
    from = defaultStart(),
    mode = 3,
    visible = false,
    stamp = 0;
  let driver,
    startTag,
    turnTag,
    step = null, // the route step the camera is showing (tap a step in the list)
    walker,
    labels = [],
    press,
    control,
    last = 0;
  let keepClear = [];
  const ro = new ResizeObserver(() => {
    const bounds = surface.getBoundingClientRect();
    keepClear = [...root.querySelectorAll("#modes, #pad .pair, #pad .cross")]
      .map(el => el.getBoundingClientRect())
      .filter(r => r.width && r.top < bounds.bottom)
      .map(r => ({
        left: r.left - bounds.left - 5,
        right: r.right - bounds.left + 5,
        top: r.top - bounds.top - 5,
        bottom: r.bottom - bounds.top + 5,
      }));
    camera?.resize();
  });
  ro.observe(surface);
  ro.observe($("#modes"));
  const tour = $("#tour");
  let touring = false;
  function recenter(fix) {
    const [x, z] = project(fix.lat, fix.lng);
    camera?.follow(x, z);
  }
  const guide = guidance(
    root,
    (progress, follow) => {
      const nextRoute = progress?.route ?? null;
      if (route !== nextRoute || !progress) {
        route = nextRoute;
        refresh();
      } else if (follow) recenter(progress.fix);
      frame();
    },
    preview => select(selected, preview),
    recenter
  );
  window.addEventListener("pagehide", () => {
    if (guide.active) select(selected);
  });
  function setTour(on) {
    touring = on;
    tour.setAttribute("aria-pressed", on);
    tour.querySelector("span").textContent = on ? "หยุด" : "หมุนชม";
    if (on) {
      control = null;
      camera?.cancel();
    }
  }
  tour.onclick = () => setTour(!touring);
  function stop() {
    setTour(false);
    control = null;
    press = null;
    pointers.clear();
    camera?.cancel();
  }
  function tick() {
    let now = performance.now(),
      dt = Math.min(0.045, (now - last) / 1000);
    last = now;
    if (camera) driver?.draw(camera, now, guide.progress);
    if (touring && camera) camera.move("tour", dt);
    if (!control || !camera) return;
    const c = control;
    if (c.held) c.v = Math.min(1, c.v + dt * 6);
    else c.v *= Math.exp(-dt * 15);
    if (c.v < 0.025) {
      control = null;
      return;
    }
    camera.move(c.act, dt * c.v);
  }
  function frame() {
    if (!camera) return;
    driver?.draw(camera, performance.now(), guide.progress);
    const fix = guide.progress?.fix;
    if (walker) {
      let pos;
      if (fix) {
        const [x, z] = project(fix.lat, fix.lng);
        pos = camera.project({ x, y: 0, z });
      }
      walker.hidden = !pos;
      if (pos)
        walker.style.transform =
          "translate(" + pos[0] + "px," + pos[1] + "px) translate(-50%,-50%)";
    }
    if (route && startTag && !guide.active) {
      const [x, z] = project(...route.path[0]),
        pos = camera.project({ x, y: 1, z });
      startTag.hidden = !pos;
      if (pos)
        startTag.style.transform =
          "translate(" +
          Math.round(pos[0]) +
          "px," +
          Math.round(pos[1]) +
          "px) translate(-50%,0)";
    }
    if (turnTag) {
      const s = route && !guide.active && step != null ? route.steps[step] : null;
      const pos = s && camera.project({ x: project(...s.at)[0], y: 1, z: project(...s.at)[1] });
      turnTag.hidden = !pos;
      if (pos) {
        turnTag.textContent = String(step + 1);
        // Above the turn, so it does not cover the "จุดเริ่มต้น" tag (which hangs below the point).
        turnTag.style.transform = `translate(${Math.round(pos[0])}px,${Math.round(pos[1])}px) translate(-50%,-120%)`;
      }
    }
    let taken = [];
    const w = surface.clientWidth,
      h = surface.clientHeight;
    for (let item of labels) {
      const { el, p } = item,
        point = camera.project(p.anchor, p.ids[0]);
      if (!point) {
        el.hidden = true;
        continue;
      }
      let [x, anchorY] = point;
      const active = p.ids.includes(selected);
      if (route && !active) {
        el.hidden = true;
        continue;
      }
      // When the building pin overlaps the entrance, let Platoo mark
      // the door and keep only the place name alongside.
      let beside = false;
      if (route?.path.length && active) {
        const [ex, ez] = project(...route.path.at(-1));
        const end = camera.project({ x: ex, y: 0, z: ez });
        if (end && Math.abs(x - end[0]) < 96 && Math.abs(anchorY - end[1]) < 100) {
          beside = true;
          const gap = Math.min(106, w * 0.29);
          x = end[0] + (end[0] > w / 2 ? -gap : gap);
          anchorY = end[1] + 24;
        }
      }
      el.classList.toggle("beside-guide", beside);
      const width = el.classList.contains("dept-pin") ? 38 : active ? 23 : 19,
        l = x - width,
        r = x + width;
      // Lift a shared pin just enough to clear its neighbour on small screens.
      let y = anchorY;
      if (!active && el.classList.contains("dept-pin")) {
        for (const b of taken) {
          if (b.r + 4 > l && b.l - 4 < r && Math.abs(b.t - (y - 44)) < 45) {
            const above = b.t - 1;
            if (anchorY - above <= 36) y = above;
          }
        }
        el.style.setProperty("--lift", Math.round(anchorY - y) + "px");
      } else el.style.removeProperty("--lift");
      const t = y - 44;
      if (
        x < 0 ||
        y < 0 ||
        x > w ||
        y > h ||
        (!active &&
          (l < 1 ||
            r > w ||
            t < 0 ||
            keepClear.some(
              b => r > b.left && l < b.right && y > b.top && t < b.bottom
            ) ||
            taken.some(
              b => b.r + 4 > l && b.l - 4 < r && Math.abs(b.t - t) < 45
            )))
      ) {
        el.hidden = true;
        continue;
      }
      taken.push({ l, r, t });
      el.hidden = false;
      el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
    }
  }
  function labelState() {
    labels.sort(
      (a, b) =>
        Number(b.p.ids.includes(selected)) -
          Number(a.p.ids.includes(selected)) || a.rank - b.rank
    );
    for (let { el, p } of labels) {
      const active = p.ids.includes(selected);
      el.classList.toggle("marked", active);
      const id = active ? selected : p.ids[0];
      const b = find(id);
      if (el.dataset.placeId === id) continue;
      el.dataset.placeId = id;
      el.innerHTML = b.restroom || b.id === "parking-10"
        ? `<div class="leaflet-pin" style="--pin:#077c95"><b class="has-logo"><i>${photo(b,"wc-icon")}</i></b><small>${esc(b.name)}</small></div>`
        : markerHtml(b, false);
      const logos = mode === 3 ? departmentPins(b) : [];
      const icons = el.querySelector(".has-logo i");
      el.classList.toggle("dept-pin", !!icons && logos.length > 1);
      if (icons && logos.length) {
        icons.innerHTML = logos.map(d =>
          `<img src="${esc(d.logo)}" alt="${esc(d.name)}">`
        ).join("");
      }
    }
  }
  function refresh() {
    setTour(false);
    tour.hidden = mode !== 3 || !!route || guide.active;
    if (startTag) {
      startTag.hidden = !route || guide.active;
      startTag.textContent = from?.kiosk ? "คุณอยู่ที่นี่" : "จุดเริ่มต้น";
    }
    labelState();
    camera?.update(selected, route);
    driver?.start(route, guide.active);
    if (guide.progress && guide.following) recenter(guide.progress.fix);
  }
  function leave() {
    clearOrigin();
    if (guide.active) {
      guide.finish();
      route = null;
      routeMode = false;
    }
    releaseCamera();
  }
  function releaseCamera() {
    driver = null;
    walker = startTag = turnTag = null;
    stamp++;
    visible = false;
    stop();
    camera?.destroy();
    camera = null;
    surface.replaceChildren();
    labels = [];
  }
  function fallback() {
    toast("เปิด 3D ไม่ได้ สลับกลับมาใช้แผนที่ 2D แล้วค่ะ");
    open(2);
  }
  async function open(next = mode) {
    releaseCamera();
    visible = true;
    mode = next;
    tour.hidden = mode !== 3 || !!route || guide.active;
    const ticket = stamp;
    root
      .querySelectorAll("[data-mode]")
      .forEach(b =>
        b.setAttribute("aria-pressed", Number(b.dataset.mode) === mode)
      );
    if (!foot) {
      surface.innerHTML = '<span class="loading">กำลังเปิดแผนที่…</span>';
      const geo = await fetch("/shared/data/campusFootprints.json")
        .then(r => r.json())
        .catch(() => null);
      if (ticket !== stamp) return;
      if (!Array.isArray(geo?.buildings) || !Array.isArray(geo?.roads)) {
        surface.textContent = "โหลดผังไม่สำเร็จ เลือกสถานที่จากรายชื่อได้ค่ะ";
        panel();
        return;
      }
      foot = geo;
    }
    if (!layout) {
      setFootprints(withWalkways(foot, network));
      layout = placeBuildings(places, project);
    }
    panel();
    surface.innerHTML = '<span class="loading">กำลังเปิดแผนที่…</span>';
    try {
      const factory =
        mode === 3 ? (await import("./three-v2.js")).create : flat;
      if (ticket !== stamp) return;
      canvas = document.createElement("canvas");
      canvas.setAttribute("aria-label", "แผนที่วิทยาลัย " + mode + "D");
      surface.replaceChildren(canvas);
      startTag = document.createElement("span");
      startTag.className = "start-tag";
      startTag.hidden = true;
      startTag.textContent = "จุดเริ่มต้น";
      surface.append(startTag);
      turnTag = document.createElement("span");
      turnTag.className = "turn-tag";
      turnTag.hidden = true;
      surface.append(turnTag);
      walker = document.createElement("span");
      walker.className = "walker";
      walker.hidden = true;
      walker.setAttribute("role", "img");
      walker.setAttribute("aria-label", "ตำแหน่งของคุณ");
      surface.append(walker);
      driver = routeDriver(surface, project);
      const popular = [
        ...(mode === 3 ? Object.keys(pinDepartments) : []),
        "wc-cafe", "wc-ict", "wc-food", "parking-10",
        "personnel-registration",
        "general-subjects",
        "football-field",
        "canteen",
        "ict-building",
        "activity-building",
      ];
      // Match the classic grouping of co-located departments.
      const groups = layout.placed.flatMap(p => {
        const pins = p.pins || [];
        const apart = pins.some(a =>
          pins.some(b => Math.hypot(a.x - b.x, a.z - b.z) > 12)
        );
        return apart
          ? pins.map(({ id, x, z }) => ({
              ids: [id],
              anchor: { x, y: p.anchor.y, z },
            }))
          : [p];
      });
      labels = groups.map(p => {
        const el = document.createElement("span");
        el.className = "pin";
        el.setAttribute("aria-hidden", "true");

        surface.append(el);
        const i = popular.indexOf(p.ids[0]);
        return { p, el, rank: i < 0 ? 100 : i };
      });

      camera = factory(canvas, {
        ...layout,
        places,
        foot: FOOTPRINTS,
        dark: root.host.dataset.theme === "dark",
        project,
        center,
        frame,
        tick,
        fail: e => {
          e.preventDefault();
          if (stamp === ticket) fallback();
        },
      });
      camera.resize();
      refresh();
    } catch (err) {
      console.error(err);
      if (mode === 3) fallback();
      else
        surface.textContent =
          "ไม่สามารถแสดงแผนที่ได้ กรุณาเลือกจากรายชื่อสถานที่";
    }
  }
  function placeLogos(b) {
    const logos = departmentPins(b);
    if (!logos.length) return photo(b, "place-logo") || ui["map-pin"];
    const images = logos.map(d =>
      '<img class="place-logo" src="' + esc(d.logo) + '" alt="' + esc(d.name) + '">'
    ).join("");
    return logos.length > 1 ? '<div class="place-emblems">' + images + '</div>' : images;
  }
  function list(items, title) {
    results.innerHTML =
      `<h3>${esc(title)} <small>${items.length} แห่ง</small></h3>` +
      items
        .map(
          b =>
            `<button class="place" data-id="${esc(b.id)}">${placeLogos(b)}<span>${esc(b.shortName)}<small>${esc(b.category)}</small></span>${ui["chevron-right"]}</button>`
        )
        .join("") +
      (items.length
        ? ""
        : "<p>ไม่พบสถานที่ ลองใช้ชื่อสั้น ๆ เช่น ทะเบียน หรือ ห้องสมุด</p>") +
      (title === "เลือกสถานที่ในอาคารนี้"
        ? "<button data-back>กลับรายชื่อทั้งหมด</button>"
        : "");
    results.scrollTop = 0;
  }
  function panel() {
    const b = find(selected);
    $("#map").toggleAttribute("data-selected", !!b);
    if (!b) {
      if (groupIds) return list(groupIds.map(find).filter(Boolean), "เลือกสถานที่ในอาคารนี้");
      let items = search(input.value);
      if (!input.value) {
        const fav = [
          "personnel-registration",
          "general-subjects",
          "canteen",
          "ict-building",
          "discipline-dept",
        ];
        items = [
          ...fav.map(find),
          ...items.filter(x => !fav.includes(x.id)),
        ].filter(Boolean);
      }
      return list(items, input.value ? "ผลการค้นหา" : "สถานที่ในวิทยาลัย");
    }

    const departments = (b.departments ?? [])
      .filter(d => d.floor <= b.floors)
      .map(withDepartmentInfo);
    const emblems = departments.length > 1 && departments.some(d => d.logo)
      ? departments.map(d => {
          const logo = d.logo && /^(?:\/[^/]|https:\/\/)/.test(d.logo)
            ? `<img class="place-logo" src="${esc(d.logo)}" alt="">` : "";
          return `<div class="floor-dept">${logo}<span>${esc(d.name.replace(/^สาขาวิชา|^สาขา/, ""))}</span><small>ชั้น ${esc(String(d.floor))}</small></div>`;
        }).join("")
      : photo(b);
    const detail = `${emblems}<p>${esc(b.description)}</p>
 ${b.floorsDetail?.length ? `<details><summary>ข้อมูลห้อง · ${esc(b.floors)} ชั้น</summary>${b.floorsDetail.map(f => `<p>${esc(f.label)}<small>${esc(f.rooms.join(" · "))}</small></p>`).join("")}</details>` : ""}`;
    const routeInfo = `<p>เลือกจุดเริ่มต้น</p><select id="from" aria-label="เลือกจุดเริ่มต้น">${starts
      .filter(n => n.buildingId !== selected)
      .map(
        n =>
          `<option value="${esc(n.id)}" ${from === n ? "selected" : ""}>${esc(startName(n))}</option>`
      )
      .join("")}</select>
 ${!route ? "<p>ยังไม่มีข้อมูลทางเดินถึงทางเข้าจุดนี้ ลองสอบถามประชาสัมพันธ์ค่ะ</p>" : `<h3>${route.summary}</h3><p class="step-hint">แตะแต่ละขั้นตอนเพื่อดูจุดนั้นบนแผนที่</p><ol class="steps">${route.steps.map((s, i) => `<li><button data-step="${i}" ${step === i ? 'aria-current="step"' : ""} data-en="${esc(s.instructionEn + (s.distance >= 1 ? " " + Math.round(s.distance) + " m" : ""))}">${esc(s.instruction)} ${s.distance >= 1 ? Math.round(s.distance) + " ม." : ""}</button></li>`).join("")}</ol>`}`;
    results.innerHTML = `<button data-back>${ui["arrow-left"]} ${routeMode ? "ข้อมูลสถานที่" : returnToDepartments ? "กลับไปที่สาขาวิชา" : "กลับไปที่รายการ"}</button><h2>${esc(b.name)}</h2>
 <div class="walk-actions">
 <button class="scan-card" data-qr-open>
   <span class="scan-image" aria-hidden="true" data-qr="${esc(handoff(selected))}"></span>
   <span class="scan-copy"><strong>สแกนด้วยมือถือ</strong><span>มือถือจะนำทางให้ระหว่างเดิน</span><b>${ui.maximize}ขยาย QR</b></span>
   <span class="scan-mobile">${ui["qr-code"]}แชร์ผ่าน QR</span>
 </button>
 <button class="primary gps-start" data-navigate>${ui.navigate}เริ่มนำทางด้วย GPS</button>
 <small class="phone-tip">อนุญาตให้ใช้ตำแหน่ง แล้วเดินตามเส้นสีน้ำเงิน น้องปลาทูจะไปกับคุณค่ะ</small>
 ${routeMode ? "" : `<button class="ghost" data-go>${ui.route}ดูเส้นทาง</button>`}
 </div>
 ${routeMode && route ? '<button class="ghost wide" data-replay data-en="Replay route with Platoo">ให้น้องปลาทูพาไปอีกครั้ง</button>' : ""}
 ${routeMode ? routeInfo : detail}`;
    const replay = results.querySelector("[data-replay]");
    if (replay) replay.onclick = () => {
      if (!guide.active) {
        camera?.update(selected, route);
        driver?.start(route, false, true);
      }
    };
    void fillQrCodes(results);
    results.scrollTop = 0;
    if ($("#from"))
      $("#from").onchange = e => {
        from = starts.find(n => n.id === e.target.value);
        select(selected, true);
        if (route) say(route, find(selected));
      };
  }
  function select(id, go = false) {
    guide.finish();
    control = null;
    selected = id || null;
    routeMode = go;
    if (from?.buildingId === id && id) from = defaultStart();
    route = go ? routeTo(from, id) : null;
    step = null;
    panel();
    refresh();
  }
  function choose(ids) {
    if (!ids?.length) return;
    if (!selected && !returnToDepartments) {
      previousLists.push({groupIds, query:input.value, top:results.scrollTop,
        page:window.scrollY, mode, view:camera?.snapshot()});
    }
    if (ids.length === 1) select(ids[0]);
    else {
      groupIds = ids;
      input.value = "";
      select(null);
    }
  }
  function back() {
    if (routeMode) return select(selected);
    if (returnToDepartments) return returnToDepartments();
    const previous = previousLists.pop();
    groupIds = previous?.groupIds ?? null;
    if (previous) input.value = previous.query;
    select(null);
    if (!previous) return;
    results.scrollTop = previous.top;
    window.scrollTo({top:previous.page, behavior:"instant"});
    if (previous.mode === mode && previous.view) camera?.restore(previous.view);
  }
  input.oninput = () => {
    clearOrigin();
    select(null);
  };
  input.onkeydown = e => {
    if (e.key === "Enter" && search(input.value).length === 1)
      choose([search(input.value)[0].id]);
  };
  results.onclick = e => {
    const d = e.target.closest("button")?.dataset;
    if (!d) return;
    if (d.id) choose([d.id]);
    if ("back" in d) back();
    if ("go" in d) {
      select(selected, true);
      if (route) say(route, find(selected));
    }
    if (d.step != null && route?.steps[Number(d.step)]) {
      // Fly to that turn and mark it; the list shows which step is on the map.
      step = Number(d.step);
      control = null;
      setTour(false);
      // Show the turn AND where it leads (the next turn, or the door), not just the road
      // under it: the camera centres between them and backs off to fit both (U-K4).
      const here = project(...route.steps[step].at);
      const nextAt = route.steps[step + 1]?.at ?? route.path?.at?.(-1) ?? route.steps[step].at;
      const there = project(...nextAt);
      const span = Math.hypot(there[0] - here[0], there[1] - here[1]) + 60;
      camera?.follow((here[0] + there[0]) / 2, (here[1] + there[1]) / 2, span);
      results.querySelectorAll("[data-step]").forEach(b => b.toggleAttribute("aria-current", Number(b.dataset.step) === step));
      results.querySelector('[aria-current]')?.setAttribute("aria-current", "step");
      frame();
    }
    if ("navigate" in d && selected) {
      stop();
      guide.start(selected);
    }
    if ("qrOpen" in d) {
      const url = handoff(selected);
      modal(
        "สแกนแล้วเดินตามบนมือถือ",
        `<div class="scan-dialog">
          <strong>${esc(find(selected).name)}</strong>
          <div class="scan-image" data-qr="${esc(url)}"></div>
          <ol><li>เปิดกล้องมือถือ สแกน QR แล้วแตะลิงก์</li>
          <li>แตะ “เริ่มนำทางด้วย GPS” แล้วอนุญาตตำแหน่ง</li>
          <li>เดินตามเส้นสีน้ำเงินและฟังเสียงบอกทาง</li></ol>
          <a class="action" href="${esc(url)}" target="_blank" rel="noopener noreferrer">เปิดลิงก์ ${ui["external-link"]}</a>
        </div>`
      );
      fillQrCodes($("dialog"));
    }
  };
  $("#modes").onclick = e => {
    const n = Number(e.target.closest("button")?.dataset.mode);
    if (n && n !== mode) open(n);
  };
  // All gestures pass through this gate. DOM labels have no independent click handler.
  function delta(e) {
    return [e.clientX, e.clientY];
  }
  surface.addEventListener(
    "pointerdown",
    e => {
      if (!camera) return;
      control = null;
      setTour(false);
      camera.cancel();
      pointers.set(e.pointerId, delta(e));
      if (mode === 2) canvas.setPointerCapture(e.pointerId);
      press =
        pointers.size === 1 && e.isPrimary && e.button === 0
          ? { x: e.clientX, y: e.clientY, t: performance.now(), max: 0 }
          : null;
    },
    true
  );
  function track(e) {
    if (press)
      press.max = Math.max(
        press.max,
        Math.hypot(e.clientX - press.x, e.clientY - press.y)
      );
  }
  surface.addEventListener(
    "pointermove",
    e => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      if (
        guide.active &&
        (pointers.size > 1 ||
          !press ||
          Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5)
      )
        guide.pan();
      for (let sample of e.getCoalescedEvents?.() || []) track(sample);
      track(e);
      const [x, y] = delta(e);
      pointers.set(e.pointerId, [x, y]);
      if (mode === 3) return;
      if (pointers.size === 1) camera.pan(prev[0] - x, prev[1] - y);
      if (pointers.size === 2) {
        const [a, b] = [...pointers].find(([key]) => key !== e.pointerId)[1];
        camera.pan(
          (prev[0] - x) / 2,
          (prev[1] - y) / 2,
          Math.hypot(x - a, y - b) /
            Math.max(1, Math.hypot(prev[0] - a, prev[1] - b)),
          Math.atan2(y - b, x - a) - Math.atan2(prev[1] - b, prev[0] - a)
        );
      }
    },
    true
  );
  surface.addEventListener(
    "pointerup",
    e => {
      if (!pointers.delete(e.pointerId)) return;
      track(e);
      const ok =
        press &&
        press.max < 8 &&
        performance.now() - press.t < 470 &&
        !pointers.size;
      press = null;
      if (!ok || guide.active) return;
      const hit = labels.find(({ el }) => {
        if (el.hidden) return false;
        let r = el.getBoundingClientRect();
        return (
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom
        );
      });
      choose(hit?.p.ids || camera.pick(e.clientX, e.clientY));
    },
    true
  );
  for (let type of ["pointercancel", "lostpointercapture"])
    surface.addEventListener(
      type,
      e => {
        if (pointers.delete(e.pointerId)) press = null;
      },
      true
    );
  surface.addEventListener(
    "wheel",
    e => {
      e.preventDefault();
      guide.pan();
      press = null;
      setTour(false);
      if (mode === 2) camera?.pan(0, 0, Math.exp(-e.deltaY * 0.0014));
    },
    { passive: false }
  );
  for (let b of root.querySelectorAll("[data-cam]")) {
    b.title = b.getAttribute("aria-label");
    const act = b.dataset.cam;
    const begin = id => {
      if (!camera) return;
      stop();
      camera.move(act, 0.085);
      if (!["reset", "top"].includes(act))
        control = { act, id, v: 0.22, held: true };
    };
    b.onpointerdown = e => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      begin(e.pointerId);
    };
    b.onpointerup = b.onlostpointercapture = e => {
      if (control?.id === e.pointerId) control.held = false;
    };
    b.onpointercancel = () => (control = null);
    b.onclick = e => {
      if (e.detail === 0) {
        begin(-1);
        if (control) control.held = false;
      }
    };
  }
  window.addEventListener("blur", stop);
  return {
    open,
    get tracking() {
      return guide.tracking;
    },
    muteGuide: guide.mute,
    setDark(value) {
      camera?.setDark(value);
    },
    reload() {
      layout = null;
      from = starts.find(n => n.id === from?.id) ?? defaultStart();
      if (!find(selected)) {
        guide.finish();
        selected = null;
        routeMode = false;
      }
      route = guide.active
        ? (guide.progress?.route ?? null)
        : routeMode
          ? routeTo(from, selected)
          : null;
      if (visible) open();
    },
    leave,
    stop,
    navigate(id) {
      if (!find(id)) return;
      clearOrigin();
      input.value = "";
      select(id, true);
      stop();
      guide.start(id);
    },
    // onBack: opened from the departments page — "กลับไปที่สาขาวิชา" returns there.
    select(id, go, onBack) {
      clearOrigin();
      returnToDepartments = onBack;
      input.value = "";
      select(id, go);
      if (go && route) say(route, find(id));
    },
    reset() {
      guide.reset();
      leave();
      selected = route = null;
      routeMode = false;
      input.value = "";
      results.replaceChildren();
      from = defaultStart();
      mode = 3;
    },
  };
}
