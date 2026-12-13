import { describe, expect, it, vi, beforeEach } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";

// A fake database that records every statement (as SQL text + values) and answers from `rows`.
const dialect = new MySqlDialect();
const state = { statements: [], affected: 1, row: null };
const fakeDb = {
  execute: vi.fn(async query => {
    const { sql: text, params } = typeof query?.getSQL === "function" ? dialect.sqlToQuery(query.getSQL()) : { sql: String(query?.queryChunks?.[0]?.value ?? query), params: [] };
    state.statements.push({ text, params });
    if (/^\s*SELECT answer, routeTo/.test(text)) return [[state.row].filter(Boolean)];
    if (/^\s*SELECT \* FROM chat_learned WHERE status = 'approved'/.test(text)) return [[]];
    if (/^\s*INSERT INTO chat_learned/.test(text)) return [{ affectedRows: state.affected }];
    return [{ affectedRows: 1 }];
  }),
};
vi.mock("./db.js", () => ({ getDb: async () => fakeDb }));

const { recordQuestion, learnedAnswer } = await import("./chatLearning.js");
const ai = reply => ({ reply, source: "ai", routeToBuildingId: null });
const texts = () => state.statements.map(s => s.text);

beforeEach(() => {
  state.statements = [];
  state.affected = 1;
  state.row = null;
});

describe("learning: only an admin puts an answer in use", () => {
  it("moves answers the AI approved itself back to 'รอตรวจ' (approvedBy stays 'ai' so it can be undone)", async () => {
    await recordQuestion("ห้องสมุดเปิดกี่โมงครับ", ai("ห้องสมุดเปิด 08:00–16:30 น. ครับ"));
    expect(texts()).toContain("UPDATE `chat_learned` SET status = 'new' WHERE status = 'approved' AND approvedBy = 'ai'");
  });

  it("answers only from admin-approved rows", async () => {
    await learnedAnswer("ห้องสมุดเปิดกี่โมง");
    expect(texts().some(t => /status = 'approved' AND approvedBy <> 'ai'/.test(t))).toBe(true);
  });

  it("a new question costs one AI call: no second call the first time", async () => {
    const askAgain = vi.fn(async () => ai("ห้องสมุดเปิด 08:00–16:30 น. ครับ"));
    state.affected = 1; // inserted = asked for the first time
    await recordQuestion("ห้องสมุดเปิดกี่โมงครับ", ai("ห้องสมุดเปิด 08:00–16:30 น. ครับ"), "th", askAgain);
    expect(askAgain).not.toHaveBeenCalled();
  });

  it("asked a second time: checked once, marked 'agree', never approved", async () => {
    const askAgain = vi.fn(async () => ai("ห้องสมุดเปิด 08:00–16:30 น. ครับ"));
    state.affected = 2; // updated = asked before
    state.row = { answer: "ห้องสมุดเปิด 08:00–16:30 น. ครับ", routeTo: null, askCount: 2, verified: "pending", status: "new", lastSource: "ai" };
    await recordQuestion("ห้องสมุดเปิดกี่โมงครับ", ai("ห้องสมุดเปิด 08:00–16:30 น. ครับ"), "th", askAgain);
    expect(askAgain).toHaveBeenCalledTimes(1);
    const verdict = state.statements.find(s => /SET verified =/.test(s.text));
    expect(verdict.params).toContain("agree");
    expect(texts().some(t => /SET status = 'approved'/.test(t))).toBe(false);
  });

  it("asked a third time: no more checks", async () => {
    const askAgain = vi.fn();
    state.affected = 2;
    state.row = { answer: "x", routeTo: null, askCount: 3, verified: "agree", status: "new", lastSource: "ai" };
    await recordQuestion("ห้องสมุดเปิดกี่โมงครับ", ai("ห้องสมุดเปิด 08:00–16:30 น. ครับ"), "th", askAgain);
    expect(askAgain).not.toHaveBeenCalled();
  });
});
