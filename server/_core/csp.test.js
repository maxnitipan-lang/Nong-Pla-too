import { describe, expect, it } from "vitest";
import { CSP_REPORT_ONLY, cspLogLine } from "./csp.js";

describe("CSP report-only (4.4)", () => {
  it("reports to our own endpoint and allows the site's own files", () => {
    expect(CSP_REPORT_ONLY).toContain("report-uri /api/csp-report");
    expect(CSP_REPORT_ONLY).toContain("default-src 'self'");
    expect(CSP_REPORT_ONLY).toContain("object-src 'none'");
  });

  it("logs one short line: the directive, where the thing came from and the page, never a full URL", () => {
    const line = cspLogLine({
      "csp-report": {
        "document-uri": "https://nong-pla-too.onrender.com/app?place=12&name=somchai",
        "effective-directive": "img-src",
        "blocked-uri": "https://evil.example/pixel.gif?email=a@b.c",
      },
    });
    expect(line).toBe("[csp] img-src https://evil.example on /app");
    expect(cspLogLine([{ body: { effectiveDirective: "script-src-elem", blockedURL: "inline", documentURL: "https://x.y/" } }])).toBe("[csp] script-src-elem inline on /");
    expect(cspLogLine(null)).toBe("[csp] ? ? on ?");
  });
});
