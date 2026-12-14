// Everything the browser loads comes from web/ as plain files — no build step:
//   /                  → web/index.html (V2: the kiosk, and phones too)
//   /app               → redirect to / with the same query (old links and printed QR codes);
//                        /app?classic=1 still serves the old phone page web/app.html
//   /admin, /admin/…   → web/admin.html (admin panel; it picks the page from the address)
//   /js, /css, /vendor, /mascots, /icons, /images, /branding, /manifest.json, /sw.js → the files themselves
// Anything else that isn't an API answers with web/404.html.

import express from "express";
import path from "path";
import { modelCompression, warmModelCompression } from "./modelCompression.js";

const WEB_DIR = path.resolve(process.cwd(), "web");

// The public address search engines should use (canonical links, sitemap). PUBLIC_URL overrides it.
export const SITE_URL = (process.env.PUBLIC_URL || "https://nong-pla-too.onrender.com").replace(/\/+$/, "");

// Search engines: the public page is / (kiosk and phones share it). The admin panel and every
// API answer say noindex in a header (noindexHeader, set before the API routes). /admin is not blocked in robots.txt on purpose: a blocked page can still be listed
// from links, while a crawlable page that says noindex is dropped.
const ROBOTS_TXT = () => `User-agent: *
Disallow: /api/
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
const SITEMAP_XML = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE_URL}/</loc></url>
</urlset>
`;

export function registerWebPages(app) {
  app.get("/robots.txt", (_req, res) => res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(ROBOTS_TXT()));
  app.get("/sitemap.xml", (_req, res) => res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(SITEMAP_XML()));

  const page = file => (_req, res) => {
    res.setHeader("Cache-Control", "no-cache"); // always check for a new version (the service worker still works offline)
    res.sendFile(path.join(WEB_DIR, file));
  };
  app.get("/", page("index.html"));
  // 302, not 301: browsers keep a 301 for good, which would make going back to /app hard.
  app.get(["/app", "/app/"], (req, res, next) => {
    if (req.query.classic === "1") return page("app.html")(req, res, next);
    const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(302, "/" + query);
  });
  app.get(/^\/admin(\/[a-z]*)?\/?$/, page("admin.html"));

  // Old links: building pages, the old /explore page and the preview address used while converting.
  app.get("/building/:id", (req, res) => res.redirect(302, `/?place=${encodeURIComponent(req.params.id)}`));
  app.get("/explore", (_req, res) => res.redirect(301, "/"));
  app.get(/^\/new(\/.*)?$/, (req, res) => {
    const rest = req.params[0] ?? "/";
    const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, "/" + query);
  });

  // Tests live next to the scripts but are not for the browser.
  app.use((req, res, next) => (req.path.endsWith(".test.js") ? res.status(404).end() : next()));
  // 3D models: sent compressed (~24 MB → ~3.6 MB); see modelCompression.js.
  app.use(modelCompression(WEB_DIR));
  if (process.env.NODE_ENV !== "test" && !process.env.VITEST) setTimeout(() => void warmModelCompression(WEB_DIR), 5000);
  // maxAge 0 = the browser re-checks each file (a quick 304 when unchanged), so a deploy never
  // mixes a new page with old scripts. The service worker must never be cached by the browser.
  app.use(
    express.static(WEB_DIR, {
      index: false,
      maxAge: 0,
      setHeaders: (res, file) => {
        if (file.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache");
        // Pictures, icons and third-party libraries rarely change: keep them a day, so opening a
        // page doesn't re-check dozens of files. Our own scripts and styles still re-check each load.
        else if (/[\\/]vendor[\\/]|\.(webp|png|jpe?g|svg|gif|ico|woff2?)$/i.test(file))
          res.setHeader("Cache-Control", "public, max-age=86400");
      },
    })
  );
}

/** Last in line: a missing page (not an API) gets the "not found" page, a missing file a plain 404. */
export function registerNotFound(app) {
  app.use((req, res) => {
    if (req.method === "GET" && !req.path.startsWith("/api/") && req.accepts("html") && !path.extname(req.path)) {
      res.status(404).sendFile(path.join(WEB_DIR, "404.html"));
      return;
    }
    res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "ไม่พบ" } });
  });
}

/** X-Robots-Tag on the admin panel and every API answer (registered before the API routes). */
export function noindexHeader(req, res, next) {
  if (req.path.startsWith("/api/") || /^\/admin(\/|$)/.test(req.path)) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
}
