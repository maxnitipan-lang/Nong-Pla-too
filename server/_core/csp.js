// Content Security Policy, sent as Report-Only (plan 4.4, SEC-7): the browser blocks nothing and
// reports what this policy would block. When a week of reports shows nothing real, switch the
// header name to Content-Security-Policy.
//
// What the site loads: its own scripts, styles, fonts and pictures; the inline start-up script and
// import maps in the HTML ('unsafe-inline' until they move to files or get hashes); map tiles and
// news photos over https; the admin panel's Google Fonts; voice audio as blob:.
import express from "express";

export const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "report-uri /api/csp-report",
].join("; ");

const seen = new Set();
const MAX_KINDS = 200; // log each kind of report once per start, and stop after this many kinds

/** Where a blocked thing came from, without paths or query strings (they could hold personal data). */
function originOf(uri) {
  const value = String(uri ?? "");
  if (/^(inline|eval|data|blob|wasm-eval|trusted-types-sink)$/.test(value) || !value.includes(":")) return value.slice(0, 40);
  try {
    return new URL(value).origin;
  } catch {
    return value.split(":")[0].slice(0, 20);
  }
}

export function cspLogLine(body) {
  const report = body?.["csp-report"] ?? (Array.isArray(body) ? body[0]?.body : body?.body) ?? body ?? {};
  const directive = String(report["effective-directive"] ?? report.effectiveDirective ?? report["violated-directive"] ?? "?").slice(0, 40);
  const blocked = originOf(report["blocked-uri"] ?? report.blockedURL);
  let page = "?";
  try {
    page = new URL(report["document-uri"] ?? report.documentURL).pathname.slice(0, 40);
  } catch {}
  return `[csp] ${directive} ${blocked || "?"} on ${page}`;
}

export function registerCspReport(app) {
  const parse = express.json({ type: ["application/csp-report", "application/reports+json", "application/json"], limit: "16kb" });
  app.post("/api/csp-report", parse, (req, res) => {
    const line = cspLogLine(req.body);
    if (!seen.has(line) && seen.size < MAX_KINDS) {
      seen.add(line);
      console.log(line);
    }
    res.status(204).end();
  });
}
