import { afterEach, describe, expect, it, vi } from "vitest";
import { geminiHeaders, geminiOrigin } from "./geminiProxy.js";
import worker from "../cloudflare-worker/worker.js";

describe("geminiProxy settings", () => {
  it("goes straight to Google when no proxy is set", () => {
    expect(geminiOrigin({})).toBe("https://generativelanguage.googleapis.com");
    expect(geminiHeaders({ GEMINI_PROXY_SECRET: "s" })).toEqual({});
  });

  it("uses the Worker address and secret when set", () => {
    const env = { GEMINI_PROXY_URL: " https://gemini-proxy.example.workers.dev/ ", GEMINI_PROXY_SECRET: "s3cret" };
    expect(geminiOrigin(env)).toBe("https://gemini-proxy.example.workers.dev");
    expect(geminiHeaders(env)).toEqual({ "x-proxy-secret": "s3cret" });
  });
});

describe("cloudflare worker", () => {
  afterEach(() => vi.unstubAllGlobals());

  const call = (headers, path = "/v1beta/models/m:generateContent?alt=json") =>
    worker.fetch(new Request(`https://w.example${path}`, { method: "POST", headers, body: '{"a":1}' }), { PROXY_SECRET: "s3cret" });

  it("refuses requests without the secret", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await call({ "x-proxy-secret": "wrong" })).status).toBe(403);
    expect((await call({})).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses everything when the Worker has no secret set", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const res = await worker.fetch(new Request("https://w.example/v1beta/x", { headers: { "x-proxy-secret": "" } }), {});
    expect(res.status).toBe(403);
  });

  it("only relays Gemini API paths", async () => {
    vi.stubGlobal("fetch", vi.fn());
    expect((await call({ "x-proxy-secret": "s3cret" }, "/other")).status).toBe(404);
  });

  it("passes the request on to Google without the secret", async () => {
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const res = await call({ "x-proxy-secret": "s3cret", "x-goog-api-key": "k", "content-type": "application/json", cookie: "c=1" });
    expect(await res.text()).toBe("ok");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/m:generateContent?alt=json");
    expect(init.method).toBe("POST");
    expect(init.headers.get("x-goog-api-key")).toBe("k");
    expect(init.headers.get("content-type")).toBe("application/json");
    expect(init.headers.get("x-proxy-secret")).toBeNull();
    expect(init.headers.get("cookie")).toBeNull();
  });
});
