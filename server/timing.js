// How long each step of a chat answer took, for the Server-Timing header and one log line.
// Steps record themselves with timed()/addTiming(); work started inside withTiming() is counted
// without passing anything through the call chain (AsyncLocalStorage).
// Only step names and milliseconds are kept: never the question or the answer.

import { AsyncLocalStorage } from "node:async_hooks";

const store = new AsyncLocalStorage();

/** Runs fn and returns its result with the steps it timed. */
export async function withTiming(fn) {
  const timing = { start: performance.now(), steps: [] };
  const result = await store.run(timing, fn);
  timing.total = performance.now() - timing.start;
  return { result, timing };
}

/** Adds a step to the current request (does nothing outside withTiming). */
export function addTiming(name, ms) {
  store.getStore()?.steps.push([name, ms]);
}

/** Awaits work (a promise, or a function returning a value or promise) and records how long it took. */
export async function timed(name, work) {
  const start = performance.now();
  try {
    return await (typeof work === "function" ? work() : work);
  } finally {
    addTiming(name, performance.now() - start);
  }
}

/** Steps with the same name added together, in the order they first ran. */
function totals(timing) {
  const sums = new Map();
  for (const [name, ms] of timing.steps) sums.set(name, (sums.get(name) ?? 0) + ms);
  return [...sums, ["total", timing.total]];
}

/** "db;dur=12.3, gemini;dur=1050.0, total;dur=1080.4" */
export function serverTimingHeader(timing) {
  return totals(timing).map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`).join(", ");
}

/** "db=12 gemini=1050 total=1080" for the server log. */
export function timingLogLine(timing) {
  return totals(timing).map(([name, ms]) => `${name}=${Math.round(ms)}`).join(" ");
}
