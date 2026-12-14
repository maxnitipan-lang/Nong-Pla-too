import { describe, expect, it } from "vitest";
import { english } from "./language.js";
import { COLLEGE_FACTS } from "../../../shared/collegeFacts.js";

// Strings the review of 14 Dec 2569 found still in Thai in English mode.
describe("English mode", () => {
  it("translates the menu, follow-up questions and the AI note", () => {
    expect(english("แผนที่")).toBe("Map");
    expect(english("ที่จอดรถอยู่ตรงไหน?")).toBe("Where can I park?");
    expect(english("ห้องน้ำอยู่ไหน?")).toBe("Where is the restroom?");
    expect(english("น้องปลาทูเป็น AI อาจตอบผิดได้ · เรื่องสำคัญ เช่น การสมัคร โปรดตรวจกับวิทยาลัยอีกครั้ง")).not.toMatch(/[ก-๙]/);
  });
  it("translates the college facts on the services page", () => {
    expect(english(COLLEGE_FACTS.officeHours)).toBe("08:00–16:30");
    expect(english(COLLEGE_FACTS.address)).toMatch(/^89 Moo 12/);
    expect(english("ก่อตั้งเมื่อ " + COLLEGE_FACTS.founded)).toBe("Founded 18 April 1941");
    expect(english(COLLEGE_FACTS.identity)).not.toMatch(/[ก-๙]/);
  });
  it("turns Thai news dates into English dates", () => {
    expect(english("19 ต.ค. 69")).toBe("19 Oct 2026");
    expect(english("3 ม.ค. 70")).toBe("3 Jan 2027");
  });
});
