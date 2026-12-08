import { describe, expect, it } from "vitest";
import { CAMPUS_BUILDINGS } from "./campus.js";
import {
  QUIZ_DEEP_PROMPTS, QUIZ_DEPARTMENTS, QUIZ_IDS, QUIZ_QUESTIONS, QUIZ_TOTAL,
  newQuiz, quizAnswer, quizBack, quizEntryIndex, quizImage, quizStage,
} from "./departmentQuiz.js";

/** Play a whole game: part 1 picks, then always the given department in the deep dive / tie if it is offered. */
function play(picks, favourite, seed = 0) {
  let quiz = newQuiz(seed);
  for (const p of picks) quiz = quizAnswer(quiz, p);
  for (let guard = 0; guard < 10; guard++) {
    const stage = quizStage(quiz);
    if (stage.kind === "result") return stage;
    const ids = stage.kind === "deep" ? stage.options.map(([id]) => id) : stage.pair;
    quiz = quizAnswer(quiz, ids.includes(favourite) ? favourite : ids[0]);
  }
  throw new Error("game did not finish");
}

/** Every part 1 answer combination, as a generator (4^8 = 65 536 at most). */
function* allPicks(i = 0, acc = []) {
  if (i === QUIZ_QUESTIONS.length) return yield acc;
  for (let a = 0; a < QUIZ_QUESTIONS[i].answers.length; a++) yield* allPicks(i + 1, [...acc, a]);
}

describe("department quiz data", () => {
  it("has 16 departments with the full card text", () => {
    expect(QUIZ_IDS).toHaveLength(16);
    for (const id of QUIZ_IDS) {
      const d = QUIZ_DEPARTMENTS[id];
      for (const key of ["traits", "likes", "jobs", "dims"]) expect(d[key], `${id}.${key}`).toHaveLength(3);
      expect(d.acts, `${id}.acts`).toHaveLength(QUIZ_DEEP_PROMPTS.length);
      expect(d.name && d.nick && d.about && d.color).toBeTruthy();
      expect(quizImage(id)).toMatch(/^\/mascots\/departments\/[a-z-]+\.webp$/);
    }
  });

  it("only scores known departments", () => {
    for (const q of QUIZ_QUESTIONS) for (const [, w] of q.answers) for (const id of Object.keys(w)) expect(QUIZ_IDS).toContain(id);
  });

  it("matches each department to exactly one department on the campus map", () => {
    const names = [...new Set(CAMPUS_BUILDINGS.flatMap((b) => (b.departments ?? []).map((d) => d.name)))].filter((n) => /^สาขา/.test(n));
    const entries = names.map((name) => ({ department: { name } }));
    for (const id of QUIZ_IDS) {
      const hits = names.filter((n) => QUIZ_DEPARTMENTS[id].match.test(n));
      expect(hits, id).toHaveLength(1);
      expect(quizEntryIndex(entries, id), id).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("department quiz game", () => {
  it("goes question → deep dive → result, and back steps undo one answer", () => {
    let quiz = newQuiz(3);
    expect(quizStage(quiz)).toMatchObject({ kind: "question", step: 0 });
    for (let i = 0; i < QUIZ_QUESTIONS.length; i++) quiz = quizAnswer(quiz, 0);
    const deep = quizStage(quiz);
    expect(deep).toMatchObject({ kind: "deep", step: QUIZ_QUESTIONS.length, round: 0 });
    expect(deep.options).toHaveLength(4);
    expect(quizAnswer(quiz, "not-a-finalist")).toBe(quiz);
    const next = quizAnswer(quiz, deep.options[0][0]);
    expect(quizStage(next)).toMatchObject({ kind: "deep", round: 1 });
    expect(quizBack(next)).toEqual(quiz);
    expect(quizStage(quizBack(quiz))).toMatchObject({ kind: "question", step: QUIZ_QUESTIONS.length - 1 });
  });

  it("ends on a result with a different runner-up and style bars in range", () => {
    const result = play([0, 1, 2, 3, 0, 1, 2, 3], null);
    expect(result.kind).toBe("result");
    expect(result.step).toBe(QUIZ_TOTAL);
    expect(result.second).not.toBe(result.id);
    for (const v of result.style) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });

  it("can give every one of the 16 departments as the result", () => {
    const reached = new Set();
    for (const picks of allPicks()) {
      for (const id of QUIZ_IDS) if (!reached.has(id) && play(picks, id).id === id) reached.add(id);
      if (reached.size === QUIZ_IDS.length) break;
    }
    expect([...reached].sort()).toEqual([...QUIZ_IDS].sort());
  });
});

describe("department quiz result links", () => {
  it("turns a result into a link code and back", async () => {
    const { quizResultCode, parseQuizResult } = await import("./departmentQuiz.js");
    const result = play([0, 1, 2, 3, 0, 1, 2, 3], null);
    const back = parseQuizResult(quizResultCode(result));
    expect(back).toMatchObject({ kind: "result", id: result.id, second: result.second });
    back.style.forEach((v, i) => expect(v).toBeCloseTo(result.style[i], 2));
  });

  it("rejects codes that are not a result", async () => {
    const { parseQuizResult } = await import("./departmentQuiz.js");
    for (const bad of [null, "", "off", "off.off.1.2.3", "toString.off.1.2.3", "off.acc.1.2", "off.acc.1.2.x", "off.acc.1.2.9999"]) {
      expect(parseQuizResult(bad), String(bad)).toBeNull();
    }
    expect(parseQuizResult("off.acc.-150.0.50").style).toEqual([-1, 0, 0.5]);
  });
});
