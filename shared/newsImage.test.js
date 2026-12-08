import { describe, expect, it } from "vitest";
import { isRealPhoto, newsPhoto } from "./newsImage.js";

describe("news photos", () => {
  it("keeps real photos", () => {
    expect(isRealPhoto("https://www.sstc.ac.th/_files_school/1375016101/news/1375016101_0_20261019-112957.jpg")).toBe(true);
    expect(isRealPhoto("/images/news/a.webp")).toBe(true);
    expect(isRealPhoto("https://cdn.example.com/photo?id=5")).toBe(true);
  });

  it("drops the college site's no-picture image, PDFs and empty links", () => {
    expect(isRealPhoto("https://www.sstc.ac.th/_files_share/images/img/nopic_activity.jpg")).toBe(false);
    expect(isRealPhoto("https://www.sstc.ac.th/_files_school/1375016101/news/1375016101_0_20260623-140223.pdf")).toBe(false);
    expect(isRealPhoto("/img/no-image.png")).toBe(false);
    expect(isRealPhoto("")).toBe(false);
    expect(isRealPhoto(null)).toBe(false);
  });

  it("gives the link or an empty string", () => {
    expect(newsPhoto(" /a.jpg ")).toBe("/a.jpg");
    expect(newsPhoto("/x/nopic_news.jpg")).toBe("");
  });
});

describe("news form photo field", async () => {
  const { newsInputSchema } = await import("./adminSchemas.js");
  const base = { id: "x-1", tag: "t", title: "ข่าว", excerpt: "", dateLabel: "19 ต.ค. 69", timeLabel: "", accent: "#123456", link: "", source: "", published: true, sortOrder: 0 };
  it.each([
    ["/api/images/abc123", true],
    ["https://a.b/c.jpg", true],
    ["", true],
    ["javascript:alert(1)", false],
    ["//other.site/x.jpg", false],
  ])("%s → %s", (imageUrl, ok) => expect(newsInputSchema.safeParse({ ...base, imageUrl }).success).toBe(ok));
});
