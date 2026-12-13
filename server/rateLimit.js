// Per-IP request limits (sliding minute), kept in memory. Used by the voice and chat feedback endpoints.

const hits = new Map();

/** The visitor's IP. Uses req.ip, which Express derives from X-Forwarded-For
 *  according to the "trust proxy" setting (see server/_core/index.js) and so
 *  cannot be spoofed by a client-prepended header. */
export function clientIp(req) {
  return req?.ip || req?.socket?.remoteAddress || "?";
}

/** true = this request is allowed; false = this IP used up `perMinute` requests for `bucket` in the last minute. */
export function allow(req, bucket, perMinute) {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter(t => now - t < 60_000);
  if (recent.length >= perMinute) return false;
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) hits.clear();
  return true;
}
