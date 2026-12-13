import { describe, expect, it } from "vitest";
import { addTiming, serverTimingHeader, timed, timingLogLine, withTiming } from "./timing.js";

describe("chat step timing", () => {
  it("adds up steps with the same name and ends with the total", async () => {
    const { result, timing } = await withTiming(async () => {
      await timed("db", new Promise(r => setTimeout(r, 5)));
      addTiming("gemini", 100);
      addTiming("gemini", 50);
      return "answer";
    });
    expect(result).toBe("answer");
    const header = serverTimingHeader(timing);
    expect(header).toMatch(/^db;dur=\d+\.\d, gemini;dur=150\.0, total;dur=\d+\.\d$/);
    expect(timingLogLine(timing)).toMatch(/^db=\d+ gemini=150 total=\d+$/);
  });

  it("does nothing outside a timed request", async () => {
    expect(() => addTiming("db", 1)).not.toThrow();
    await expect(timed("db", Promise.resolve(7))).resolves.toBe(7);
  });

  it("keeps requests that run at the same time apart", async () => {
    const run = (name, ms) => withTiming(() => timed(name, new Promise(r => setTimeout(r, ms))));
    const [a, b] = await Promise.all([run("a", 10), run("b", 5)]);
    expect(a.timing.steps.map(s => s[0])).toEqual(["a"]);
    expect(b.timing.steps.map(s => s[0])).toEqual(["b"]);
  });
});
