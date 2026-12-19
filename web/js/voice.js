import { chunk, cleanForSpeech, isEnglishText, speakableEnglish, spokenText, speechPieces, voiceParts } from "../../shared/speechText.js";
import { forVoice } from "../../shared/politeness.js";
import { createSpeechDetector } from "../../shared/listening.js";
// (Converted from client/src/lib/voice.ts — same behaviour.)
// Voice in / voice out for the น้องปลาทู assistant.
//
// Listening
//   • "browser": the Web Speech API (Chrome, Edge, Android, newer Safari) — live
//     captions while you talk, ends by itself when you stop.
//   • "server":  record the mic ourselves (16 kHz WAV), stop on silence, and let
//     the server transcribe it with Gemini — for browsers without the API
//     (Firefox) or when the browser's recogniser fails.
// Speaking
//   • "ai":      natural Thai voice from the server (Gemini TTS, /api/voice/tts)
//   • "device":  the browser's own speechSynthesis with the best Thai voice found
// Every path falls back to the next one, so the kiosk never goes silent.

function recognitionCtor() {
  if (typeof window === "undefined") return undefined;
  const w = window;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const hasBrowserRecognition = () => Boolean(recognitionCtor());

const ua = () => (typeof navigator === "undefined" ? "" : navigator.userAgent);
/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
export const isIOS = () =>
  /iPhone|iPad|iPod/i.test(ua()) ||
  (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test(ua()) || isIOS();
/** LINE / Facebook / Instagram in-app browsers usually can't use the microphone. */
export const inAppBrowser = () =>
  /\bLine\//i.test(ua()) ? "line" : /FBAN|FBAV|Instagram|MicroMessenger|TikTok/i.test(ua()) ? "other" : null;

// Phones only let a page make sound / use the mic's audio graph if it was started
// from a tap. Everything is "unlocked" once, during the first tap, and reused.
let sharedCtx = null;
let player = null;
let ttsUnlocked = false;
const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";

function audioContext() {
  if (!sharedCtx || sharedCtx.state === "closed") {
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === "suspended") void sharedCtx.resume().catch(() => undefined);
  return sharedCtx;
}

function audioPlayer() {
  player ??= new Audio();
  return player;
}

/**
 * Call synchronously inside every tap that may lead to listening or speaking
 * (mic button, send, quick question…). On iOS/Android this is what allows the
 * reply to be played several seconds later and the recorder to hear the mic.
 */
export function unlockAudio() {
  if (typeof window === "undefined") return;
  try {
    audioContext();
    const p = audioPlayer();
    if (!p.src || p.src === SILENT_WAV || p.ended || p.paused) {
      p.src = SILENT_WAV;
      void p.play().catch(() => undefined);
    }
    if (!ttsUnlocked && window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      window.speechSynthesis.speak(u);
      ttsUnlocked = true;
    }
  } catch {
    /* best effort */
  }
}
export const hasMicrophone = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
export const isSecureForMic = () => typeof window === "undefined" || window.isSecureContext;

export async function checkMicrophone() {
  if (!isSecureForMic() || !hasMicrophone()) return "none";
  let permission = "unknown";
  try {
    permission = (await navigator.permissions.query({ name: "microphone" })).state;
  } catch {
    /* Firefox and older Safari can't query the microphone permission */
  }
  if (permission === "denied") return "denied";
  try {
    // Lists devices (without names) even before permission is given.
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audioinput");
    if (inputs.length === 0) return "none";
  } catch {
    /* can't tell — assume there is one */
  }
  return permission === "granted" ? "ok" : "prompt";
}

/** Fires when a mic is plugged in / enabled / removed, or the user comes back from settings. */
export function onMicrophoneMaybeChanged(callback) {
  if (typeof window === "undefined") return () => undefined;
  const onVisible = () => {
    if (document.visibilityState === "visible") callback();
  };
  navigator.mediaDevices?.addEventListener?.("devicechange", callback);
  window.addEventListener("focus", callback);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    navigator.mediaDevices?.removeEventListener?.("devicechange", callback);
    window.removeEventListener("focus", callback);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** The kind of device, for showing the right "how to turn the mic on" steps. */
export function devicePlatform() {
  if (isIOS()) return "ios";
  if (/Android/i.test(ua())) return "android";
  if (/Windows/i.test(ua())) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua())) return "mac";
  return "other";
}

let voiceStatus = null;
const serverVoiceStatus = () =>
  (voiceStatus ??= fetch("/api/voice/status")
    .then(r => (r.ok ? r.json() : {}))
    .catch(() => ({})));
/** Whether the server can speak (Azure / Gemini voice). Cached for the page. */
export function aiVoiceAvailable() {
  return serverVoiceStatus().then(j => Boolean(j.ai));
}
/** Whether the server can turn speech into text (for browsers without their own recognition). */
export function serverSttAvailable() {
  return serverVoiceStatus().then(j => Boolean(j.stt ?? j.ai));
}

// ---------------------------------------------------------------------------
// Text clean-up for speech
// ---------------------------------------------------------------------------

/** Turn a chat reply (markdown, links, emoji) into something pleasant to hear. */
// Only one thing speaks at a time.
let current = null;
export function stopSpeaking() {
  current?.stop();
  current = null;
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}

/** Thai voices installed on this device, best first (female first — Nong Platoo is a girl and says "ค่ะ"). */
export function thaiDeviceVoices() {
  if (typeof window === "undefined" || !window.speechSynthesis) return [];
  const score = v => {
    const n = v.name.toLowerCase();
    let s = 0;
    // Natural-sounding first: Edge "Niwat/Premwadee Online (Natural)", Chrome "Google ไทย".
    // The old Windows "Pattara" voice sounds robotic, so it only wins when nothing else exists.
    if (/natural|neural|premium|enhanced/.test(n)) s += 8;
    else if (/google/.test(n)) s += 6;
    else if (/online/.test(n)) s += 5;
    // A woman's voice, like her AI voice (Aoede) and the "ค่ะ" on screen — Premwadee before Niwat.
    if (isFemaleVoice(v)) s += 4;
    if (!v.localService) s += 1;
    return s;
  };
  return window.speechSynthesis
    .getVoices()
    .filter(v => v.lang.toLowerCase().replace("_", "-").startsWith("th"))
    .sort((a, b) => score(b) - score(a));
}

/**
 * Is this a woman's voice? Almost every Thai device voice is female (Google, Android,
 * Apple Kanya/Narisa, Microsoft Pattara/Premwadee); Niwat is the male one. Many phones name the
 * voice without a gender ("ภาษาไทย ประเทศไทย", "th-th-x-thd-network"), so a voice counts as female
 * unless its name says male. No voice object = the browser's default Thai voice, also female.
 */
export function isFemaleVoice(voice) {
  const n = String(voice?.name ?? "").toLowerCase();
  if (/female|หญิง/.test(n)) return true;
  return !/niwat|\bmale\b|ชาย|\bman\b|\b(david|mark|guy|andrew|brian|daniel|thomas|alex|fred)\b/.test(n);
}

/**
 * A natural-sounding Thai voice built into this device (e.g. Edge's "Niwat Online (Natural)").
 * It starts instantly, while the AI voice needs ~6 s for every new sentence.
 */
export function naturalDeviceVoice() {
  const best = thaiDeviceVoices()[0];
  return best && /natural|online|neural|premium|enhanced|google/i.test(best.name) ? best : null;
}

/** getVoices() is empty until the browser has loaded them — wait up to 1.5 s. */
function voicesReady() {
  if (!window.speechSynthesis || window.speechSynthesis.getVoices().length) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => resolve();
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

/**
 * A clear English voice for English answers (a Thai voice reading English is hard to understand).
 * Natural voices first, female ones next (Nong Platoo is a girl), US/UK accents before others.
 */
export function englishDeviceVoice() {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const score = v => {
    const n = v.name.toLowerCase();
    let s = 0;
    if (/natural|neural|premium|enhanced/.test(n)) s += 8;
    else if (/google/.test(n)) s += 6;
    else if (/online/.test(n)) s += 5;
    if (/multilingual/.test(n)) s += 1;
    if (/\b(aria|jenny|ava|emma|michelle|sonia|libby|natasha|samantha|zira|hazel|susan|karen|moira|tessa|female)\b/.test(n)) s += 3;
    else if (/\b(guy|andrew|brian|christopher|eric|roger|steffan|ryan|thomas|david|daniel|alex|fred|aaron|male)\b/.test(n)) s -= 2;
    if (/^en[-_](us|gb)/i.test(v.lang)) s += 2;
    return s;
  };
  return (
    window.speechSynthesis
      .getVoices()
      .filter(v => /^en[-_]/i.test(v.lang))
      .sort((a, b) => score(b) - score(a))[0] ?? null
  );
}

function speakOnDevice(text, rate, onStart) {
  let stopped = false;
  const done = (async () => {
    if (!window.speechSynthesis) return;
    await voicesReady();
    // Thai answers: the Thai voice. English answers: a clear English voice.
    const english = isEnglishText(text);
    const voice = (english && englishDeviceVoice()) || thaiDeviceVoices()[0];
    // Always ค่ะ / หนู, like the screen and her AI voice — even when the only Thai voice on this
    // device is a man's (Niwat). Answers are written with ครับ / ผม and turned here.
    if (!english) text = forVoice(text, true);
    window.speechSynthesis.cancel();
    let first = true;
    for (const piece of chunk(text)) {
      if (stopped) return;
      await new Promise(resolve => {
        const u = new SpeechSynthesisUtterance(piece);
        u.lang = voice?.lang ?? (english ? "en-US" : "th-TH");
        if (voice) try { u.voice = voice; } catch { /* a voice the browser no longer has: use its default */ }
        u.rate = rate;
        // Some browsers (Chrome on Android, Safari) never fire onend for an utterance — without
        // this the assistant would stay "speaking" forever and hands-free would never listen again.
        const guard = window.setTimeout(resolve, 4000 + (piece.length * 120) / rate);
        const finish = () => {
          window.clearTimeout(guard);
          resolve();
        };
        u.onstart = () => {
          if (first) onStart?.();
          first = false;
        };
        u.onend = finish;
        u.onerror = finish;
        window.speechSynthesis.speak(u);
      });
    }
  })();
  return {
    done,
    stop: () => {
      stopped = true;
      window.speechSynthesis?.cancel();
    },
  };
}

/** How long to wait for one try of the AI voice. */
// One part of an answer (the first sentence, or a short answer whole) takes ~2–6 s.
const FIRST_AUDIO_WAIT_MS = 12000;
/** Waits before the 2nd and 3rd try when the AI voice failed or was too slow. */
const AI_RETRY_DELAYS_MS = [2500, 6000];

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`AI voice took over ${ms / 1000} s`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export { cleanForSpeech, isEnglishText, speakableEnglish, spokenText, speechPieces };

async function fetchAiAudio(text, signal, onlyIfReady = false) {
  const res = await fetch("/api/voice/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(onlyIfReady ? { text, onlyIfReady } : { text }),
    signal,
  });
  if (res.status === 204) return null; // onlyIfReady: no clip made yet
  if (!res.ok) throw new Error(`TTS ${res.status}`);
  return res.blob();
}

/** How long to wait for "is the whole clip already made?" before asking for the parts. */
const READY_CHECK_MS = 1500;
/** How long the rest of an answer may take after the first sentence started. */
const REST_WAIT_MS = 20000;

// Audio made ahead of time (e.g. every step of a walking route), so it plays the moment it is needed.
const madeAhead = new Map();
const MADE_AHEAD_MAX = 40;
let aheadQueue = Promise.resolve();

/** Make the AI voice for `rawText` now, one at a time, and keep it for speak(). */
export function prepareSpeech(rawText) {
  const text = spokenText(rawText);
  if (!text || madeAhead.has(text)) return;
  const made = (aheadQueue = aheadQueue.catch(() => undefined).then(() => fetchAiAudio(text)));
  made.catch(() => madeAhead.delete(text));
  madeAhead.set(text, made);
  while (madeAhead.size > MADE_AHEAD_MAX) madeAhead.delete(madeAhead.keys().next().value);
}

/** Speak `text`. The AI voice is tried up to 3 times; the device voice only if `options.deviceFallback`. */
export function speak(rawText, options) {
  stopSpeaking();
  // English answers skip the Thai reading rules ("IT" would become Thai sounds), and the Thai
  // names in brackets ("Building 85 (อาคาร 85 ปี)") are left out. The AI voice speaks both languages.
  const text = spokenText(rawText);
  if (!text) return { done: Promise.resolve(), stop: () => undefined };
  const rate = Math.min(1.3, Math.max(0.7, options.rate ?? 1));

  const controller = new AbortController();
  let audio = null;
  let fallback = null;

  // AI voice: at most 2 requests (voiceParts), so the first sentence plays after a couple of
  // seconds while the rest is being made.
  const playBlob = (blob, first) => {
    const url = URL.createObjectURL(blob);
    audio = audioPlayer(); // unlocked during the user's tap — a new Audio() would be blocked on iOS
    audio.src = url;
    audio.playbackRate = rate;
    audio.preservesPitch = true;
    let onEnded = null;
    let meter = null;
    // Read the existing reply buffer only. The media element stays connected
    // exactly as before, so a failed decode cannot interrupt playback.
    if (options.onLevel && sharedCtx && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const ctx = sharedCtx;
      void blob.arrayBuffer().then(data => ctx.decodeAudioData(data)).then(buffer => {
        if (controller.signal.aborted || audio.onended !== onEnded) return;
        const samples = buffer.getChannelData(0);
        const windowSize = Math.round(buffer.sampleRate * 0.045);
        meter = setInterval(() => {
          if (audio.paused || controller.signal.aborted) return;
          const i = Math.floor(audio.currentTime * buffer.sampleRate);
          if (i < samples.length) options.onLevel(Math.min(1, rms(samples.subarray(i, i+windowSize))*7));
        }, 45);
      }).catch(() => { /* device playback uses the phase-based animation */ });
    }
    return new Promise((resolve, reject) => {
      onEnded = () => resolve();
      audio.onplay = () => first && options.onStart?.();
      audio.onended = onEnded;
      audio.onerror = () => reject(new Error("audio playback failed"));
      audio.onpause = () => {
        if (controller.signal.aborted) resolve();
      };
      audio.play().catch(reject);
    }).finally(() => {
      clearInterval(meter);
      URL.revokeObjectURL(url);
      // The player is shared and reused by unlockAudio() on the next tap — don't let that
      // silent unlock sound fire this reply's handlers (e.g. switch the UI to "speaking").
      // Only if a newer reply has not already taken the player over.
      if (audio.onended === onEnded) audio.onplay = audio.onended = audio.onerror = audio.onpause = null;
    });
  };

  const done = (async () => {
    if (options.engine === "ai") {
      // Never more than 2 requests: every request comes out in a slightly different voice,
      // so speaking sentence by sentence made the voice change mid-answer (3e069f2).
      // A slow or failed request is tried again (a busy minute passes by itself); the device
      // voice is only used if the phone blocked the sound or the caller asks for it
      // (options.deviceFallback). Otherwise the answer stays on screen without a voice.
      let started = false;
      let blocked = false;
      // P1-3: a long answer is asked for in 2 parts (first sentence, rest), so the voice starts
      // after ~2 s instead of ~5.5 s. But a clip of the whole answer that was already made
      // (ready-made answers, a repeat question) plays whole: same voice throughout, no new quota.
      let parts = voiceParts(text);
      let whole = madeAhead.get(text) ?? null;
      if (!whole && parts.length > 1) {
        whole = await withTimeout(fetchAiAudio(text, controller.signal, true), READY_CHECK_MS).catch(() => null);
        if (controller.signal.aborted) return;
      }
      if (whole) parts = [text];
      // Both parts are asked for at once; the rest is played when the first one ends.
      let rest = parts.length > 1 ? fetchAiAudio(parts[1], controller.signal) : null;
      rest?.catch(() => undefined); // handled when awaited
      for (let attempt = 0; attempt <= AI_RETRY_DELAYS_MS.length && !blocked; attempt++) {
        try {
          const ready = attempt === 0 ? whole : undefined;
          const blob = await withTimeout(ready ? Promise.resolve(ready) : fetchAiAudio(parts[0], controller.signal), options.firstWaitMs ?? FIRST_AUDIO_WAIT_MS);
          if (controller.signal.aborted) return;
          started = true;
          await playBlob(blob, true);
          if (controller.signal.aborted || !rest) return;
          // The rest: one more try if it failed; never the device voice part-way through.
          let restBlob = await withTimeout(rest, REST_WAIT_MS).catch(() => null);
          if (!restBlob && !controller.signal.aborted) restBlob = await withTimeout(fetchAiAudio(parts[1], controller.signal), REST_WAIT_MS).catch(() => null);
          if (restBlob && !controller.signal.aborted) await playBlob(restBlob, false);
          return;
        } catch (error) {
          if (controller.signal.aborted) return;
          // Once the AI voice has started, never switch to another voice part-way through
          // (unless the phone blocked the sound before it began: then the device voice tries).
          if (started && error?.name !== "NotAllowedError") return;
          if (error?.name === "NotAllowedError") {
            blocked = true;
            break;
          }
          console.warn(`[voice] AI voice failed (try ${attempt + 1}):`, error);
          if (options.immediateFallback) break;
          if (attempt < AI_RETRY_DELAYS_MS.length) {
            await new Promise((resolve) => setTimeout(resolve, AI_RETRY_DELAYS_MS[attempt]));
            if (controller.signal.aborted) return;
          }
        }
      }
      if (!blocked && !options.deviceFallback) return;
    }
    fallback = speakOnDevice(text, rate, options.onStart);
    await fallback.done;
  })();

  const speech = {
    done,
    stop: () => {
      controller.abort();
      audio?.pause();
      fallback?.stop();
    },
  };
  current = speech;
  return speech;
}

const MIC_DENIED = "ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน — กดอนุญาตไมโครโฟนที่แถบที่อยู่ของเบราว์เซอร์ แล้วรีเฟรชหน้า (F5)";
const MIC_BLOCKED_BY_SYSTEM =
  'ระบบปฏิบัติการปิดไมโครโฟนไว้สำหรับเบราว์เซอร์ — Windows: Settings → Privacy & security → Microphone เปิด "Microphone access" และ "Let desktop apps access your microphone" แล้วรีเฟรชหน้า';
const MIC_BUSY =
  "ไมโครโฟนถูกโปรแกรมอื่นใช้อยู่หรือเปิดไม่ได้ (เช่น Zoom, Teams, Discord) — ปิดโปรแกรมนั้น หรือเลือกไมค์ตัวอื่นในการตั้งค่าเบราว์เซอร์";
const NO_MIC = "ไม่พบไมโครโฟนในอุปกรณ์นี้";
const INSECURE = "เบราว์เซอร์อนุญาตให้ใช้ไมโครโฟนเฉพาะเว็บที่เป็น https (หรือ localhost)";

/** A Thai explanation for a getUserMedia error that says what to fix. */
function micErrorMessage(error) {
  const { name = "", message = "" } = error ?? {};
  if (name === "NotAllowedError" || name === "SecurityError") {
    // Chrome/Edge: "Permission denied by system" = blocked by Windows/macOS, not by the site setting.
    return /system/i.test(message) ? MIC_BLOCKED_BY_SYSTEM : MIC_DENIED;
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return MIC_BUSY;
  return NO_MIC;
}

/**
 * The browser recogniser only says "not-allowed" / "audio-capture" — open the mic
 * ourselves to find the real reason. If the mic works, the recogniser itself is
 * what is blocked: report it as a recogniser error so the caller can switch to
 * the server engine.
 */
async function diagnoseMic() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());
    return "recognizer:not-allowed";
  } catch (error) {
    return micErrorMessage(error);
  }
}

/** Mic stream + analyser, for the level meter and for recording. */
async function openMic() {
  if (!isSecureForMic()) throw new Error(INSECURE);
  if (!hasMicrophone()) throw new Error(NO_MIC);
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (error) {
    throw new Error(micErrorMessage(error));
  }
  const ctx = audioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  return { stream, ctx, analyser, source };
}

function rms(buf) {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
}

function startLevelMeter(analyser, onLevel) {
  if (!onLevel) return () => undefined;
  const buf = new Float32Array(analyser.fftSize);
  const id = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    onLevel(Math.min(1, rms(buf) * 8));
  }, 50);
  return () => window.clearInterval(id);
}

/** Browser engine: Web Speech API, with the mic opened separately just for the level meter. */
function listenWithBrowser(cb) {
  const Ctor = recognitionCtor();
  const rec = new Ctor();
  rec.lang = document.documentElement.lang === "en" ? "en-US" : "th-TH";
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finalText = "";
  let interimText = "";
  let cancelled = false;
  let failure = null;
  let cleanupMeter = () => undefined;
  let mic = null;

  const result = new Promise((resolve, reject) => {
    rec.onresult = event => {
      interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interimText += r[0].transcript;
      }
      cb.onInterim?.((finalText + interimText).trim());
    };
    rec.onerror = event => {
      if (event.error === "no-speech" || event.error === "aborted") return; // onend resolves with ""
      // onend follows straight away — it waits for this diagnosis instead of resolving "".
      if (event.error === "not-allowed" || event.error === "audio-capture") failure = diagnoseMic();
      else reject(new Error(`recognizer:${event.error}`)); // e.g. "network" → caller may retry with the server engine
    };
    rec.onend = () => {
      cleanupMeter();
      mic?.stream.getTracks().forEach(t => t.stop());
      mic?.source.disconnect();
      if (failure && !cancelled) {
        void failure.then(message => reject(new Error(message)));
        return;
      }
      resolve(cancelled ? "" : (finalText || interimText).trim());
    };
  });

  // Level meter is optional. Phones hand the microphone to one user at a time, so
  // opening it a second time there would starve the recogniser — skip it.
  if (!isMobileDevice())
    void openMic()
      .then(m => {
        mic = m;
        cleanupMeter = startLevelMeter(m.analyser, cb.onLevel);
      })
      .catch(() => undefined);

  try {
    rec.start();
  } catch {
    /* already started */
  }

  return {
    engine: "browser",
    result,
    stop: () => rec.stop(),
    cancel: () => {
      cancelled = true;
      rec.abort();
    },
  };
}

/** Server engine: record 16 kHz WAV until silence, then POST to /api/voice/stt. */
/** Longest wait for the AI listener before giving up on this question (it used to hang ~30 s). */
const STT_WAIT_MS = 15_000;

function listenWithServer(cb) {
  let stopNow = null;
  let stopRequested = false;
  let cancelled = false;
  audioContext(); // create/resume now, while we're still inside the user's tap

  const result = (async () => {
    const mic = await openMic();
    const { ctx, source, analyser, stream } = mic;
    // One processor, two channels: 0 = the mic as it is (what gets sent), 1 = the mic through a
    // speech-band filter (≈ 250–3800 Hz), used only to decide whether someone is talking —
    // fans, hum and traffic rumble sit below that band.
    // Two high-pass stages (steep): a loud hum or rumble must not set the "room noise" so high
    // that a voice over it is not heard.
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 250;
    const highpass2 = ctx.createBiquadFilter();
    highpass2.type = "highpass";
    highpass2.frequency.value = 250;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 3800;
    const merger = ctx.createChannelMerger(2);
    source.connect(merger, 0, 0);
    source.connect(highpass);
    highpass.connect(highpass2);
    highpass2.connect(lowpass);
    lowpass.connect(merger, 0, 1);
    const processor = ctx.createScriptProcessor(4096, 2, 1);
    const chunks = [];
    const loud = []; // per chunk: was someone speaking? (used to cut the silence before sending)
    const cleanupMeter = startLevelMeter(analyser, cb.onLevel);

    // Voice activity detection: needs ≈ 0.25 s of sound, follows the room's noise (shared/listening.js).
    const detector = createSpeechDetector();
    let heardSpeech = false;

    await new Promise(resolve => {
      stopNow = resolve;
      // Stopped or cancelled while the mic permission prompt was still open.
      if (stopRequested || cancelled) return resolve();
      processor.onaudioprocess = e => {
        chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
        const band = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : e.inputBuffer.getChannelData(0);
        const r = detector.push(rms(band), performance.now());
        loud.push(r.loud);
        heardSpeech = r.heard;
        if (r.done) resolve(); // paused after speaking, nobody spoke, or the 10 s cap
      };
      merger.connect(processor);
      processor.connect(ctx.destination);
    });

    processor.disconnect();
    merger.disconnect();
    lowpass.disconnect();
    highpass.disconnect();
    highpass2.disconnect();
    source.disconnect();
    cleanupMeter();
    stream.getTracks().forEach(t => t.stop());
    const sampleRate = ctx.sampleRate;
    if (cancelled || !heardSpeech) return "";

    cb.onProcessing?.();
    // Send only the speech (plus a little air): the silence before and after made the file
    // several times bigger and the AI slower to answer.
    const first = loud.indexOf(true);
    const last = loud.lastIndexOf(true);
    const pad = Math.ceil((0.5 * sampleRate) / 4096);
    const wav = encodeWav16k(chunks.slice(Math.max(0, first - pad), last + pad + 1), sampleRate);
    // The AI (Gemini) always does the listening: a slow or failed try is sent once more
    // instead of switching to the browser's recogniser.
    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (cancelled) return "";
      try {
        res = await fetch("/api/voice/stt", {
          method: "POST",
          headers: { "Content-Type": "audio/wav" },
          body: wav,
          signal: AbortSignal.timeout(STT_WAIT_MS),
        });
        if (res.ok || res.status === 429) break;
      } catch {
        res = null; // too slow or no network
      }
    }
    if (cancelled) return "";
    if (!res) throw new Error("ฟังเสียงช้าเกินไป — แตะไมค์แล้วลองพูดอีกครั้งค่ะ");
    if (res.status === 429) throw new Error("พูดถามบ่อยเกินไป — รอสักครู่แล้วลองใหม่ค่ะ");
    if (!res.ok) throw new Error("ฟังเสียงไม่สำเร็จ — แตะไมค์แล้วลองพูดใหม่ หรือพิมพ์คำถามแทนค่ะ");
    const json = await res.json();
    return (json.text ?? "").trim();
  })();

  return {
    engine: "server",
    result,
    stop: () => {
      stopRequested = true;
      stopNow?.();
    },
    cancel: () => {
      cancelled = true;
      stopNow?.();
    },
  };
}

/** Downsample float chunks to 16 kHz mono 16-bit WAV. */
function encodeWav16k(chunks, inRate) {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const joined = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    joined.set(c, offset);
    offset += c.length;
  }
  const outRate = 16000;
  const ratio = inRate / outRate;
  const outLen = Math.floor(total / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    // Average the source samples that fall into this output sample (cheap low-pass).
    const start = Math.floor(i * ratio);
    const end = Math.min(total, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += joined[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buffer = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(buffer);
  const write = (o, s) => [...s].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  new Int16Array(buffer, 44).set(pcm);
  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Listen for one spoken question. Uses the browser recogniser when there is one,
 * otherwise (or when `prefer` is "server") records and transcribes on the server.
 */
export function listen(cb, prefer) {
  // (Callers decide; see preferredListenEngine.)
  if (!isSecureForMic()) {
    return {
      engine: "browser",
      result: Promise.reject(new Error(INSECURE)),
      stop: () => undefined,
      cancel: () => undefined,
    };
  }
  const engine = prefer ?? (hasBrowserRecognition() ? "browser" : "server");
  return engine === "browser" && hasBrowserRecognition() ? listenWithBrowser(cb) : listenWithServer(cb);
}

/**
 * Which recogniser to use: the server (AI) whenever it can listen — it hears Thai and English
 * and writes each in its own language, so an English question gets an English answer.
 * The browser recogniser only knows one language (Thai) and is the fallback.
 */
export function preferredListenEngine(serverAvailable) {
  if (serverAvailable) return "server";
  return hasBrowserRecognition() ? "browser" : "server";
}
