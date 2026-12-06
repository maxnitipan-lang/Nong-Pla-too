// Where Gemini requests go.
//
// Google answers "User location is not supported" when it places the server's IP in a country
// the Gemini API does not serve (it did so for Render Singapore on 6 ธ.ค. 2569). Requests can then
// go through a small Cloudflare Worker running in the US (cloudflare-worker/ in this repo), which
// passes them on to Google with the same key.
//
//   GEMINI_PROXY_URL      (optional) the Worker's address, e.g. https://gemini-proxy.<name>.workers.dev
//   GEMINI_PROXY_SECRET   (optional) the same secret as PROXY_SECRET in the Worker
//
// Without GEMINI_PROXY_URL every request goes straight to Google, as before.

const GOOGLE_ORIGIN = "https://generativelanguage.googleapis.com";

/** "https://host" the Gemini paths (/v1beta/...) are added to. */
export function geminiOrigin(env = process.env) {
  const proxy = String(env.GEMINI_PROXY_URL ?? "").trim().replace(/\/+$/, "");
  return proxy || GOOGLE_ORIGIN;
}

/** Extra request headers for the Worker (none when going straight to Google). */
export function geminiHeaders(env = process.env) {
  const proxy = String(env.GEMINI_PROXY_URL ?? "").trim();
  const secret = String(env.GEMINI_PROXY_SECRET ?? "").trim();
  return proxy && secret ? { "x-proxy-secret": secret } : {};
}
