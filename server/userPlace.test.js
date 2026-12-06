import { describe, expect, it } from "vitest";
import { asksAboutPlace, cleanPosition, isWhereAmI, placeOf, whereAmIAnswer } from "./userPlace.js";

// A few real pins (lat/lng from the campus data).
const BUILDINGS = [
  { id: "building-10", name: "อาคาร 10", latitude: "13.419732967845", longitude: "100.011070041427" },
  { id: "ivec-central-5", name: "อาคารสถาบันการอาชีวศึกษาภาคกลาง 5", latitude: "13.4196921080512", longitude: "100.010664863585" },
  { id: "football-field", name: "สนามฟุตบอล", latitude: "13.4201950729", longitude: "100.0098369647" },
  { id: "activity-building", name: "อาคารกิจกรรม", latitude: "13.4201489200418", longitude: "100.009332305166" },
  { id: "commerce", name: "อาคาร 4 (พาณิชยกรรม)", latitude: "13.418713054537294", longitude: "100.01054102084674" },
  { id: "parking-1", name: "โรงจอดรถ 1", latitude: "13.421054806515", longitude: "100.010319344651" },
];

describe("where-am-I questions", () => {
  it.each(["ตอนนี้ฉันอยู่ตรงไหน", "ผมอยู่ไหน", "เราอยู่ตึกไหนครับ", "ที่นี่คือที่ไหน", "ตึกนี้คือตึกอะไร", "ตำแหน่งของฉัน", "Where am I?", "what building is this"])(
    "%s",
    q => expect(isWhereAmI(q)).toBe(true)
  );
  it.each(["ห้องน้ำอยู่ไหน", "อาคาร 10 อยู่ตรงไหน", "ช่างยนต์อยู่ตึกไหน", "where is the library", "ผมควรเรียนอะไรดี"])("not: %s", q =>
    expect(isWhereAmI(q)).toBe(false)
  );
  it("knows which questions are about places", () => {
    expect(asksAboutPlace("ห้องน้ำใกล้สุดอยู่ไหน")).toBe(true);
    expect(asksAboutPlace("how do I get to Building 3")).toBe(true);
    expect(asksAboutPlace("ค่าเทอมเท่าไหร่")).toBe(false);
  });
});

describe("placeOf", () => {
  it("rejects anything that is not a position", () => {
    expect(cleanPosition(null)).toBeNull();
    expect(cleanPosition({ lat: "x", lng: 1 })).toBeNull();
    expect(cleanPosition({ lat: 95, lng: 100 })).toBeNull();
    expect(cleanPosition({ lat: 13.4, lng: 100.01, accuracy: 9 })).toEqual({ lat: 13.4, lng: 100.01, accuracy: 9 });
  });

  it("next to a building: at that building", () => {
    const place = placeOf({ lat: 13.41975, lng: 100.01105, accuracy: 8 }, BUILDINGS);
    expect(place.onCampus).toBe(true);
    expect(place.nearest).toMatchObject({ id: "building-10", at: true });
  });

  it("further away: near the building, with the way to it", () => {
    const place = placeOf({ lat: 13.4194, lng: 100.0108 }, BUILDINGS);
    expect(place.onCampus).toBe(true);
    expect(place.nearest.at).toBe(false);
    expect(place.nearest.distanceM).toBeGreaterThan(20);
    expect(place.nearest.direction).toMatch(/^ทิศ/);
  });

  it("inside the football field", () => {
    const place = placeOf({ lat: 13.4201, lng: 100.00975 }, BUILDINGS);
    expect(place.inField).toBe(true);
    expect(place.nearest.id).toBe("football-field");
  });

  it("far away: not on campus", () => {
    expect(placeOf({ lat: 13.75, lng: 100.5 }, BUILDINGS).onCampus).toBe(false);
  });
});

describe("whereAmIAnswer", () => {
  it("answers from the phone's GPS, with the map button", () => {
    const answer = whereAmIAnswer("ตอนนี้ฉันอยู่ตรงไหน", BUILDINGS, { position: { lat: 13.41975, lng: 100.01105, accuracy: 8 } });
    expect(answer.reply).toContain("อาคาร 10");
    expect(answer.reply).toMatch(/ครับ$/);
    expect(answer).toMatchObject({ action: "open-map", source: "gps" });
  });

  it("no GPS on a phone: offers the location button", () => {
    const answer = whereAmIAnswer("ผมอยู่ไหน", BUILDINGS, {});
    expect(answer).toMatchObject({ action: "enable-gps", source: "gps" });
  });

  it("on the kiosk: uses the kiosk's spot", () => {
    const answer = whereAmIAnswer("ผมอยู่ไหน", BUILDINGS, { kiosk: { name: "ตู้ประชาสัมพันธ์", lat: 13.41975, lng: 100.01105 } });
    expect(answer.reply).toContain("ตู้ประชาสัมพันธ์");
    expect(answer.reply).toContain("อาคาร 10");
    expect(answer.action).toBe("open-map");
  });

  it("on a kiosk whose spot is not set: no GPS button, the map instead", () => {
    const answer = whereAmIAnswer("ผมอยู่ไหน", BUILDINGS, { atKiosk: true });
    expect(answer.action).toBe("open-map");
    expect(answer.reply).toContain("ตำแหน่งตู้");
  });

  it("says when the GPS is rough, or useless", () => {
    const rough = whereAmIAnswer("ผมอยู่ไหน", BUILDINGS, { position: { lat: 13.41975, lng: 100.01105, accuracy: 80 } });
    expect(rough.reply).toContain("คลาดเคลื่อน");
    const useless = whereAmIAnswer("ผมอยู่ไหน", BUILDINGS, { position: { lat: 13.41975, lng: 100.01105, accuracy: 900 } });
    expect(useless.reply).toContain("บอกไม่ได้");
  });

  it("off campus: says how far the college is", () => {
    const answer = whereAmIAnswer("ผมอยู่ไหน", BUILDINGS, { position: { lat: 13.75, lng: 100.5, accuracy: 10 } });
    expect(answer.reply).toContain("ยังไม่ได้อยู่ในวิทยาลัย");
    expect(answer.reply).toContain("กม.");
    expect(answer.action).toBeNull();
  });

  it("answers in English with English names", () => {
    const answer = whereAmIAnswer("where am I", BUILDINGS, { position: { lat: 13.41975, lng: 100.01105, accuracy: 8 }, en: true });
    expect(answer.reply).toContain("Building 10");
    expect(answer.reply).not.toMatch(/[฀-๿]/);
  });

  it("other questions: null", () => {
    expect(whereAmIAnswer("ห้องน้ำอยู่ไหน", BUILDINGS, {})).toBeNull();
  });
});
