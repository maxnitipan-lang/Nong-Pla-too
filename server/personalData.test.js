import { describe, expect, it } from "vitest";
import { maskPersonal } from "./personalData.js";

describe("maskPersonal: personal details never reach the AI", () => {
  it.each([
    ["โทรกลับเบอร์ 081-234-5678 ด้วยครับ", "[เบอร์โทร]", "081"],
    ["เบอร์หนู 0812345678 ค่ะ", "[เบอร์โทร]", "0812345678"],
    ["+66 81 234 5678", "[เบอร์โทร]", "234"],
    ["เลขบัตร 1-2345-67890-12-3 สมัครได้ไหม", "[เลขบัตรประชาชน]", "67890"],
    ["1234567890123", "[เลขบัตรประชาชน]", "1234567890123"],
    ["ส่งไปที่ somchai.k@hotmail.com ได้ไหม", "[อีเมล]", "somchai"],
  ])("%s", (text, label, gone) => {
    const masked = maskPersonal(text);
    expect(masked).toContain(label);
    expect(masked).not.toContain(gone);
  });

  it("keeps the college's own phone, fax and email, and ordinary numbers", () => {
    const text = "โทร 034-711440 แฟกซ์ 034-711470 อีเมล samutsongkhram.sstc@gmail.com อาคาร 85 ปี รับ 48 คน ปี 2570 เกรด 2.50";
    expect(maskPersonal(text)).toBe(text);
  });
});
