// The 3:4 result card (1080 × 1440 PNG) of the "คุณคือน้องปลาทูสาขาไหน?" game, drawn on a canvas
// so players can save it to their phone. Its QR code opens the same result on the site.

import QRCode from "../vendor/qrcode.js";
import { QUIZ_DEPARTMENTS, quizImage } from "/shared/departmentQuiz.js";

const W = 1080;
const H = 1440;
const FONT = '"Noto Sans Thai", "IBM Plex Sans Thai", sans-serif';
const INK = "#1d2b36";
const MUTED = "#66737f";

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/** Mix a #rrggbb colour with white (amount > 0) or black (amount < 0). */
function mix(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const target = amount > 0 ? 255 : 0;
  const a = Math.abs(amount);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (target - v) * a));
  return `rgb(${c.join(",")})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Set the largest font (down to `min`) that fits `text` in `maxWidth`. */
function fitFont(ctx, text, weight, size, maxWidth, min = 22) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > min && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
}

function text(ctx, value, x, y, { weight = 500, size = 30, color = INK, align = "left", maxWidth = 0 } = {}) {
  ctx.textAlign = align;
  ctx.fillStyle = color;
  if (maxWidth) fitFont(ctx, value, weight, size, maxWidth);
  else ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillText(value, x, y);
}

function drawQr(ctx, url, x, y, size) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const cell = size / (n + 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = INK;
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (qr.modules.data[r * n + c]) ctx.fillRect(x + (c + 1) * cell, y + (r + 1) * cell, Math.ceil(cell), Math.ceil(cell));
}

/** Draw the card for a finished result; resolves to a PNG blob. `url` goes in the QR code. */
export async function drawQuizCard(result, url) {
  const d = QUIZ_DEPARTMENTS[result.id];
  await Promise.all(["800 60px", "700 40px", "500 30px"].map((f) => document.fonts?.load(`${f} "Noto Sans Thai"`, "น้องปลาทู").catch(() => null)));
  const mascot = await loadImage(quizImage(result.id));

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.textBaseline = "alphabetic";
  const dark = mix(d.color, -0.25);

  // Background: the department colour with soft bubbles.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, mix(d.color, 0.12));
  bg.addColorStop(1, mix(d.color, -0.18));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,.12)";
  for (const [cx, cy, r] of [[980, 120, 250], [70, 520, 140], [180, 150, 60], [900, 520, 50]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, "NONG PLATOO ONTOUR", 60, 84, { weight: 800, size: 30, color: "rgba(255,255,255,.95)" });
  text(ctx, "คุณคือน้องปลาทูสาขาไหน?", W - 60, 84, { weight: 600, size: 28, color: "rgba(255,255,255,.9)", align: "right" });

  // White panel.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.18)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, 50, 560, W - 100, 830, 56);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  // Mascot, overlapping the top of the panel.
  const glow = ctx.createRadialGradient(W / 2, 380, 40, W / 2, 380, 320);
  glow.addColorStop(0, "rgba(255,255,255,.45)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 40, W, 680);
  const box = 590;
  const scale = Math.min(box / mascot.width, box / mascot.height);
  const mw = mascot.width * scale;
  const mh = mascot.height * scale;
  ctx.drawImage(mascot, (W - mw) / 2, 690 - mh, mw, mh);

  // Name and nickname.
  text(ctx, "คุณคือ...", W / 2, 745, { weight: 600, size: 34, color: MUTED, align: "center" });
  text(ctx, `น้องปลาทู${d.name}`, W / 2, 828, { weight: 800, size: 72, color: dark, align: "center", maxWidth: 900 });
  fitFont(ctx, d.nick, 700, 34, 820);
  const pillW = ctx.measureText(d.nick).width + 70;
  roundRect(ctx, (W - pillW) / 2, 856, pillW, 64, 32);
  ctx.fillStyle = d.color;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.fillText(d.nick, W / 2, 900);

  // "คุณเป็นคน..." / "คุณชอบ..." columns.
  [["คุณเป็นคน...", d.traits, 105], ["คุณชอบ...", d.likes, 565]].forEach(([title, items, x]) => {
    text(ctx, title, x, 990, { weight: 800, size: 36, color: dark });
    items.forEach((item, i) => {
      const y = 1048 + i * 52;
      ctx.beginPath();
      ctx.arc(x + 10, y - 11, 8, 0, Math.PI * 2);
      ctx.fillStyle = d.color;
      ctx.fill();
      text(ctx, item, x + 32, y, { weight: 500, size: 31, color: INK, maxWidth: 380 });
    });
  });

  // The department, the college and the QR code.
  roundRect(ctx, 80, 1180, W - 160, 180, 32);
  ctx.fillStyle = mix(d.color, 0.9);
  ctx.fill();
  text(ctx, "สาขาที่ใช่สำหรับคุณ", 115, 1232, { weight: 600, size: 26, color: MUTED });
  text(ctx, `สาขาวิชา${d.name}`, 115, 1284, { weight: 800, size: 42, color: dark, maxWidth: 640 });
  text(ctx, "วิทยาลัยเทคนิคสมุทรสงคราม", 115, 1330, { weight: 500, size: 26, color: MUTED });
  drawQr(ctx, url, 832, 1192, 136);
  text(ctx, "สแกนเล่นเลย", 900, 1350, { weight: 700, size: 18, color: dark, align: "center" });

  text(ctx, "#น้องปลาทูออนทัวร์", W / 2, 1422, { weight: 600, size: 26, color: "rgba(255,255,255,.92)", align: "center" });

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png"));
}
