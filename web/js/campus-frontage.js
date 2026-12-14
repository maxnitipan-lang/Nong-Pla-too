import * as T from "three";
import { batch } from "./campus-detail.js";

const marble = "#fff5df",
  stone = "#d2c8b7",
  gold = "#e7b44e";
const blue = "#123e5d",
  iron = "#234957",
  jade = "#076354";

// A local frame with +Z facing out, +X running along the front.
function frontage(parent, a, b) {
  const frame = new T.Group();
  frame.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
  frame.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  parent.add(frame);
  return frame;
}

function sign(frame, title, caption, width, height, y, z, bg) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = Math.round((canvas.width * height) / width);
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = 5;
  ctx.strokeStyle = gold;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffdc87";
  ctx.font =
    "bold " + Math.floor(h * (caption ? 0.47 : 0.64)) + "px Tahoma, sans-serif";
  ctx.fillText(title, w / 2, h * (caption ? 0.41 : 0.54), w * 0.91);
  if (caption) {
    ctx.fillStyle = "white";
    ctx.font = "bold " + Math.floor(h * 0.175) + "px Arial, sans-serif";
    ctx.fillText(caption, w / 2, h * 0.79, w * 0.88);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new T.MeshBasicMaterial({ map: texture });
  material.addEventListener("dispose", () => texture.dispose());
  const panel = new T.Mesh(new T.PlaneGeometry(width, height), material);
  panel.position.set(0, y, z);
  frame.add(panel);
}

export function addFence(parent, { runs, gates }) {
  const pieces = [];
  // One instanced box draw for all posts, plinths, caps and ironwork.
  for (const run of runs) {
    for (let i = 1; i < run.length; i++) {
      const [x, z] = run[i - 1],
        [u, v] = run[i];
      const length = Math.hypot(u - x, v - z);
      const dir = new T.Vector3(u - x, 0, v - z).normalize();
      const part = (s, y, w, h, d, c) =>
        pieces.push([x + s * dir.x, y, z + s * dir.z, w, h, d, c, dir]);
      const bays = Math.ceil(length / 4.1),
        step = length / bays;
      part(length / 2, 0.41, length, 0.65, 0.3, stone);
      part(length / 2, 0.76, length, 0.1, 0.4, marble);
      part(length / 2, 0.97, length, 0.09, 0.12, iron);
      part(length / 2, 1.89, length, 0.09, 0.12, iron);
      for (let k = 0; k < bays; k++) {
        const s = k * step;
        if (k || i > 1) {
          part(s, 1.15, 0.37, 2.13, 0.43, marble);
          part(s, 2.14, 0.45, 0.11, 0.51, blue);
          part(s, 2.25, 0.5, 0.12, 0.54, marble);
        }
        const bars = Math.max(3, Math.round(step / 0.43));
        for (let j = 1; j < bars; j++)
          part(s + (step * j) / bars, 1.4, 0.068, 1.19, 0.08, iron);
      }
    }
  }
  for (const [i, gate] of gates.entries()) {
    const height = i === 0 ? 3.85 : 2.85;
    for (const [x, z] of gate) {
      const post = (y, w, h, color) => pieces.push([x, y, z, w, h, w, color]);
      post(0.45, 1.35, 0.75, blue);
      post(height / 2, 1.03, height - 0.2, marble);
      post(0.88, 1.14, 0.12, gold);
      post(height - 0.31, 1.23, 0.3, blue);
      post(height - 0.11, 1.36, 0.11, gold);
      post(height + 0.03, 1.43, 0.18, marble);
      post(height + 0.32, 0.66, 0.42, "#ffe9a2");
      post(height + 0.59, 0.79, 0.12, blue);
    }
  }
  // Two closed steel leaves at the service entrance only.
  const [a, b] = gates[1];
  const rail = new T.Vector3(b[0] - a[0], 0, b[1] - a[1]);
  const half = rail.length() / 2;
  rail.normalize();
  const span = half - 0.72;
  const steel = "#143346";
  for (const side of [-1, 1]) {
    const bar = (t, y, w, h, d, color, angle = 0) => {
      const s = half + side * (0.045 + t * span);
      const dir = angle
        ? new T.Vector3(
            rail.x * Math.cos(angle),
            Math.sin(angle),
            rail.z * Math.cos(angle)
          )
        : rail;
      pieces.push([
        a[0] + s * rail.x,
        y,
        a[1] + s * rail.z,
        w,
        h,
        d,
        color,
        dir,
      ]);
    };
    for (const t of [0, 1]) bar(t, 1.44, 0.135, 2.15, 0.16, steel);
    bar(0.5, 0.57, span, 0.37, 0.115, blue);
    for (const y of [0.42, 0.77, 1.96, 2.27])
      bar(0.5, y, span, 0.103, 0.14, steel);
    bar(0.5, 0.8, span, 0.035, 0.16, gold);
    for (let j = 1; j < 18; j++) {
      const t = j / 18,
        top = 2.4 + 0.36 * (1 - t * t);
      bar(t, (top + 0.75) / 2, 0.066, top - 0.75, 0.08, iron);
      bar(t, top, 0.102, 0.112, 0.105, gold);
    }
    for (const y of [0.65, 2.12]) bar(1, y, 0.42, 0.16, 0.19, steel);
    bar(0.045, 1.35, 0.065, 0.4, 0.275, gold);
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        bar(
          0.5 + (x * 0.255) / span,
          1.38 + y * 0.255,
          0.74,
          0.07,
          0.17,
          gold,
          (-side * x * y * Math.PI) / 4
        );
  }
  batch(parent, new T.BoxGeometry(), pieces);

  // The name wall stays beside the entry, leaving the entire driveway open.
  const front = runs[0];
  const wall = frontage(parent, front.at(-1), front.at(-2));
  batch(wall, new T.BoxGeometry(), [
    [0, 1.54, 0, 10.7, 2.94, 0.76, marble],
    [0, 0.45, 0, 11, 0.65, 0.94, blue],
    [0, 2.99, 0, 11, 0.2, 1.04, blue],
    [0, 2.84, 0, 10.86, 0.12, 0.89, gold],
    [0, 1.79, 0, 10.27, 1.81, 0.84, blue],
  ]);
  sign(
    wall,
    "วิทยาลัยเทคนิคสมุทรสงคราม",
    "SAMUT SONGKHRAM TECHNICAL COLLEGE",
    10.1,
    1.7,
    1.79,
    0.43,
    blue
  );
}

export function addBankFront(parent, p) {
  // The first and last corners bound the west wall, looking at the main drive.
  const facade = frontage(parent, p.poly[0], p.poly.at(-1));
  const pieces = [
    [0, 3.24, 0.24, 8.42, 1.02, 0.6, jade],
    [0, 2.7, 0.49, 8.5, 0.1, 1.24, gold],
    [0, 3.79, 0.45, 8.55, 0.16, 1.17, jade],
    [0, 1.43, 0.1, 2.36, 2.55, 0.29, marble],
    [0, 1.4, 0.26, 2.13, 2.44, 0.07, "#133947"],
    [0, 1.4, 0.31, 0.05, 2.44, 0.055, marble],
  ];
  for (const side of [-1, 1]) {
    pieces.push(
      [side * 3.97, 1.44, 0.13, 0.42, 2.67, 0.46, marble],
      [side * 2.46, 1.62, 0.12, 2.42, 1.87, 0.22, "#194962"],
      [side * 2.46, 1.62, 0.25, 0.08, 1.87, 0.08, marble],
      [side * 2.46, 2.18, 0.25, 2.42, 0.08, 0.08, marble],
      [side * 2.46, 0.7, 0.15, 2.58, 0.18, 0.52, jade],
      [side * 0.14, 1.33, 0.37, 0.05, 0.48, 0.08, gold]
    );
  }
  batch(facade, new T.BoxGeometry(), pieces);
  sign(facade, "ธนาคารโรงเรียน", "", 6.95, 0.98, 3.24, 0.55, jade);
  facade.traverse(child => {
    child.userData.ids = p.ids;
  });
}
