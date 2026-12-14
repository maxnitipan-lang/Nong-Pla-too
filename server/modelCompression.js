// The 3D building models (web/models/**/*.glb) are ~24 MB of mostly geometry, which
// compresses to ~3.6 MB with Brotli (~5 MB gzip). Neither express.static nor Cloudflare
// compresses model/gltf-binary, so the server does it: each model is compressed once
// (in the background, on the thread pool) and kept in memory, then sent with
// Content-Encoding br or gzip to browsers that accept it. The file on disk is unchanged
// and a browser that accepts neither gets the plain file from express.static.
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";
import zlib from "zlib";

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const cache = new Map(); // absolute path → { key, br, gz } (key = size + mtime)

async function compressed(file) {
  const stat = await fs.stat(file);
  const key = `${stat.size}-${Math.round(stat.mtimeMs)}`;
  const hit = cache.get(file);
  if (hit?.key === key) return hit.ready;
  const ready = (async () => {
    const data = await fs.readFile(file);
    const [br, gz] = await Promise.all([
      brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }),
      gzip(data, { level: 9 }),
    ]);
    return { key, br, gz };
  })();
  cache.set(file, { key, ready });
  ready.catch(() => cache.delete(file));
  return ready;
}

/** Express middleware for GET/HEAD /models/....glb. Falls through to express.static when it can't help. */
export function modelCompression(webDir) {
  const root = path.join(webDir, "models");
  return async (req, res, next) => {
    if ((req.method !== "GET" && req.method !== "HEAD") || !req.path.startsWith("/models/") || !req.path.endsWith(".glb")) return next();
    const accepts = String(req.headers["accept-encoding"] ?? "");
    const encoding = /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : null;
    if (!encoding) return next();
    let file;
    try {
      file = path.resolve(webDir, "." + decodeURIComponent(req.path));
    } catch {
      return next();
    }
    if (!file.startsWith(root + path.sep)) return next();
    let entry;
    try {
      entry = await compressed(file);
    } catch {
      return next(); // missing file → express.static / 404 as before
    }
    const body = encoding === "br" ? entry.br : entry.gz;
    const etag = `W/"${entry.key}-${encoding}"`;
    res.setHeader("Vary", "Accept-Encoding");
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "public, max-age=0");
    if (req.headers["if-none-match"] === etag) return res.status(304).end();
    res.setHeader("Content-Type", "model/gltf-binary");
    res.setHeader("Content-Encoding", encoding);
    res.setHeader("Content-Length", String(body.length));
    if (req.method === "HEAD") return res.end();
    res.end(body);
  };
}

/** Compress every model soon after start-up, so the first visitor doesn't wait for it. */
export async function warmModelCompression(webDir) {
  const dir = path.join(webDir, "models");
  let names = [];
  try {
    names = await fs.readdir(dir, { recursive: true });
  } catch {
    return;
  }
  for (const name of names) if (String(name).endsWith(".glb")) await compressed(path.join(dir, String(name))).catch(() => undefined);
}
