// Gemini relay for Nong Platoo (see server/geminiProxy.js).
//
// Google refuses Gemini requests from IPs it places in countries the API does not serve. This
// Worker runs in the US (wrangler.toml → placement) and passes the server's requests on to Google
// unchanged, key included. It only accepts requests carrying the shared secret, so nobody else can
// use it as a free way around the block.
//
//   PROXY_SECRET   set with: npx wrangler secret put PROXY_SECRET

const GOOGLE_ORIGIN = "https://generativelanguage.googleapis.com";
/** Only these request headers go on to Google. */
const PASS_HEADERS = ["content-type", "accept", "authorization", "x-goog-api-key"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const secret = String(env.PROXY_SECRET ?? "");
    if (!secret || request.headers.get("x-proxy-secret") !== secret) {
      return new Response("Forbidden", { status: 403 });
    }
    if (!url.pathname.startsWith("/v1beta/")) {
      return new Response("Not found", { status: 404 });
    }

    const headers = new Headers();
    for (const name of PASS_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    return fetch(GOOGLE_ORIGIN + url.pathname + url.search, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
    });
  },
};
