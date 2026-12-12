import { describe, expect, it, vi } from "vitest";

// The real chat would call Gemini; only the limit is under test here.
vi.mock("./chat.js", async (importOriginal) => ({ ...(await importOriginal()), askCampusChat: vi.fn(async () => ({ reply: "ok" })) }));

const { appRouter } = await import("./routers.js");

const callerFrom = (ip) => appRouter.createCaller({ user: null, req: { ip, socket: { remoteAddress: ip }, protocol: "https", headers: {} }, res: {} });
const ask = (caller) => caller.chat.ask({ messages: [{ role: "user", content: "ห้องน้ำอยู่ที่ไหน" }] });

describe("chat.ask per-IP limit", () => {
  it("lets a busy IP ask 60 times a minute, then says to wait", async () => {
    const caller = callerFrom("203.0.113.7");
    for (let i = 0; i < 60; i++) await expect(ask(caller)).resolves.toBeTruthy();
    await expect(ask(caller)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("counts each IP on its own", async () => {
    await expect(ask(callerFrom("203.0.113.8"))).resolves.toBeTruthy();
  });
});
