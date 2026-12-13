import "dotenv/config";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import express from "express";
import { createServer } from "http";
import net from "net";
import { appRouter } from "../routers.js";
import { startNewsAutoSync } from "../newsScraper.js";
import { draftAnswer } from "../chat.js";
import { writeMissingAnswers } from "../chatLearning.js";
import { registerImageRoutes } from "../images.js";
import { registerVoiceRoutes } from "../voice.js";
import { registerRestApi } from "../restApi.js";
import { registerSharedFiles } from "../sharedFiles.js";
import { noindexHeader, registerNotFound, registerWebPages } from "../webPages.js";
import { CSP_REPORT_ONLY, registerCspReport } from "./csp.js";
import { createContext } from "./context.js";
import { registerOAuthRoutes } from "./oauth.js";
import { registerStorageProxy } from "./storageProxy.js";
import { proxyCheck, trustProxyHops } from "./proxyTrust.js";
import { isAdminApi } from "./bodyLimit.js";

function isPortAvailable(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => server.close(() => resolve(true)));
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort = 3000) {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) return port;
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Behind Render's reverse proxy: trust exactly one hop so req.ip is the real
  // client IP and can't be forged by prepending an X-Forwarded-For value. The
  // login brute-force brake and the rate limits key on req.ip, so this stops
  // them from being bypassed with a spoofed header. If this app is ever deployed
  // behind a different number of proxies, change this count to match — or set
  // TRUST_PROXY_HOPS in Render (no code change). /api/health shows whether it is right.
  app.set("trust proxy", trustProxyHops());

  // Basic browser safety headers. Microphone + location stay allowed for this site (voice, GPS).
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Permissions-Policy", "microphone=(self), geolocation=(self), camera=()");
    // HTTPS only from now on (the browser remembers 180 days). Only sent over HTTPS, never on localhost.
    if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000");
    // Content Security Policy in REPORT-ONLY mode: nothing is blocked, the browser only reports what
    // would be (POST /api/csp-report → one log line per kind). Enforce it after a quiet week.
    res.setHeader("Content-Security-Policy-Report-Only", CSP_REPORT_ONLY);
    next();
  });
  app.use(noindexHeader);
  registerCspReport(app);
  // Body size by kind of API: only the admin panel sends big bodies (PDF up to 20 MB as base64,
  // images, building imports). Everything public (chat, feedback, sign-in) fits well under 1 MB,
  // so an oversized public request is refused (413) before it is read into memory.
  const bodyLimit = req => (isAdminApi(req.path) ? "30mb" : "1mb");
  const jsonParsers = { "30mb": express.json({ limit: "30mb" }), "1mb": express.json({ limit: "1mb" }) };
  const formParsers = { "30mb": express.urlencoded({ limit: "30mb", extended: true }), "1mb": express.urlencoded({ limit: "1mb", extended: true }) };
  app.use((req, res, next) => jsonParsers[bodyLimit(req)](req, res, next));
  app.use((req, res, next) => formParsers[bodyLimit(req)](req, res, next));

  registerStorageProxy(app);
  registerOAuthRoutes(app);
  registerVoiceRoutes(app);
  registerImageRoutes(app);
  // Cheap liveness probe (no DB) — Render's health check and the kiosk keep-alive ping hit this.
  app.get("/api/health", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, uptime: Math.round(process.uptime()), proxy: proxyCheck(req) });
  });

  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  // The same procedures as plain JSON endpoints (/api/campus/buildings …) for the HTML/JS pages.
  registerRestApi(app);
  registerSharedFiles(app);
  // Kiosk ( / ), phone app ( /app ), admin ( /admin ) and their files — plain HTML/CSS/JS in web/.
  registerWebPages(app);
  registerNotFound(app);
  // Broken request bodies (bad JSON, too large) get a JSON error like the rest of the API, not Express's HTML page.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const status = err.status ?? err.statusCode ?? 500;
    if (status >= 500) console.error("[Server]", err);
    const message = err.type === "entity.parse.failed" ? "ข้อมูลที่ส่งมาไม่ใช่ JSON ที่ถูกต้อง" : status === 413 ? "ข้อมูลใหญ่เกินไป" : "เกิดข้อผิดพลาด";
    if (res.headersSent) return;
    res.status(status).json({ ok: false, error: { code: status === 500 ? "INTERNAL" : "BAD_REQUEST", message } });
  });

  const preferredPort = parseInt(process.env.PORT || "3000", 10);
  // In production (a host like Render/Railway) bind to the assigned $PORT exactly;
  // the port-scan is only a local-dev convenience so parallel runs don't collide.
  const isProduction = process.env.NODE_ENV === "production";
  const port = isProduction ? preferredPort : await findAvailablePort(preferredPort);
  if (!isProduction && port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  startNewsAutoSync();
  // Every 30 minutes the AI writes answers for questions it could not answer earlier (it was
  // busy). AI_SELF_LEARN=0 turns this off.
  if (process.env.AI_SELF_LEARN !== "0")
    setInterval(() => void writeMissingAnswers(draftAnswer, 5).then(r => r.written && console.log(`[Learn] AI wrote ${r.written} answers`)).catch(() => undefined), 30 * 60 * 1000).unref();

  server.listen(port, process.argv.includes("--local") ? "127.0.0.1" : "0.0.0.0", () => {
    console.log(process.argv.includes("--local") ? `Kiosk V2    http://127.0.0.1:${port}/` : `Server running on port ${port}`);
  });
}

startServer().catch(console.error);
