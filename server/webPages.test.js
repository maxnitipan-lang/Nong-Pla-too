import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWebPages } from "./webPages.js";

let server;
let base;

beforeAll(async () => {
  const app = express();
  registerWebPages(app);
  await new Promise(resolve => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(
  () =>
    new Promise(resolve => {
      server.closeAllConnections(); // keep-alive sockets from the redirect checks
      server.close(resolve);
    })
);

describe("plain HTML pages", () => {
  it("serves V2 at / for kiosk and phones; /app redirects there, keeping the query", async () => {
    const page = await fetch(`${base}/`).then(r => r.text());
    expect(page).toContain('data-mode="kiosk"');
    expect(page).not.toContain('location.replace("/app"'); // phones are no longer sent to /app
    const app = await fetch(`${base}/app?place=12&go=1`, { redirect: "manual" });
    expect(app.status).toBe(302);
    expect(app.headers.get("location")).toBe("/?place=12&go=1");
    expect((await fetch(`${base}/app/`, { redirect: "manual" })).headers.get("location")).toBe("/");
    const classic = await fetch(`${base}/app?classic=1`).then(r => r.text());
    expect(classic).toContain('data-mode="phone"');
  });

  it("serves the page scripts, styles and local libraries, but not tests", async () => {
    for (const path of ["/js/app.js", "/js/chat.js", "/css/app.css", "/vendor/leaflet/leaflet.js", "/vendor/qrcode.js", "/vendor/three/three.module.min.js"]) {
      expect((await fetch(base + path)).status, path).toBe(200);
    }
    expect((await fetch(`${base}/js/markdown.test.js`)).status).toBe(404);
  });

  it("uses absolute paths, so /app/ (trailing slash) still loads its styles and scripts", async () => {
    for (const page of ["/", "/app/?classic=1"]) {
      const text = await fetch(base + page).then(r => r.text());
      expect(text, page).toContain('src="/js/app.js"');
      expect(text, page).toContain('href="/css/app.css"');
      expect(text, page).not.toMatch(/(href|src)="(css|js|vendor)\//);
    }
  });

  it("answers 404 for a missing script or style (not another page)", async () => {
    expect((await fetch(`${base}/js/does-not-exist.js`)).status).toBe(404);
    expect((await fetch(`${base}/css/nope.css`)).status).toBe(404);
  });

  it("serves the admin page for /admin and its sub-pages", async () => {
    for (const page of ["/admin", "/admin/walkways", "/admin/news/"]) {
      expect(await fetch(base + page).then(r => r.text()), page).toContain('src="/js/admin/main.js"');
    }
  });

  it("sends old links to the new pages", async () => {
    const building = await fetch(`${base}/building/mech-auto`, { redirect: "manual" });
    expect(building.headers.get("location")).toBe("/?place=mech-auto");
    const preview = await fetch(`${base}/new/app?place=x`, { redirect: "manual" });
    expect(preview.headers.get("location")).toBe("/?place=x");
    const previewKiosk = await fetch(`${base}/new/`, { redirect: "manual" });
    expect(previewKiosk.headers.get("location")).toBe("/");
  });
});

describe("search engines (4.1)", () => {
  it("robots.txt blocks the API, points to the sitemap; the sitemap lists /", async () => {
    const robots = await fetch(`${base}/robots.txt`);
    expect(robots.status).toBe(200);
    const text = await robots.text();
    expect(text).toContain("Disallow: /api/");
    expect(text).toMatch(/Sitemap: https:\/\/.+\/sitemap\.xml/);
    const sitemap = await fetch(`${base}/sitemap.xml`).then(r => r.text());
    expect(sitemap).toMatch(/<loc>https:\/\/[^<]+\/<\/loc>/);
    expect(sitemap).not.toContain("/app");
  });

  it("/ has a description, canonical link and college details; the old phone page and admin say noindex", async () => {
    const page = await fetch(`${base}/`).then(r => r.text());
    expect(page).toContain('name="description"');
    expect(page).toMatch(/rel="canonical" href="https:\/\/[^"]+\/"/);
    expect(page).toMatch(/"@type":\s*"EducationalOrganization"/);
    expect(page).not.toContain("noindex");
    expect(await fetch(`${base}/app?classic=1`).then(r => r.text())).toContain('name="robots" content="noindex"');
    expect(await fetch(`${base}/admin`).then(r => r.text())).toContain('name="robots" content="noindex"');
  });
});

describe("noindex header (4.1)", () => {
  it("is set on /api/ and /admin answers, not on the phone app", async () => {
    const { noindexHeader } = await import("./webPages.js");
    const seen = {};
    for (const path of ["/api/chat/ask", "/admin", "/admin/news", "/app", "/administration"]) {
      const headers = {};
      noindexHeader({ path }, { setHeader: (k, v) => (headers[k] = v) }, () => {});
      seen[path] = headers["X-Robots-Tag"] ?? null;
    }
    expect(seen).toEqual({ "/api/chat/ask": "noindex, nofollow", "/admin": "noindex, nofollow", "/admin/news": "noindex, nofollow", "/app": null, "/administration": null });
  });
});
