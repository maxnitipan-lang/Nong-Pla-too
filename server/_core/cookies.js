const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isIpAddress(host) {
  // Basic IPv4 check and IPv6 presence detection.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  return host.includes(":");
}

function isSecureRequest(req) {
  if (req.protocol === "https") return true;

  const forwardedProto = req.headers["x-forwarded-proto"];
  if (!forwardedProto) return false;

  const protoList = Array.isArray(forwardedProto) ? forwardedProto : forwardedProto.split(",");

  return protoList.some(proto => proto.trim().toLowerCase() === "https");
}

export function getSessionCookieOptions(req) {
  // const hostname = req.hostname;
  // const shouldSetDomain =
  //   hostname &&
  //   !LOCAL_HOSTS.has(hostname) &&
  //   !isIpAddress(hostname) &&
  //   hostname !== "127.0.0.1" &&
  //   hostname !== "::1";

  // const domain =
  //   shouldSetDomain && !hostname.startsWith(".")
  //     ? `.${hostname}`
  //     : shouldSetDomain
  //       ? hostname
  //       : undefined;

  // Browsers drop `SameSite=None` cookies that aren't `Secure`, so on plain http
  // (e.g. http://localhost) fall back to Lax — otherwise admin login silently fails.
  const secure = isSecureRequest(req);
  // SameSite=Lax: the session/admin cookies are only ever needed on same-site
  // requests and top-level navigations (login, the OAuth callback redirect), so
  // Lax covers every real use while stopping the browser from attaching them to
  // cross-site POSTs — which is what a CSRF form would rely on. (Use "none" only
  // if this app is embedded in a cross-origin iframe, which it is not.)
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure,
  };
}
