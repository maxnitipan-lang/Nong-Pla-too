import { describe, expect, it } from "vitest";
import { needsContext } from "./chat.js";

const chat = (...questions) => questions.flatMap((q, i) => [{ role: "user", content: q }, ...(i < questions.length - 1 ? [{ role: "assistant", content: "…" }] : [])]);

describe("needsContext: follow-ups are answered with the conversation", () => {
  it.each([
    ["มีสาขาบัญชีไหม", "จบแล้วทำงานอะไร"],
    ["เทคนิคคอมพิวเตอร์เรียนอะไร", "จบไปทำอาชีพอะไรได้บ้าง"],
    ["อยากเรียนทำอาหาร", "อยู่ตึกไหน"],
    ["ช่างยนต์อยู่ตึกไหน", "แล้วต้องใช้เอกสารอะไรสมัคร"],
    ["มีสาขาไฟฟ้าไหม", "รับกี่คน"],
    ["ช่างยนต์อยู่ตึกไหน", "แล้วห้องน้ำล่ะ"],
  ])("%s → %s", (first, second) => {
    expect(needsContext(chat(first, second))).toBe(true);
  });

  it.each([
    ["ค่าเทอมเท่าไหร่", "ขอเบอร์โทรหน่อย"],
    ["สมัครเรียนยังไง", "โรงอาหารอยู่ไหน"],
    ["สวัสดี", "ช่างยนต์อยู่ตึกไหน"],
  ])("a new topic (%s → %s) stands on its own", (first, second) => {
    expect(needsContext(chat(first, second))).toBe(false);
  });

  it("the first question never needs context", () => {
    expect(needsContext(chat("อยู่ตึกไหน"))).toBe(false);
  });
});

import { offersRoute, routeReply } from "./chat.js";
import { CAMPUS_BUILDINGS } from "../shared/campus.js";

describe("offersRoute: the AI opens a route only when the visitor asks the way", () => {
  it.each([
    [["ไปห้องสมุดยังไง"], true],
    [["อยากเรียนทำอาหาร", "อยู่ตึกไหน"], true],
    [["ช่างยนต์อยู่ตึกไหน", "แล้วห้องน้ำล่ะ"], true],
    [["ช่างยนต์อยู่ตึกไหน", "แล้วต้องใช้เอกสารอะไรสมัคร"], false],
    [["มีสาขาบัญชีไหม", "จบแล้วทำงานอะไร"], false],
  ])("%j → %s", (questions, expected) => {
    expect(offersRoute(chat(...questions))).toBe(expected);
  });
});

describe("routeReply: an AI-opened route always names the building", () => {
  const target = CAMPUS_BUILDINGS.find(b => b.shortName === "ช่างยนต์");
  it("adds the name and place when the AI left them out", () => {
    const reply = routeReply("เดินตามเส้นทางบนแผนที่ได้เลยครับ", target, CAMPUS_BUILDINGS, null);
    expect(reply).toContain(target.name);
    expect(reply).toContain("เดินตามเส้นทางบนแผนที่ได้เลยครับ");
  });
  it("keeps the AI's text when it already names the building", () => {
    expect(routeReply("ช่างยนต์อยู่ด้านหลังครับ", target, CAMPUS_BUILDINGS, null)).toBe("ช่างยนต์อยู่ด้านหลังครับ");
  });
  it("writes its own text when the AI sent none", () => {
    expect(routeReply("", target, CAMPUS_BUILDINGS, null)).toMatch(/ช่างยนต์.*เปิดแผนที่เส้นทาง/);
  });
});

import { promptTopics } from "./chat.js";

describe("promptTopics: only the data a conversation needs goes to the AI", () => {
  const topics = (...q) => [...(promptTopics(chat(...q)) ?? ["ALL"])].sort();
  it.each([
    [["อธิบายความต่างของสาขาไอทีกับเทคนิคคอมพิวเตอร์"], ["study"]],
    [["รอบโควตาปี 2570 ต้องใช้เอกสารอะไรบ้าง"], ["admission"]],
    [["ห้องพยาบาลอยู่ชั้นไหน"], ["place"]],
    [["อยากรู้ว่าเดือนนี้มีกิจกรรมอะไรบ้าง"], ["news"]],
    [["วันนี้รู้สึกเหนื่อยจัง"], []],
    [["มีสาขาบัญชีไหม", "จบแล้วทำงานอะไร"], ["study"]],
  ])("%j → %j", (questions, expected) => {
    expect(topics(...questions)).toEqual(expected);
  });
});
