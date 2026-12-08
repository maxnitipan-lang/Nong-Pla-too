// Is a news image link a real photo?
//
// The college website gives news without a photo its own "no picture" image
// (/_files_share/images/img/nopic_activity.jpg, a camera with "ไม่พบรูปภาพ"), and some
// announcements link a PDF where the photo goes. Those are treated as "no photo", so the
// page shows Nong Platoo instead of a placeholder or a broken image.

const PLACEHOLDER = /(^|[/_-])(nopic|no-?pic|no-?image|noimage|no-?photo|placeholder|default[-_]?(img|image))[^/]*$/i;
const PHOTO_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;

export function isRealPhoto(url) {
  const text = String(url ?? "").trim();
  if (!text) return false;
  let path;
  try {
    path = new URL(text, "https://x.invalid/").pathname;
  } catch {
    return false;
  }
  if (PLACEHOLDER.test(path)) return false;
  // A file name with an extension must be an image (no ".pdf", ".docx"); no extension is fine.
  const file = path.split("/").pop() ?? "";
  return !/\.[a-z0-9]{2,5}$/i.test(file) || PHOTO_EXT.test(file);
}

/** The image link to show, or "" for none. */
export const newsPhoto = (url) => (isRealPhoto(url) ? String(url).trim() : "");
