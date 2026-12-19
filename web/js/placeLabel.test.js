import { describe, expect, it } from "vitest";
import { placeLabel } from "./placeLabel.js";

// Names as they are in the live building data (19 Dec 2569).
describe("placeLabel", () => {
  it.each([
    [{ name: "สาขาวิชาช่างยนต์", shortName: "ช่างยนต์", description: "อาคาร 6 · อาคารแผนกวิชาช่างยนต์" }, "อาคาร 6 (ช่างยนต์)"],
    [{ name: "สาขาวิชาอิเล็กทรอนิกส์และเทคโนโลยีสารสนเทศ", shortName: "อิเล็กทรอนิกส์ / IT", description: "อาคาร 7 · แผนกวิชาอิเล็กทรอนิกส์" }, "อาคาร 7 (อิเล็กทรอนิกส์ / IT)"],
    [{ name: "อาคาร 11 (ตึก ICT)", shortName: "ตึก ICT" }, "อาคาร 11 (ตึก ICT)"],
    [{ name: "อาคาร 10", shortName: "อาคาร 10" }, "อาคาร 10"],
    [{ name: "อาคาร 8 · ช่างไฟฟ้ากำลัง (ฝั่งซ้าย)", shortName: "ช่างไฟฟ้า" }, "อาคาร 8 (ช่างไฟฟ้า)"],
    [{ name: "อาคาร 4 (พาณิชยกรรม)", shortName: "อาคาร 4 / พาณิชยกรรม" }, "อาคาร 4 (พาณิชยกรรม)"],
    [{ name: "โรงอาหาร", shortName: "โรงอาหาร" }, "โรงอาหาร"],
  ])("%o → %s", (building, label) => expect(placeLabel(building)).toBe(label));
});
