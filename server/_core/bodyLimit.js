// Which requests may send a big body (see the body parsers in index.js).

/** Admin panel API calls: REST /api/admin/…, tRPC /api/trpc/admin.… (also inside a batch). */
export function isAdminApi(path = "") {
  return /^\/api\/admin\//.test(path) || (/^\/api\/trpc\//.test(path) && /(^|[/,])admin\./.test(path.slice("/api/trpc/".length)));
}
