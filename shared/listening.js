// Deciding when someone is talking to Nong Platoo, and whether what was heard is a question.
// Shared so the rules can be unit-tested in Node; web/js/voice.js and web/js/chat.js use them.

/** Speech detection settings. Levels are RMS of the speech-band-filtered mic (0–1). */
export const SPEECH = {
  calibrateMs: 400, // measure the room before anyone speaks
  minFloor: 0.01,
  maxFloor: 0.06, // so the threshold never goes above 0.15: a voice close to the mic stays above it
  ratio: 2.5, // loud = this many times the room's noise
  minLevel: 0.02,
  sustainChunks: 3, // ≈ 0.25 s of loud sound before it counts as speech (a cough or clap does not)
  pauseMs: 1300, // quiet this long after speaking = done
  nobodyMs: 7000, // nobody spoke
  maxMs: 10000, // hard cap: a noisy room can no longer fill 15 s with other people's talk
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Feed it one level per audio chunk. It learns the room's noise in the first 0.4 s and keeps
 * following it: down quickly when the room gets quieter, up slowly when a steady noise
 * (crowd, fan, music) starts — slowly enough that a voice does not raise it much.
 */
export function createSpeechDetector(options = {}) {
  const o = { ...SPEECH, ...options };
  let floor = o.minFloor;
  let quietest = Infinity;
  let run = 0;
  let heard = false;
  let lastLoud = 0;
  let started = null;
  return {
    push(level, now) {
      started ??= now;
      const t = now - started;
      if (t < o.calibrateMs) {
        quietest = Math.min(quietest, level);
        floor = clamp(quietest * 1.5, o.minFloor, o.maxFloor);
      } else {
        floor = clamp(floor + (level - floor) * (level < floor ? 0.2 : 0.01), o.minFloor, o.maxFloor);
      }
      const loud = level > Math.max(o.minLevel, floor * o.ratio);
      run = loud ? run + 1 : 0;
      if (run >= o.sustainChunks) heard = true;
      if (loud && heard) lastLoud = now;
      const done = (heard && now - lastLoud > o.pauseMs) || (!heard && t > o.nobodyMs) || t > o.maxMs;
      return { loud, heard, done, floor };
    },
  };
}

// Sounds people make that are not a question ("อืม", "เอ่อ", "um"); alone they are not sent to the AI.
const FILLER = /^(อื+ม+|อือ+|เอ่อ+|เออ+|อ่า+|อา+|เอ่|ฮะ|ห[ะ๊]+|อ้าว|โอ้?|อุ๊ย|ค่ะ|คะ|ครับ|นะ|จ้ะ|จ้า|โอเค|uh+|um+|hm+|ah+|oh+|er+|mm+|ok|okay)$/i;

/** True when a transcript is too short or only filler sounds: ask again instead of asking the AI. */
export function isNoiseTranscript(text) {
  const words = String(text ?? "").toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
  if (!words) return true;
  if ([...words.replace(/\s/g, "")].length < 2) return true;
  return words.split(" ").every((w) => FILLER.test(w));
}
