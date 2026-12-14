// Decorative, unsurveyed detail only. No new waypoints or pick targets.
// All geometry is generated in metres from the existing site plan.
import * as T from "three";
import {
  orientedBox,
  pointInPolygon,
  distToSegment,
  FLOOR_M,
} from "./kiosk/placement.js";

function tile(size, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  draw(ctx, size);
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function campusTextures() {
  return {
    windows: tile(128, g => {
      const rect = (color, x, y, w, h) => {
        g.fillStyle = color;
        g.fillRect(x, y, w, h);
      };
      rect("#fff", 0, 0, 128, 128);
      const shade = g.createLinearGradient(0, 0, 0, 30);
      shade.addColorStop(0, "#9cabb5");
      shade.addColorStop(1, "#fff");
      rect(shade, 0, 0, 128, 30);
      rect("#bac6cd", 9, 29, 110, 74);
      rect("#f6f9f8", 10, 26, 108, 71);
      const sky = g.createLinearGradient(0, 30, 0, 94);
      sky.addColorStop(0, "#0c2b40");
      sky.addColorStop(0.37, "#236083");
      sky.addColorStop(0.7, "#174864");
      sky.addColorStop(1, "#0a3249");
      rect(sky, 13, 29, 102, 64);
      rect("#d2e4e8", 13, 44, 102, 2);
      for (const x of [46, 80]) rect("#d5e8ec", x, 29, 2, 64);
      rect("#e0ebed", 6, 95, 116, 4);
      rect("#bdc9d1", 0, 122, 128, 6);
    }),
    panels: tile(128, g => {
      g.fillStyle = "#fafbff";
      g.fillRect(0, 0, 128, 128);
      for (let x = 0; x < 128; x += 32) {
        g.fillStyle = "#838a99";
        g.fillRect(x, 0, 5, 128);
        g.fillStyle = "#fff";
        g.fillRect(x + 5, 0, 6, 128);
      }
    }),
    paving: tile(128, g => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#d7dce1";
      g.fillRect(0, 0, 3, 128);
      g.fillRect(0, 0, 128, 3);
    }),
    grass: tile(128, (g, n) => {
      // Repeatable fine grain without an external asset.
      let seed = 77;
      for (let x = 0; x < n; x++)
        for (let y = 0; y < n; y++) {
          seed = (seed * 16807) % 2147483647;
          const c = 234 + (seed % 22);
          g.fillStyle = "rgb(" + c + "," + c + "," + c + ")";
          g.fillRect(x, y, 1, 1);
        }
    }),
    stripes: tile(128, g => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#e4efd6";
      g.fillRect(0, 0, 128, 64);
    }),
  };
}

// Generate UVs as a whole number of bays along each edge, including diagonal ones.
export function facadeUV(geo, height) {
  const { position: v, uv } = geo.attributes;
  for (let i = geo.groups[1].start; i < v.count; i += 6) {
    const length = Math.hypot(
      v.getX(i) - v.getX(i + 1),
      v.getZ(i) - v.getZ(i + 1)
    );
    const bays = length < 1.8 ? 0 : Math.round(length / 3.85) || 1;
    for (let j = 0; j < 6; j++) {
      uv.setXY(
        i + j,
        [1, 3, 4].includes(j) ? bays : 0,
        (v.getY(i + j) / height) *
          Math.max(1, Math.round((height - 0.8) / FLOOR_M))
      );
    }
  }
  return geo;
}

export function alignedUV(geometry, poly, stepX, stepZ, ground = false) {
  const { u, v, c } = orientedBox(poly);
  const pos = geometry.attributes.position,
    uv = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - c[0],
      z = (ground ? -pos.getY(i) : pos.getZ(i)) - c[1];
    uv.push((u[0] * x + u[1] * z) / stepX, (v[0] * x + v[1] * z) / stepZ);
  }
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  return geometry;
}

// Batch box beams, trunks and foliage. Only the original shells are raycast.
export function batch(parent, shape, items, cast = true) {
  if (!items.length) {
    shape.dispose();
    return;
  }
  const mesh = new T.InstancedMesh(
    shape,
    new T.MeshStandardMaterial({ roughness: 0.9 }),
    items.length
  );
  const mat = new T.Matrix4(),
    q = new T.Quaternion(),
    axis = new T.Vector3(1, 0, 0);
  items.forEach(([x, y, z, w, h, d, color, dir], i) => {
    q.identity();
    if (dir) q.setFromUnitVectors(axis, dir);
    mat.compose(new T.Vector3(x, y, z), q, new T.Vector3(w, h, d));
    mesh.setMatrixAt(i, mat);
    mesh.setColorAt(i, new T.Color(color));
  });
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

export function addArchitecture(parent, placed, walkEnds = []) {
  const bars = [],
    slabs = [];
  function beam(a, b, h, d, col) {
    const delta = new T.Vector3(...b).sub(new T.Vector3(...a));
    if (delta.length() < 0.04) return;
    bars.push([
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      delta.length() + 0.035,
      h,
      d,
      col,
      delta.normalize(),
    ]);
  }
  for (const p of placed) {
    if (p.open || p.ids.includes("school-bank")) continue;
    const { poly, style, height: H, roofRise: r } = p;
    const box = orientedBox(poly),
      white = "#fffdf5";
    const frame = white;
    const floors = Math.max(1, Math.round((H - 0.8) / FLOOR_M));
    const flat = !r;
    for (let i = 0; i < poly.length; i++) {
      const [x, z] = poly[i],
        [u, v] = poly[(i + 1) % poly.length];
      const len = Math.hypot(x - u, z - v);
      if (len < 0.2) continue;
      const along = (y, h, d, color) => beam([x, y, z], [u, y, v], h, d, color);
      if (p.ids.includes("canteen") && len > 8) {
        // Align a full-height entrance with the end of each approach path.
        const end = walkEnds.find(p => distToSegment(p, [x, z], [u, v]) < 1.5);
        const centre = end
          ? ((end[0] - x) * (u - x) + (end[1] - z) * (v - z)) / (len * len)
          : 0.5;
        const left = Math.max(1, Math.round((centre * len) / 6 - 0.5));
        const right = Math.max(1, Math.round(((1 - centre) * len) / 6 - 0.5));
        const start = Math.max(0.2, Math.min(0.8, centre)) - 2.65 / len;
        const stop = start + 5.3 / len;
        const edge = j =>
          j <= left
            ? (start * j) / left
            : stop + ((1 - stop) * (j - left - 1)) / right;
        const pos = (t, y) => [x + (u - x) * t, y, z + (v - z) * t];
        along(H - 0.65, 0.42, 0.52, white);
        for (let j = 0; j <= left + right; j++) {
          const door = j === left;
          const a = edge(j) + 0.35 / len,
            b = edge(j + 1) - 0.35 / len;
          const bottom = door ? 0.16 : 1.22,
            top = H - 0.95;
          const middle = (bottom + top) / 2;
          beam(
            pos(a, middle),
            pos(b, middle),
            top - bottom,
            0.3,
            door ? "#203238" : "#365565"
          );
          if (door) {
            beam(pos(a, top + 0.12), pos(b, top + 0.12), 0.2, 1.85, style.roof);
          } else {
            beam(pos(a, bottom), pos(b, bottom), 0.12, 0.45, white);
            for (let k = 1; k <= 3; k++) {
              const t = a + (k * (b - a)) / 4;
              beam(
                pos(t - 0.055 / len, middle),
                pos(t + 0.055 / len, middle),
                top - bottom,
                0.38,
                "#b7c3bf"
              );
            }
          }
          const postHeight = H - 0.3;
          beam(
            pos(edge(j) - 0.24 / len, postHeight / 2),
            pos(edge(j) + 0.24 / len, postHeight / 2),
            postHeight,
            0.52,
            white
          );
        }
        continue;
      }
      if (flat) {
        along(H + 0.77, 0.6, 0.38, white);
        along(H + 1.08, 0.11, 0.46, "#dee5e6");
      }
      if (style.windows !== false) {
        for (let level = 1; level < floors; level++) {
          const y = (level * H) / floors;
          const depth = p.ids.includes("home-economics") ? 2.1 : 1.05;
          along(y - 0.21, 0.2, depth, style.trim);
          along(y, 0.23, depth + 0.1, white);
        }
      } else {
        along(1.8, 1.8, 0.32, style.trim);
        along(H - 0.6, 0.48, 0.48, white);
      }
      const bays = Math.max(1, Math.round(len / 3.85));
      for (let j = 0; j < bays; j += style.windows === false ? 2 : 1) {
        const t = j / bays;
        const size = j === 0 || style.windows === false ? 0.62 : 0.32;
        bars.push([
          x + (u - x) * t,
          H / 2,
          z + (v - z) * t,
          size,
          H,
          size,
          frame,
        ]);
      }
    }
    const at = (s, y, t) => [
      box.c[0] + s * box.u[0] + t * box.v[0],
      y,
      box.c[1] + s * box.u[1] + t * box.v[1],
    ];
    const A = box.a + 1,
      B = box.b + 1,
      e = H - 0.15;
    if (!flat) {
      for (const side of [-1, 1]) {
        beam(at(-A, e, side * B), at(A, e, side * B), 0.42, 0.38, white);
      }
      if (style.roofType === "gable") {
        beam(at(-A, H + r, 0), at(A, H + r, 0), 0.36, 0.85, style.roof);
        for (const side of [-1, 1])
          for (const sign of [-1, 1]) {
            beam(
              at(side * A, e, sign * B),
              at(side * A, H + r, 0),
              0.5,
              0.45,
              white
            );
          }
      } else {
        const ribs = Math.max(2, Math.round((A * 2) / 9));
        for (let j = 0; j <= ribs; j++) {
          const arc = t =>
            at(A * ((2 * j) / ribs - 1), e + r * Math.sin(t), B * Math.cos(t));
          for (let k = 0; k < 14; k++)
            beam(
              arc((k * Math.PI) / 14),
              arc(((k + 1) * Math.PI) / 14),
              0.42,
              0.42,
              "#538f91"
            );
        }
      }
    }
    if (p.ids.includes("ict-building")) {
      for (let j = 1; j < floors; j++)
        for (const sign of [-1, 1]) {
          const point = (i, y) =>
            at(
              box.a * 0.8 * Math.cos((i * Math.PI) / 16),
              y,
              sign * (box.b + 2.25 * Math.sin((i * Math.PI) / 16))
            );
          const y = (j * H) / floors;
          for (let i = 0; i < 16; i++) {
            beam(point(i, y), point(i + 1, y), 0.38, 0.48, white);
            beam(
              point(i, y + 0.56),
              point(i + 1, y + 0.56),
              0.76,
              0.17,
              "#46768e"
            );
            beam(point(i, y + 1), point(i + 1, y + 1), 0.14, 0.2, white);
            const a = point(i, y),
              b = point(i + 1, y);
            slabs.push(...a, ...b, ...at(0, y, sign * box.b));
          }
        }
    }
  }
  batch(parent, new T.BoxGeometry(), bars);
  if (slabs.length) {
    const floor = new T.BufferGeometry();
    floor.setAttribute("position", new T.Float32BufferAttribute(slabs, 3));
    floor.computeVertexNormals();
    parent.add(
      new T.Mesh(
        floor,
        new T.MeshStandardMaterial({ color: "#e0e2df", side: T.DoubleSide })
      )
    );
  }
}

export function addLandscape(parent, polys, roads, bounds, boundary = []) {
  const grove = new T.Group(),
    trunks = [],
    crowns = [],
    distant = [],
    sites = [];
  let seed = 7441;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { min, max } = bounds;
  const segments = [];
  // The offset second crown reaches up to (0.73 + 0.72) times the radius.
  const crownReach = 1.45;
  const segment = (a, b, w, reach = 1) => {
    const [x, z] = a,
      dx = b[0] - x,
      dz = b[1] - z;
    const l2 = dx * dx + dz * dz;
    if (l2 > 0.01) segments.push({ x, z, dx, dz, l2, w, reach });
  };
  for (const poly of polys)
    poly.forEach((a, i) => segment(a, poly[(i + 1) % poly.length], 1.8));
  boundary.forEach((a,i) => segment(a,boundary[(i+1)%boundary.length],.85,crownReach));
  for (const { path, width } of roads)
    path
      .slice(1)
      .forEach((b, i) => segment(path[i], b, width / 2 + 1.1, crownReach));
  function plant(x, z, r) {
    if (
      x < min.x - 160 ||
      z < min.z - 160 ||
      x > max.x + 160 ||
      z > max.z + 160
    )
      return;
    if (
      sites.some(
        ([a, b, s]) => (x - a) ** 2 + (z - b) ** 2 < (s + r + 1.6) ** 2
      )
    )
      return;
    if (
      segments.some(s => {
        const u = x - s.x,
          v = z - s.z,
          t = Math.max(0, Math.min(1, (u * s.dx + v * s.dz) / s.l2));
        return (
          (u - s.dx * t) ** 2 + (v - s.dz * t) ** 2 < (r * s.reach + s.w) ** 2
        );
      })
    )
      return;
    if (polys.some(poly => pointInPolygon([x, z], poly))) return;
    sites.push([x, z, r]);
    const canopy =
      x < min.x - 32 || z < min.z - 32 || x > max.x + 32 || z > max.z + 32
        ? distant
        : crowns;
    const tall = 1.45 + rand() * 0.85;
    trunks.push([
      x,
      (r * tall) / 2,
      z,
      r * 0.105,
      r * tall,
      r * 0.105,
      "#725137",
    ]);
    const color = [
      "#589558",
      "#64a867",
      "#91bb60",
      "#75a655",
      "#42895b",
      "#78b763",
    ][Math.floor(rand() * 6)];
    canopy.push([
      x,
      r * tall,
      z,
      r,
      r * (0.88 + rand() * 0.4),
      r * 0.92,
      color,
    ]);
    if (rand() > 0.42) {
      const angle = rand() * 6.28;
      canopy.push([
        x + Math.sin(angle) * r * 0.73,
        r * (tall - 0.16),
        z + Math.cos(angle) * r * 0.73,
        0.7 * r,
        0.72 * r,
        0.72 * r,
        color,
      ]);
    }
  }
  for (const { path, width } of roads) {
    path.slice(1).forEach(([bx, bz], i) => {
      const [x, z] = path[i],
        length = Math.hypot(bx - x, bz - z);
      if (length < 10) return;
      const dx = (bx - x) / length,
        dz = (bz - z) / length;
      for (let d = 5; d < length - 3; d += 11 + rand() * 5) {
        for (const side of [-1, 1]) {
          if (rand() < 0.32) continue;
          const r = 2.3 + 1.2 * rand(),
            offset = side * (width / 2 + crownReach * r + 1.4);
          plant(x + dx * d + dz * offset, z + dz * d - dx * offset, r);
        }
      }
    });
  }
  for (let i = 0; i < 460; i++) {
    const x = min.x - 155 + rand() * (max.x - min.x + 310),
      z = min.z - 155 + rand() * (max.z - min.z + 310);
    if (x > min.x && x < max.x && z > min.z && z < max.z && rand() < 0.66)
      continue;
    plant(x, z, 2.2 + rand() * 2.2);
  }
  batch(grove, new T.CylinderGeometry(0.66, 1, 1, 6), trunks);
  const leaves = new T.IcosahedronGeometry(1, 1);
  const v = leaves.attributes.position;
  const colors = [];
  for (let i = 0; i < v.count; i++) {
    const f = 0.8 + v.getY(i) * 0.38;
    colors.push(f, f, 0.96 * f);
  }
  leaves.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  batch(grove, new T.IcosahedronGeometry(1, 0), distant);
  batch(grove, leaves, crowns);
  if (crowns.length) grove.children.at(-1).material.vertexColors = true;
  parent.add(grove);
  return grove;
}
