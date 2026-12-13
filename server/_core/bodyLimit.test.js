import { describe, expect, it } from "vitest";
import { isAdminApi } from "./bodyLimit.js";

describe("isAdminApi: only admin calls may send big bodies", () => {
  it.each([
    ["/api/admin/images/upload", true],
    ["/api/admin/knowledge/readPdf", true],
    ["/api/trpc/admin.images.upload", true],
    ["/api/trpc/campus.buildings,admin.overview", true],
    ["/api/chat/ask", false],
    ["/api/trpc/chat.ask", false],
    ["/api/auth/adminLogin", false],
    ["/api/stt", false],
    ["/admin", false],
  ])("%s → %s", (path, expected) => {
    expect(isAdminApi(path)).toBe(expected);
  });
});
