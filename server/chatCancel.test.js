import { afterEach, describe, expect, it, vi } from "vitest";

async function loadChat() {
  vi.resetModules();
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("DATABASE_URL", "");
  return import("./chat.js");
}

/** An AI that never answers: the request only ends when its signal aborts. */
function stuckAi() {
  const fetchMock = vi.fn((url, init) =>
    String(url).includes("chat/completions")
      ? new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))
      : Promise.reject(new Error("no network in tests"))
  );
  vi.stubGlobal("fetch", fetchMock);
  return { get calls() { return fetchMock.mock.calls.filter(([url]) => String(url).includes("chat/completions")).length; } };
}

const QUESTION = [{ role: "user", content: "ช่วยอธิบายระบบทวิภาคีแบบละเอียดหน่อยว่าต่างจากปกติตรงไหนบ้าง" }];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a stuck or cancelled AI call", () => {
  it("gives up after the total time limit and answers with the fallback", async () => {
    const chat = await loadChat();
    // Build the ready-answer index first (one-off, slow when the whole suite runs in parallel):
    // this test times the AI limit, not the first question after a start.
    (await import("./chatFaq.js")).bestFaqMatch("อุ่นเครื่อง");
    stuckAi();
    const started = Date.now();
    const answer = await chat.askCampusChat(QUESTION, { totalMs: 1200 });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(answer.source).toBe("fallback");
  });

  it("stops at once when the visitor cancels, and tries no other model", async () => {
    const chat = await loadChat();
    const ai = stuckAi();
    const cancel = new AbortController();
    setTimeout(() => cancel.abort(), 100);
    const started = Date.now();
    const answer = await chat.askCampusChat(QUESTION, { signal: cancel.signal });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(answer.source).toBe("cancelled");
    expect(ai.calls).toBe(1);
  });
});

describe("what is sent to the AI", () => {
  it("masks the visitor's phone number and keeps the question", async () => {
    const chat = await loadChat();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "ติดต่องานทะเบียนได้เลยครับ" } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await chat.askCampusChat([{ role: "user", content: "ฝากให้ครูโทรกลับเบอร์ 081-234-5678 เรื่องสมัครเรียนทวิภาคีหน่อยครับ" }]);
    const sent = fetchMock.mock.calls.filter(([url]) => String(url).includes("chat/completions")).map(([, init]) => init.body).join("");
    expect(sent).toContain("[เบอร์โทร]");
    expect(sent).not.toContain("234-5678");
    expect(sent).toContain("ทวิภาคี");
  });
});
