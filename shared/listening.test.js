import { describe, expect, it } from "vitest";
import { createSpeechDetector, isNoiseTranscript } from "./listening.js";

const CHUNK = 85; // ms per 4096-sample chunk at 48 kHz

/** Run levels through a detector; returns the result of the chunk that ended it (or the last). */
function run(levels) {
  const d = createSpeechDetector();
  let r;
  for (let i = 0; i < levels.length; i++) {
    r = d.push(levels[i], i * CHUNK);
    if (r.done) return { ...r, at: i * CHUNK };
  }
  return { ...r, at: (levels.length - 1) * CHUNK };
}
const repeat = (level, ms) => Array(Math.ceil(ms / CHUNK)).fill(level);

describe("speech detector", () => {
  it("hears a voice in a quiet room and stops after the pause", () => {
    const r = run([...repeat(0.005, 500), ...repeat(0.12, 2000), ...repeat(0.005, 2000)]);
    expect(r.heard).toBe(true);
    expect(r.done).toBe(true);
    expect(r.at).toBeGreaterThan(2500);
    expect(r.at).toBeLessThan(4000);
  });

  it("does not count a single cough or clap as speech", () => {
    const r = run([...repeat(0.005, 1000), 0.3, ...repeat(0.005, 7000)]);
    expect(r.heard).toBe(false);
    expect(r.done).toBe(true); // "nobody spoke" after 7 s
  });

  it("does not fill 10 s with a crowd that starts after calibration", () => {
    const r = run([...repeat(0.005, 500), ...repeat(0.06, 12000)]);
    // Either it never counts the crowd as a voice, or it stops once the floor has caught up.
    expect(r.done).toBe(true);
    expect(r.at).toBeLessThanOrEqual(10_100);
  });

  it("still hears a close voice over steady crowd noise", () => {
    const r = run([...repeat(0.04, 1000), ...repeat(0.2, 2000), ...repeat(0.04, 2000)]);
    expect(r.heard).toBe(true);
    expect(r.at).toBeLessThan(5000);
  });

  it("never records past 10 s", () => {
    const r = run(repeat(0.3, 15000));
    expect(r.done).toBe(true);
    expect(r.at).toBeLessThanOrEqual(10_100);
  });
});

describe("isNoiseTranscript", () => {
  it.each(["", " ", "อืม", "อืมม", "เอ่อ", "เอ่อ อืม", "อ่า...", "um", "Hmm?", "ก", "ครับ", "โอเค"])("%s is not a question", (t) => {
    expect(isNoiseTranscript(t)).toBe(true);
  });
  it.each(["ห้องน้ำอยู่ไหน", "เอ่อ ห้องสมุดอยู่ไหนครับ", "สมัครเรียนยังไง", "where is the library", "ขอบคุณ", "ไป"])("%s is a question", (t) => {
    expect(isNoiseTranscript(t)).toBe(false);
  });
});
