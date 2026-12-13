import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A fake database: every select counts as one database read.
const reads = { count: 0, fail: false };
const row = { id: "b1", name: "อาคารทดสอบ", shortName: "ทดสอบ", category: "ส่วนกลาง-กิจกรรม", description: "", floors: 1, x: 0, y: 0, width: 1, height: 1, accent: "#000", latitude: null, longitude: null, floorsDetail: "[]", departments: "[]", gallery: "[]", sortOrder: 0 };
const chain = rows => {
  const result = { from: () => result, where: () => result, orderBy: () => result, then: (ok, bad) => (reads.fail ? Promise.reject(new Error("db down")) : Promise.resolve(rows)).then(ok, bad) };
  return result;
};
const fakeDb = {
  select: () => { reads.count++; return chain([row]); },
  insert: () => ({ values: () => ({ onDuplicateKeyUpdate: async () => undefined }) }),
};
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: () => fakeDb }));

let db;
beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "mysql://fake/fake");
  db = await import("./db.js");
  reads.count = 0;
  reads.fail = false;
});
afterEach(() => vi.unstubAllEnvs());

describe("campus data is read from the database once per minute", () => {
  it("many questions within a minute share one read", async () => {
    await Promise.all([db.getCampusBuildings(), db.getCampusBuildings(), db.getCampusBuildings()]);
    await db.getCampusBuildings();
    expect(reads.count).toBe(1);
  });

  it("an admin save is seen on the next question", async () => {
    await db.getCampusBuildings();
    await db.upsertCampusBuilding({ id: "b1", name: "อาคารใหม่", shortName: "ใหม่", category: "ส่วนกลาง-กิจกรรม", description: "", floors: 1, x: 0, y: 0, width: 1, height: 1 }).catch(() => undefined);
    await db.getCampusBuildings();
    expect(reads.count).toBe(2);
  });

  it("clearCampusCache forces a new read", async () => {
    await db.getCampusBuildings();
    db.clearCampusCache();
    await db.getCampusBuildings();
    expect(reads.count).toBe(2);
  });

  it("after a minute it reads again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await db.getCampusBuildings();
    vi.setSystemTime(Date.now() + 61_000);
    await db.getCampusBuildings();
    vi.useRealTimers();
    expect(reads.count).toBe(2);
  });

  it("built-in data used during a database error is not kept", async () => {
    reads.fail = true;
    const first = await db.getCampusBuildings();
    expect(first.length).toBeGreaterThan(1); // the built-in map
    reads.fail = false;
    const second = await db.getCampusBuildings();
    expect(second[0].id).toBe("b1");
    expect(reads.count).toBe(2);
  });
});
