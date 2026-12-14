import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import zlib from "zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWebPages } from "./webPages.js";

let server;
let port;
const MODEL = "/models/campus-v2/welfare-shop.glb";
const original = fs.readFileSync(path.resolve("web" + MODEL));

beforeAll(async () => {
  const app = express();
  registerWebPages(app);
  await new Promise(resolve => (server = app.listen(0, resolve)));
  port = server.address().port;
});
afterAll(() => new Promise(resolve => server.close(resolve)));

/** Raw request (fetch would decompress on its own). */
function get(url, headers = {}, method = "GET") {
  return new Promise((resolve, reject) => {
    http
      .request({ port, path: url, method, headers }, res => {
        const parts = [];
        res.on("data", c => parts.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
      })
      .on("error", reject)
      .end();
  });
}

describe("3D models are sent compressed", () => {
  it("Brotli when accepted, and it decompresses to the same file", async () => {
    const r = await get(MODEL, { "accept-encoding": "gzip, deflate, br" });
    expect(r.status).toBe(200);
    expect(r.headers["content-encoding"]).toBe("br");
    expect(r.headers["content-type"]).toBe("model/gltf-binary");
    expect(r.headers.vary).toMatch(/Accept-Encoding/);
    expect(r.body.length).toBeLessThan(original.length);
    expect(zlib.brotliDecompressSync(r.body).equals(original)).toBe(true);
  });

  it("gzip when only gzip is accepted", async () => {
    const r = await get(MODEL, { "accept-encoding": "gzip" });
    expect(r.headers["content-encoding"]).toBe("gzip");
    expect(zlib.gunzipSync(r.body).equals(original)).toBe(true);
  });

  it("the plain file when no compression is accepted", async () => {
    const r = await get(MODEL);
    expect(r.status).toBe(200);
    expect(r.headers["content-encoding"]).toBeUndefined();
    expect(r.body.equals(original)).toBe(true);
  });

  it("304 for the same ETag; HEAD has no body", async () => {
    const first = await get(MODEL, { "accept-encoding": "br" });
    const again = await get(MODEL, { "accept-encoding": "br", "if-none-match": first.headers.etag });
    expect(again.status).toBe(304);
    const head = await get(MODEL, { "accept-encoding": "br" }, "HEAD");
    expect(head.status).toBe(200);
    expect(head.body.length).toBe(0);
  });

  it("missing models and paths outside /models are not served by it", async () => {
    expect((await get("/models/campus-v2/nope.glb", { "accept-encoding": "br" })).status).toBe(404);
    expect((await get("/models/../server/index.glb", { "accept-encoding": "br" })).status).toBe(404);
  });
});
