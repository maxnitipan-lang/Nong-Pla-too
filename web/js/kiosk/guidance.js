import { ui, find } from "./data-v2.js";
import { isEnglish, english } from "./language.js";
import { aiVoiceAvailable, speak, unlockAudio } from "../voice.js";
import { walkMinutes } from "../directions.js";
import { walkUpdate } from "./walk-progress.js";
import { bearingDeg } from "/shared/walkNetwork.js";

function directionIcon(step, next) {
  if (step.maneuver !== "depart" || !next) return arrow[step.maneuver] || "↑";
  const point = ([lat, lng]) => ({ lat, lng });
  return "↑↗→↘↓↙←↖"[
    Math.round(bearingDeg(point(step.at), point(next.at)) / 45) % 8
  ];
}

const messages = {
  locating: ["กำลังหาตำแหน่งของคุณ…", "Finding your location…"],
  denied: [
    "กรุณาอนุญาตตำแหน่งในเบราว์เซอร์ แล้วลองอีกครั้ง",
    "Allow location access in your browser and retry.",
  ],
  unsupported: [
    "เครื่องนี้ใช้ GPS ไม่ได้ ลองเปิดบนมือถือผ่าน HTTPS",
    "Location unavailable. Open on a phone over HTTPS.",
  ],
  outside: [
    "คุณอยู่ห่างจากทางเดินในแผนที่ ลองอีกครั้งเมื่อถึงประตูวิทยาลัย",
    "You’re outside the mapped paths. Try again at the college gate.",
  ],
  weak: [
    "ตำแหน่งยังไม่แม่นยำ ลองออกไปที่โล่ง",
    "Low accuracy. Move to an open area.",
  ],
  lost: ["ไม่พบสัญญาณ GPS ลองหาตำแหน่งอีกครั้ง", "GPS signal lost. Try again."],
  missing: [
    "ยังไม่มีเส้นทางเดินไปยังจุดนี้",
    "No mapped route to this entrance.",
  ],
  expired: [
    "หยุดใช้ตำแหน่งแล้ว แตะเพื่อนำทางต่อ",
    "Location paused. Tap to resume.",
  ],
};
const arrow = {
  left: "↰",
  right: "↱",
  "slight-left": "↖",
  "slight-right": "↗",
  "sharp-left": "↰",
  "sharp-right": "↱",
  uturn: "↶",
  arrive: "✓",
};
export function guidance(root, onChange, onExit, recenter) {
  const $ = s => root.querySelector(s);
  const panel = $("#walkPanel"),
    follow = $("#followMe");
  let target = null,
    progress = null,
    error = "",
    watch = null,
    expiry,
    stale,
    sequence = 0;
  let voice = true,
    playback,
    ai = false,
    following = true;
  const say = (th, en) => (isEnglish() ? en : th);
  const stepText = s => (isEnglish() ? s.instructionEn : s.instruction);
  function mute() {
    playback?.stop();
    playback = null;
  }
  function announce(upcoming = false) {
    if (!voice || !progress || error || $("#sideChat").open) return;
    const { step, until, arrived, reroute } = progress;
    const words = upcoming
      ? say(`อีก ${until} เมตร `, `In ${until} metres, `) +
        stepText(progress.next)
      : (reroute && !arrived
          ? say("ปรับเส้นทางแล้วค่ะ ", "Route updated. ")
          : "") +
        stepText(step) +
        (arrived
          ? ""
          : say(
              ` แล้วเดินต่อ ${until} เมตร`,
              `, then continue for ${until} metres`
            ));
    playback = speak(words, {
      engine: ai ? "ai" : "device",
      rate: 0.96,
      deviceFallback: true,
      firstWaitMs: 2200,
      immediateFallback: true,
    });
    playback.done.catch(() => {});
  }
  function update() {
    if (!target) return;
    const live = progress && !error;
    const done = live && progress.arrived;
    const finished = watch === null && error !== "locating";
    const display = (sel, text) => {
      if ($(sel).textContent !== text) $(sel).textContent = text;
    };
    const b = find(target);
    display("#walkName", isEnglish() ? english(b.name) : b.name);
    panel.dataset.status = done ? "arrived" : error || "live";
    $("#walkPreview").hidden = !finished || done;
    $("#walkRetry").hidden = !finished || done;
    $("#walkVoice").hidden = !live || done;
    $("#walkVoice").innerHTML = voice ? ui["volume-2"] : ui["volume-x"];
    $("#walkVoice").setAttribute("aria-pressed", String(voice));
    $("#walkVoice").setAttribute(
      "aria-label",
      say(
        voice ? "ปิดเสียงบอกทาง" : "เปิดเสียงบอกทาง",
        voice ? "Mute directions" : "Speak directions"
      )
    );
    display(
      "#walkEnd",
      done
        ? say("เสร็จสิ้น", "Done")
        : finished
          ? say("กลับ", "Back")
          : say("หยุดนำทาง", "Stop directions")
    );
    follow.hidden = !live || done;
    follow.setAttribute("aria-pressed", String(following));
    $("#walkNext").hidden = !live || done;
    $("#walkMeter").hidden = !live || done;
    if (!live) {
      display("#turnGlyph", error === "locating" ? "◎" : "!");
      display("#walkCue", say(...messages[error]));
      display(
        "#walkInfo",
        finished
          ? say(
              "เลือกดูเส้นทางโดยไม่ใช้ GPS ได้",
              "Preview a route without GPS."
            )
          : say("ใช้ตำแหน่งจากเครื่องนี้", "Using this device’s location")
      );
      return;
    }
    const { remaining, step, next, until, reroute, fix, route } = progress;
    display("#turnGlyph", directionIcon(step, next));
    display(
      "#walkCue",
      done ? say("ถึงจุดหมายแล้วค่ะ", "You have arrived") : stepText(step)
    );
    display(
      "#walkInfo",
      done
        ? say("หยุดติดตามตำแหน่งแล้ว", "Location tracking stopped")
        : say(
            `เหลือ ${remaining} ม. · ประมาณ ${walkMinutes(remaining)} นาที`,
            `${remaining} m left · ~${walkMinutes(remaining)} min`
          )
    );
    if (!done) {
      const action =
        next?.maneuver === "arrive"
          ? say("ถึงจุดหมาย", "destination")
          : stepText(next || step);
      display(
        "#walkNext",
        say(`อีก ${until} ม. · ${action}`, `In ${until} m · ${action}`)
      );
      $("#walkMeter").value = Math.max(
        0,
        1 - remaining / Math.max(1, route.distance)
      );
    }
    display(
      "#walkStatus",
      done
        ? ""
        : reroute
          ? say("ปรับเส้นทางแล้ว", "Route updated")
          : `GPS ±${Math.ceil(fix.accuracy)} m`
    );
  }
  let lostTimer, warnedStep;
  function release() {
    sequence++;
    clearTimeout(expiry);
    clearTimeout(stale);
    clearTimeout(lostTimer);
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
  }
  function finish() {
    if (!target) return;
    release();
    mute();
    target = null;
    progress = null;
    error = "";
    $("#map").removeAttribute("data-walking");
    panel.hidden = follow.hidden = true;
    $("#walkName").textContent =
      $("#walkCue").textContent =
      $("#walkStatus").textContent =
      $("#walkNext").textContent =
      $("#walkInfo").textContent =
        "";
  }
  function fail(reason) {
    release();
    mute();
    progress = null;
    error = reason;
    $("#walkStatus").textContent = "";
    update();
    onChange(null);
  }
  function awaitSignal() {
    clearTimeout(stale);
    stale = setTimeout(() => fail(error === "weak" ? "weak" : "lost"), 25000);
  }
  function start(id) {
    finish();
    target = id;
    following = true;
    error = "locating";
    warnedStep = null;
    $("#map").dataset.walking = "true";
    panel.hidden = false;
    update();
    onChange(null);
    window.scrollTo(0, 0);
    if (!window.isSecureContext || !navigator.geolocation)
      return fail("unsupported");
    unlockAudio();
    void aiVoiceAvailable().then(v => {
      ai = v;
    });
    const ticket = ++sequence;
    function receive({ coords }) {
      if (ticket !== sequence) return;
      clearTimeout(lostTimer);
      const fix = {
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: coords.accuracy,
      };
      const current = walkUpdate(target, fix, progress);
      if (current.error === "weak") {
        if (error !== "weak") awaitSignal();
        error = "weak";
        $("#walkStatus").textContent = "";
        mute();
        update();
        onChange(null);
        return;
      }
      if (current.error) return fail(current.error);
      const changed =
        !!error ||
        current.route !== progress?.route ||
        current.index !== progress?.index;
      progress = current;
      error = "";
      if (current.arrived) release();
      else clearTimeout(stale);
      update();
      onChange(progress, following);
      if (changed || current.arrived) announce();
      else if (
        current.until <= 15 &&
        current.next &&
        current.next.maneuver !== "arrive" &&
        warnedStep !== current.next
      ) {
        warnedStep = current.next;
        announce(true);
      }
    }
    try {
      watch = navigator.geolocation.watchPosition(
        receive,
        e => {
          if (ticket !== sequence) return;
          if (e.code === 1) return fail("denied");
          // Temporary GPS outages can recover on the same watch.
          clearTimeout(lostTimer);
          lostTimer = setTimeout(() => {
            if (ticket !== sequence || error === "lost") return;
            awaitSignal();
            error = "lost";
            $("#walkStatus").textContent = "";
            mute();
            update();
            onChange(null);
          }, 1200);
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
      );
      awaitSignal();
      expiry = setTimeout(() => fail("expired"), 30 * 60 * 1000);
    } catch {
      fail("denied");
    }
  }
  $("#walkEnd").onclick = () => onExit(false);
  $("#walkPreview").onclick = () => onExit(true);
  $("#walkRetry").onclick = () => start(target);
  $("#walkVoice").onclick = () => {
    voice = !voice;
    if (voice) {
      unlockAudio();
      announce();
    } else mute();
    update();
  };
  follow.onclick = () => {
    following = true;
    update();
    if (progress) recenter(progress.fix);
  };
  new MutationObserver(() => {
    if (target) {
      update();
      announce();
    }
  }).observe(root.host, { attributes: true, attributeFilter: ["data-lang"] });
  return {
    start,
    finish,
    mute,
    reset() {
      finish();
      voice = true;
    },
    pan() {
      if (target) {
        following = false;
        follow.setAttribute("aria-pressed", "false");
      }
    },
    get active() {
      return !!target;
    },
    get tracking() {
      return watch !== null;
    },
    get progress() {
      return error ? null : progress;
    },
    get following() {
      return following;
    },
  };
}
