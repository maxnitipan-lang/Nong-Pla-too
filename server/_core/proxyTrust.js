// "trust proxy" for Express behind Render (and Cloudflare in front of Render).

/** How many proxies in front of the app add to X-Forwarded-For (Render: 1). */
export function trustProxyHops(env = process.env) {
  const n = Number.parseInt(env.TRUST_PROXY_HOPS ?? "", 10);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 1;
}

/**
 * Is "trust proxy" set right? Compares the IP the app uses (req.ip) with the one Cloudflare saw
 * (cf-connecting-ip). Shows only yes/no and counts, never an IP, so it is safe on a public URL.
 */
export function proxyCheck(req) {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const cloudflare = String(req.headers["cf-connecting-ip"] ?? "").trim();
  return {
    hops: trustProxyHops(),
    forwardedEntries: forwarded.length,
    // null = no Cloudflare header to compare with (e.g. on this computer).
    clientIpMatchesCloudflare: cloudflare ? req.ip === cloudflare : null,
    // Where Cloudflare's client IP sits in X-Forwarded-For, counted from the right (1 = last entry).
    cloudflareIpFromRight: cloudflare && forwarded.includes(cloudflare) ? forwarded.length - forwarded.lastIndexOf(cloudflare) : null,
  };
}
