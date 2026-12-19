// Voice for the "น้องปลาทู" assistant.
//
// Text to speech tries, in order:
//   1. Azure Speech (th-TH Neural voices — clear, same voice every time, large free tier)
//   2. Gemini TTS (same key as the chat) — only with GEMINI_TTS=1 (off by default: its Thai is
//      sometimes garbled and the free quota runs out fast)
//   3. nothing → the browser uses the device's own voice
//
//   AZURE_SPEECH_KEY / AZURE_SPEECH_REGION   from the Azure "Speech" resource (Keys and Endpoint)
//   AZURE_TTS_VOICE   default "th-TH-NiwatNeural" (male) — or "th-TH-PremwadeeNeural" (female)
//   AZURE_TTS_RATE    default "+0%" (e.g. "+10%" faster, "-10%" slower)
//
//   POST /api/voice/tts   { text }            → audio/wav (natural Thai voice)
//   POST /api/voice/stt   body = audio/wav    → { text } (Thai or English, as spoken)
//
// The browser prefers its own speech engines when they're good enough (Chrome's
// live recognition, an installed Thai voice) and falls back to these routes
// otherwise, so voice works on any kiosk/phone browser. Both routes are rate
// limited per IP to protect the free-tier quota.
//
//   GEMINI_API_KEY / CHAT_API_KEY   same key as the chatbot
//   TTS_MODEL   default "gemini-3.8-flash-tts"     (Thai-capable; so is the -lite TTS)
//   TTS_FALLBACK_MODEL  optional second model, used while the first is out of quota
//   TTS_VOICE   default "Aoede" (female, Nong Platoo's voice) — e.g. "Leda", "Zephyr", "Kore" (female),
//               "Puck", "Charon" (male) — see https://ai.google.dev/gemini-api/docs/speech-generation
//
// Answers are written with "ครับ / ผม"; a female voice gets "ค่ะ / หนู" just before it speaks.
//   STT_MODEL   default = CHAT_MODEL or "gemini-3.5-flash-lite"

import express from "express";
import { allow } from "./rateLimit.js";
import { forVoice } from "../shared/politeness.js";
import { loadSpeech, saveSpeech } from "./ttsStore.js";
import { geminiHeaders, geminiOrigin } from "./geminiProxy.js";
import { voiceParts } from "../shared/speechText.js";

const API_KEY = process.env.GEMINI_API_KEY || process.env.CHAT_API_KEY || "";
const API_BASE = `${geminiOrigin()}/v1beta`;
const TTS_MODEL = process.env.TTS_MODEL || "gemini-3.8-flash-tts";
/** Second Gemini voice model with its own quota: used while the first one's quota is used up. */
const TTS_FALLBACK_MODEL = (process.env.TTS_FALLBACK_MODEL || "").trim();
const TTS_MODELS = [TTS_MODEL, TTS_FALLBACK_MODEL].filter((m, i, all) => m && all.indexOf(m) === i);
const TTS_VOICE = process.env.TTS_VOICE || "Aoede";
const STT_MODEL = process.env.STT_MODEL || process.env.CHAT_MODEL || "gemini-3.5-flash-lite";

const AZURE_KEY = process.env.AZURE_SPEECH_KEY || "";
const AZURE_REGION = process.env.AZURE_SPEECH_REGION || "";
const AZURE_VOICE = process.env.AZURE_TTS_VOICE || "th-TH-NiwatNeural";
const AZURE_RATE = process.env.AZURE_TTS_RATE || "+0%";
export const isAzureConfigured = () => AZURE_KEY.length > 0 && AZURE_REGION.length > 0;
const GEMINI_TTS = process.env.GEMINI_TTS === "1" && API_KEY.length > 0;

/** Gemini's female voices (the rest are male). Azure: Premwadee and Achara are female, Niwat male. */
const GEMINI_FEMALE = /^(zephyr|kore|leda|aoede|callirrhoe|autonoe|despina|erinome|laomedeia|achernar|gacrux|pulcherrima|vindemiatrix|sulafat)$/i;
export const isFemaleAiVoice = (name) => GEMINI_FEMALE.test(name) || /premwadee|achara/i.test(name);

const MAX_TTS_CHARS = 1200;
const MAX_STT_BYTES = 6 * 1024 * 1024; // ~3 min of 16 kHz mono WAV

/** Some AI voice exists (Azure or Gemini). Speech-to-text still needs the Gemini key. */
export const isVoiceConfigured = () => isAzureConfigured() || GEMINI_TTS;

// ---------------------------------------------------------------------------
// WAV helpers
// ---------------------------------------------------------------------------

/** Wrap raw 16-bit little-endian mono PCM in a WAV header. */
export function pcmToWav(pcm, sampleRate = 24_000) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Audio from the API may be a full WAV or headerless PCM ("audio/l16;rate=24000"). */
function toWav(data, mimeType = "") {
  if (data.subarray(0, 4).toString("ascii") === "RIFF") return data;
  const rate = Number(/rate=(\d+)/i.exec(mimeType)?.[1]) || 24_000;
  return pcmToWav(data, rate);
}

/** Find the first base64 audio blob anywhere in a response (both API shapes). */
function findAudio(node) {
  if (!node || typeof node !== "object") return null;
  const part = node;
  const inline = part.inlineData ?? part.inline_data;
  if (inline?.data) return { data: inline.data, mimeType: inline.mimeType ?? inline.mime_type ?? "" };
  const mime = part.mime_type ?? part.mimeType ?? "";
  if (typeof part.data === "string" && part.data.length > 100 && (mime.startsWith("audio") || !mime)) {
    return { data: part.data, mimeType: mime };
  }
  for (const value of Object.values(node)) {
    const found = findAudio(value);
    if (found) return found;
  }
  return null;
}

async function postJson(url, body, timeoutMs) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...geminiHeaders(), "x-goog-api-key": API_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

/** Which TTS API answered last (0 = Interactions, 1 = generateContent). */
let preferredTts = 0;

const ttsCache = new Map();
const TTS_CACHE_MAX = 300;

/** Voices being made right now, so two requests for the same text share one. */
const ttsInFlight = new Map();

/**
 * After Google says the voice quota is used up (HTTP 429), stop asking for 20 seconds: a busy
 * minute clears by itself (the browser tries again), and we don't hammer a limit that is hit.
 */
const QUOTA_PAUSE_MS = 20 * 1000;
/** The day's quota is gone: check again every 10 minutes (it comes back when Google resets it). */
const DAY_QUOTA_PAUSE_MS = 10 * 60 * 1000;
/** Per model: when it may be asked again. */
const modelPausedUntil = new Map();
const modelPaused = m => Date.now() < (modelPausedUntil.get(m) ?? 0);
const geminiPaused = () => TTS_MODELS.every(modelPaused);
const quotaPausedUntil = () => Math.min(...TTS_MODELS.map(m => modelPausedUntil.get(m) ?? 0));
/** No AI voice right now: Azure isn't set up and Gemini's quota is used up. */
export const aiVoicePaused = () => !isAzureConfigured() && geminiPaused();

/** The voice that speaks first (Azure if set up, else Gemini): stored clips are kept per voice. */
const AZURE_ID = () => `azure:${AZURE_VOICE}:${AZURE_RATE}`;
const GEMINI_ID = (model = TTS_MODEL) => `gemini:${model}:${TTS_VOICE}`;
/** Where stored clips may be: Azure's, or any of the Gemini models' (same Leda voice). */
const storedVoices = () => (isAzureConfigured() ? [AZURE_ID()] : TTS_MODELS.map(GEMINI_ID));

export function synthesizeSpeech(text) {
  const cached = ttsCache.get(text);
  if (cached) return Promise.resolve(cached);
  if (ttsInFlight.has(text)) return ttsInFlight.get(text);
  const job = (async () => {
    // Made before (also before a restart): play it from the database, no new cost.
    const voices = storedVoices();
    for (const voice of voices) {
      const stored = await loadSpeech(voice, text);
      if (stored) return stored;
    }
    if (aiVoicePaused()) throw new Error("AI voice paused: quota used up (HTTP 429)");
    const made = await makeSpeech(text);
    // Keep the clip under the voice that made it (Azure's backup Gemini clips are not kept).
    if (voices.includes(made.voice)) void saveSpeech(made.voice, text, made.wav);
    return made.wav;
  })()
    .then(wav => {
      if (ttsCache.size >= TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value);
      ttsCache.set(text, wav);
      return wav;
    })
    .finally(() => ttsInFlight.delete(text));
  ttsInFlight.set(text, job);
  return job;
}

/**
 * Start making the voice for a chat answer as soon as the answer exists, before the browser
 * asks for it — the browser's request then joins this one instead of starting from zero.
 */
export function prepareSpeech(text) {
  if (!isVoiceConfigured() || !text) return;
  // The same parts the browser asks for (web/js/voice.js speak → voiceParts): the first
  // sentence, then the rest. Both start now, so the rest is ready when the first ends.
  for (const part of voiceParts(text.slice(0, MAX_TTS_CHARS))) synthesizeSpeech(part).catch(() => undefined);
}

/**
 * The clip for `text` if it was already made (memory or database), without making it.
 * Ready-made answers are kept whole: the browser plays the whole clip when there is one,
 * so no new clip (and no quota) is spent splitting them.
 */
export async function readySpeech(text) {
  const cached = ttsCache.get(text);
  if (cached) return cached;
  for (const voice of storedVoices()) {
    const stored = await loadSpeech(voice, text).catch(() => null);
    if (stored) {
      if (ttsCache.size >= TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value);
      ttsCache.set(text, stored);
      return stored;
    }
  }
  return null;
}

/** Azure first, then Gemini. Returns the WAV and which voice made it. */
async function makeSpeech(text) {
  let azureError;
  if (isAzureConfigured()) {
    try {
      return { wav: await azureSpeech(forVoice(text, isFemaleAiVoice(AZURE_VOICE))), voice: AZURE_ID() };
    } catch (error) {
      azureError = error;
      console.warn("[Voice] Azure TTS failed:", error instanceof Error ? error.message : error);
    }
  }
  if (!GEMINI_TTS) throw azureError ?? new Error("ยังไม่ได้ตั้งค่าเสียง AI");
  if (geminiPaused()) throw new Error("AI voice paused: quota used up (HTTP 429)");
  const words = forVoice(text, isFemaleAiVoice(TTS_VOICE));
  let lastError;
  // First model with quota left; on a 429 rest that model and try the next.
  for (const model of TTS_MODELS) {
    if (modelPaused(model)) continue;
    try {
      return { wav: await geminiSpeech(words, model), voice: GEMINI_ID(model) };
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : "";
      if (!/HTTP 429/.test(message)) throw error;
      const perDay = /per\s*day|PerDay|RPD/i.test(message);
      modelPausedUntil.set(model, Date.now() + (perDay ? DAY_QUOTA_PAUSE_MS : QUOTA_PAUSE_MS));
      console.warn(`[Voice] ${model} quota used up (429${perDay ? ", day" : ""}): trying the next model`);
    }
  }
  throw lastError ?? new Error("AI voice paused: quota used up (HTTP 429)");
}

const escapeXml = s => s.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);

/** Azure Speech REST: SSML in, 24 kHz 16-bit mono WAV out (same format as the Gemini path). */
export async function azureSpeech(text) {
  const ssml =
    `<speak version="1.0" xml:lang="th-TH"><voice name="${AZURE_VOICE}">` +
    `<prosody rate="${AZURE_RATE}">${escapeXml(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": AZURE_KEY,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
      "User-Agent": "nong-platoo",
    },
    body: ssml,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Azure HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const wav = Buffer.from(await res.arrayBuffer());
  if (wav.length < 100) throw new Error("Azure returned no audio");
  return wav;
}

async function geminiSpeech(text, model = TTS_MODEL) {
  let audio = null;
  let lastError;
  // Current Interactions API first, then the older generateContent shape.
  const attempts = [
    () =>
      postJson(
        `${API_BASE}/interactions`,
        {
          model,
          input: [
            {
              type: "user_input",
              // Only the words to say: a style instruction in the text gets read out loud.
              content: [{ type: "text", text }],
            },
          ],
          response_format: { type: "audio" },
          generation_config: { speech_config: [{ voice: TTS_VOICE }] },
        },
        15_000
      ),
    () =>
      postJson(
        `${API_BASE}/models/${model}:generateContent`,
        {
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: TTS_VOICE } } },
          },
        },
        15_000
      ),
  ];
  // Try the API that worked last time first: when the first one is failing, waiting for it on
  // every sentence made replies take 30 s.
  const order = preferredTts === 1 ? [1, 0] : [0, 1];
  for (const i of order) {
    try {
      audio = findAudio(await attempts[i]());
      if (audio) {
        preferredTts = i;
        break;
      }
    } catch (error) {
      lastError = error;
      // Out of quota: the other API shares it, so asking there only burns another request.
      if (/HTTP 429/.test(error instanceof Error ? error.message : "")) break;
    }
  }
  if (!audio) throw lastError instanceof Error ? lastError : new Error("ไม่ได้รับเสียงจาก AI");

  return toWav(Buffer.from(audio.data, "base64"), audio.mimeType);
}

// ---------------------------------------------------------------------------
// Speech to text (fallback for browsers without live recognition)
// ---------------------------------------------------------------------------

export async function transcribeSpeech(wav) {
  const startedAt = Date.now();
  const json = await postJson(
    `${API_BASE}/models/${STT_MODEL}:generateContent`,
    {
      contents: [
        {
          parts: [
            { inline_data: { mime_type: "audio/wav", data: wav.toString("base64") } },
            {
              text:
                "ไฟล์นี้อัดจากไมค์ของตู้ประชาสัมพันธ์ในที่ที่มีคนพลุกพล่าน " +
                "ถอดความเฉพาะเสียงของผู้พูดหลักที่พูดใกล้ไมค์ที่สุด (เสียงดังและชัดที่สุด) ตามที่พูดจริง " +
                "ไม่ต้องถอดเสียงคนคุยกันด้านหลัง เสียงประกาศ เสียงเพลง หรือเสียงที่เบาและไกล " +
                "เขียนในภาษาที่ผู้พูดใช้: พูดไทยให้เขียนเป็นภาษาไทย " +
                "พูดอังกฤษให้เขียนเป็นภาษาอังกฤษ (ห้ามแปล ห้ามเขียนคำอังกฤษเป็นตัวอักษรไทย) " +
                "ตอบเฉพาะข้อความที่ถอดได้ ไม่ต้องอธิบาย ไม่ต้องใส่เวลา (timestamp) หรือคำบรรยายเสียง " +
                "ถ้าไม่มีผู้พูดหลัก หรือฟังผู้พูดหลักไม่ชัดพอจะรู้ว่าพูดอะไร ให้ตอบว่างเปล่า ห้ามเดา",
            },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    },
    20_000
  );
  const text = json.candidates?.[0]?.content?.parts?.map(p => p.text ?? "").join("") ?? "";
  // How long Google (through the proxy, if set) took: shows in the Render log where the wait is.
  console.log(`[Voice] STT ${Math.round(wav.length / 1024)} KB audio → ${Date.now() - startedAt} ms`);
  return cleanTranscript(text);
}

/**
 * The model sometimes "transcribes" silence or noise as a timestamp ("00:00"),
 * a sound tag ("[เสียงลม]", "(silence)") or punctuation. Those are not questions —
 * return "" so the app says it did not hear anything instead of asking the bot "00:00".
 */
export function cleanTranscript(raw) {
  const text = raw
    .replace(/^["'“”\s]+|["'“”\s]+$/g, "")
    .replace(/\[[^\]]*\]|\([^)]*(silence|noise|music|เสียง|เงียบ)[^)]*\)/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!text) return "";
  if (/^[\d\s:.,\-–—]+$/.test(text)) return ""; // "00:00", "0:01 - 0:03"
  if (!/[\p{L}]/u.test(text)) return ""; // only punctuation / symbols
  if (/^(no speech|silence|inaudible|ไม่มีเสียง(พูด)?|ไม่ได้ยิน)$/i.test(text)) return "";
  return text;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export function registerVoiceRoutes(app) {
  // Make the common phrases' voice in the background shortly after start-up (not in tests).
  if (process.env.NODE_ENV !== "test" && !process.env.VITEST) scheduleVoiceWarming();
  app.get("/api/voice/status", (_req, res) => {
    // ai = the server can speak. It stays true while the quota is used up: clips already in the
    // database keep playing, and a new sentence gets a quick 503 so the browser uses its own voice.
    // paused = no new clips can be made right now. stt = the server can listen (Gemini key).
    res.json({ ai: isVoiceConfigured(), paused: aiVoicePaused(), stt: API_KEY.length > 0 });
  });

  app.post("/api/voice/tts", async (req, res) => {
    if (!isVoiceConfigured()) return res.status(503).json({ error: "ยังไม่ได้ตั้งค่าเสียง AI" });
    const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, MAX_TTS_CHARS) : "";
    if (!text) return res.status(400).json({ error: "ไม่มีข้อความ" });
    // Generous: phones on the college Wi-Fi share one IP, and stored clips count too. Cost is capped by the prepaid credit.
    if (!allow(req, "tts", 300)) return res.status(429).json({ error: "ขอเสียงบ่อยเกินไป" });
    try {
      // { onlyIfReady: true }: a clip already made, or 204 at once (nothing is made).
      const wav = req.body?.onlyIfReady === true ? await readySpeech(text) : await synthesizeSpeech(text);
      if (!wav) return res.status(204).end();
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(wav);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!aiVoicePaused() || !/paused/.test(message)) console.warn("[Voice] TTS failed:", message);
      // 503 + Retry-After while paused; the browser waits and tries again.
      if (aiVoicePaused()) res.setHeader("Retry-After", String(Math.max(1, Math.ceil((quotaPausedUntil() - Date.now()) / 1000))));
      res.status(aiVoicePaused() ? 503 : 502).json({ error: "สร้างเสียงไม่สำเร็จ" });
    }
  });

  app.post(
    "/api/voice/stt",
    express.raw({ type: ["audio/wav", "audio/x-wav", "application/octet-stream"], limit: MAX_STT_BYTES }),
    async (req, res) => {
      if (!API_KEY) return res.status(503).json({ error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY" });
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length < 1000 || body.subarray(0, 4).toString("ascii") !== "RIFF") {
        return res.status(400).json({ error: "ไฟล์เสียงไม่ถูกต้อง" });
      }
      if (!allow(req, "stt", 20)) return res.status(429).json({ error: "พูดถามบ่อยเกินไป — รอสักครู่" });
      try {
        res.json({ text: await transcribeSpeech(body) });
      } catch (error) {
        console.warn("[Voice] STT failed:", error instanceof Error ? error.message : error);
        res.status(502).json({ error: "ฟังเสียงไม่สำเร็จ" });
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Voice made in advance
// ---------------------------------------------------------------------------

/** Ready-made answers whose voice is made ahead: what visitors at the kiosk ask most. */
const WARM_CATEGORIES = ["ทักทาย", "ข้อมูลวิทยาลัย", "บริการนักเรียน", "บริการผู้มาติดต่อ", "การสมัครเรียน", "สาขาวิชา", "เกี่ยวกับน้องปลาทู"];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Google takes ~5 s to make any sentence, however short. Make the voice for the greeting and the
 * ready-made answers ahead, so those play instantly. The text must match what the browser sends
 * (chat.js speakReply → voiceSummary → spokenText), otherwise the stored clip would never match.
 * Gemini: one new clip every 10 s, at most `limit` NEW clips per run (its voice model allows only
 * 100 a day, and visitors need the rest); clips already stored are loaded without counting. With a
 * database the run repeats every day, so the whole list is ready after a few days.
 */
export async function warmVoiceCache({
  gapMs = isAzureConfigured() ? 300 : Number(process.env.VOICE_PREWARM_GAP_MS) || 10_000,
  // Azure (fast, large free tier) or a database to keep the clips: pre-make the answers too.
  // Gemini without a database: greeting only (it would be paid again after every restart).
  limit = Number(process.env.VOICE_PREWARM_LIMIT ?? (isAzureConfigured() ? 200 : process.env.DATABASE_URL ? 30 : 1)),
} = {}) {
  if (!isVoiceConfigured() || limit <= 0) return { made: 0, total: 0 };
  const [{ isEnglishText, spokenText, voiceSummary, GREETING_PHRASE }, { readyAnswerTexts }, { getCampusSettings }, { approvedAnswerTexts }] =
    await Promise.all([import("../shared/speechText.js"), import("./chatFaq.js"), import("./db.js"), import("./chatLearning.js")]);
  const settings = await getCampusSettings().catch(() => null);
  // Admin-approved answers (asked often enough to be checked) come right after the greeting.
  const learned = await approvedAnswerTexts().catch(() => []);
  const texts = [GREETING_PHRASE, ...learned, ...(settings ? readyAnswerTexts(settings, WARM_CATEGORIES) : [])];
  // Whole answers, shortened and cleaned exactly as the browser does before asking for the voice.
  const asSpoken = t => spokenText(voiceSummary(t, undefined, isEnglishText(t)));
  const pieces = [...new Set(texts.map(asSpoken))].filter(Boolean).slice(0, TTS_CACHE_MAX);
  let made = 0;
  let ready = 0;
  for (const piece of pieces) {
    if (made >= limit) break;
    if (ttsCache.has(piece)) { ready++; continue; }
    const started = Date.now();
    try {
      await synthesizeSpeech(piece);
      ready++;
      // Back within a moment = it came from the database, not Google: free, no need to wait.
      if (Date.now() - started < 1500) continue;
      made++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[Voice] pre-made voice stopped after ${made} new: ${message.slice(0, 120)}`);
      if (/429|quota|exhausted|paused/i.test(message)) break;
    }
    await new Promise(r => setTimeout(r, gapMs));
  }
  console.log(`[Voice] voice ready for ${ready} of ${pieces.length} phrases (${made} new)`);
  return { made, ready, total: pieces.length };
}

/** Start-up, then once a day (the server may run for weeks): finish the list a little each day. */
function scheduleVoiceWarming() {
  const run = () => void warmVoiceCache().catch(() => undefined);
  setTimeout(run, 15_000).unref?.();
  if (process.env.DATABASE_URL || isAzureConfigured()) setInterval(run, DAY_MS).unref?.();
}
