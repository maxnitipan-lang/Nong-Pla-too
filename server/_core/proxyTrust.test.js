import { describe, expect, it } from "vitest";
import { proxyCheck, trustProxyHops } from "./proxyTrust.js";

const req = (ip, headers) => ({ ip, headers });

describe("trust proxy check", () => {
  it("defaults to 1 hop and accepts 0–5 from TRUST_PROXY_HOPS", () => {
    expect(trustProxyHops({})).toBe(1);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: "2" })).toBe(2);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: "abc" })).toBe(1);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: "9" })).toBe(1);
  });

  it("says yes when req.ip is the IP Cloudflare saw", () => {
    const r = proxyCheck(req("198.51.100.7", { "x-forwarded-for": "198.51.100.7", "cf-connecting-ip": "198.51.100.7" }));
    expect(r).toMatchObject({ forwardedEntries: 1, clientIpMatchesCloudflare: true, cloudflareIpFromRight: 1 });
  });

  it("says no, and where the real IP is, when one more proxy is in front", () => {
    const r = proxyCheck(req("172.70.1.1", { "x-forwarded-for": "198.51.100.7, 172.70.1.1", "cf-connecting-ip": "198.51.100.7" }));
    expect(r).toMatchObject({ forwardedEntries: 2, clientIpMatchesCloudflare: false, cloudflareIpFromRight: 2 });
  });

  it("never returns an IP address", () => {
    const r = proxyCheck(req("198.51.100.7", { "x-forwarded-for": "198.51.100.7", "cf-connecting-ip": "198.51.100.7" }));
    expect(JSON.stringify(r)).not.toContain("198.51");
  });

  it("is null when there is no Cloudflare header (local)", () => {
    expect(proxyCheck(req("::1", {})).clientIpMatchesCloudflare).toBeNull();
  });
});
