// Run with node scripts/sculpt-shrine.mjs. Y up, +Z toward the gate.
// Modelled by eye from a single frontal photograph. Dimensions are illustrative.
import * as T from "../web/vendor/three/three.module.min.js";
import { readFileSync, writeFileSync } from "node:fs";

import { join, isAbsolute } from "node:path";
const out = join(import.meta.dirname, "../web/models/campus-v2");
const PI = Math.PI,
  tau = 2 * PI,
  { sin, cos, abs, pow, exp } = Math,
  sides = [-1, 1];
const green = 0x078466,
  deep = 0x035649,
  light = 0x219477,
  gold = 0xffcc62,
  pale = 0xffe69a,
  bronze = 0xb16a21,
  ruby = 0xc51b40,
  red = 0x921531,
  purple = 0x572ca3,
  silk = 0x352064,
  blue = 0x2350ae,
  ink = 0x121226,
  white = 0xfff7da;
const vec = a => new T.Vector3(...a);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const loc = (x, y, z) => new T.Matrix4().makeTranslation(x, y, z);
const materials = {
  "Jade enamel": [0.32, 0.13],
  "Gilt relief": [0.31, 0.34],
  "Silk and inlay": [0.54, 0.04],
  "Polished navy stone": [0.24, 0.11],
  Granite: [0.67, 0.02],
  "Brushed silver": [0.34, 0.35],
  "Flowers and leaves": [0.7, 0],
  Plaque: [0.6, 0.05],
};
const [skin, metal, cloth, navy, stone, silver, leaf, sign] =
  Object.keys(materials);
let high, layers, parent;
function put(g, c, mat, matrix) {
  if (matrix) g.applyMatrix4(matrix);
  if (parent) g.applyMatrix4(parent);
  if (!g.attributes.normal) g.computeVertexNormals();
  const { position: p, normal: n, uv } = g.attributes;
  const a = (layers[mat] ??= { pos: [], norm: [], rgb: [], idx: [], uv: [] });
  const first = a.pos.length / 3,
    col = new T.Color(c);
  for (let i = 0; i < p.count; i++) {
    a.pos.push(p.getX(i), p.getY(i), p.getZ(i));
    a.norm.push(n.getX(i), n.getY(i), n.getZ(i));
    a.rgb.push(col.r, col.g, col.b);
    if (mat === sign) a.uv.push(uv.getX(i), 1 - uv.getY(i));
    if (mat === stone || mat === navy) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      a.uv.push(
        x + (Math.abs(n.getX(i)) > 0.6 ? z : 0),
        Math.abs(n.getY(i)) > 0.6 ? z : y
      );
    }
  }
  if (g.index) for (const i of g.index.array) a.idx.push(first + i);
  else for (let i = 0; i < p.count; i++) a.idx.push(first + i);
  g.dispose();
}
function block(m, c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
  put(
    new T.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz),
    c,
    m,
    loc(x, y, z)
  );
}
function oval(m, c, x, y, z, a, b, d, rz = 0, ry = 0, rx = 0, n = 10) {
  n = high ? n : 6;
  const g = new T.SphereGeometry(1, n, Math.max(4, Math.ceil(n * 0.64)));
  put(g.scale(a, b, d).rotateX(rx).rotateZ(rz).rotateY(ry), c, m, loc(x, y, z));
}
function bead(c, p, r, m = metal) {
  oval(m, c, ...p, r, r, r, 0, 0, 0, 7);
}
function rod(m, c, a, b, r, r2 = r, n = 10) {
  const v = vec(b).sub(vec(a));
  const g = new T.CylinderGeometry(r2, r, v.length(), high ? n : 6);
  g.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())
  );
  put(g, c, m, loc(...lerp(a, b, 0.5)));
}
function line(
  m,
  c,
  points,
  r,
  n = 6,
  steps = points.length * 3,
  closed = false
) {
  const path = new T.CatmullRomCurve3(points.map(vec), closed);
  put(
    new T.TubeGeometry(
      path,
      high ? steps : points.length,
      r,
      high ? n : 4,
      closed
    ),
    c,
    m
  );
}
function loop(m, c, p, rx, rz, r) {
  const points = Array.from({ length: 12 }, (_, i) => [
    p[0] + rx * sin((tau * i) / 12),
    p[1],
    p[2] + rz * cos((tau * i) / 12),
  ]);
  line(m, c, points, r, 6, 36, true);
}
function lathe(m, c, x, z, profile, n = 28) {
  put(
    new T.LatheGeometry(
      profile.map(([y, r]) => new T.Vector2(r, y)),
      high ? n : 12
    ),
    c,
    m,
    loc(x, 0, z)
  );
}
// Continuous contours for facial planes, folded fabrics and anatomy.
function surface(m, c, cols, rows, fn, wrap = true) {
  const g = new T.BufferGeometry(),
    pos = [],
    idx = [],
    stride = cols + (wrap ? 0 : 1);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < stride; i++) {
      pos.push(...fn(i / cols, j / rows));
      if (j < rows && i < cols) {
        const a = j * stride + i,
          b = j * stride + ((i + 1) % stride);
        idx.push(a, b, a + stride, b, b + stride, a + stride);
      }
    }
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  put(g, c, m);
}
// Cross-sections: y, half-width, half-depth, x and z offsets.
function loft(m, c, sections, n = 22, k = 2, warp = null) {
  const last = sections.length - 1;
  surface(m, c, high ? n : 10, last * (high ? k : 1), (u, v) => {
    const t = v * last,
      i = Math.min(last - 1, Math.floor(t)),
      f = t - i;
    const [a, b, d, e] = [
      Math.max(i - 1, 0),
      i,
      i + 1,
      Math.min(i + 2, last),
    ].map(j => sections[j]);
    const [y, w, h, x = 0, z = 0] = b.map((val, l) => {
      const slope = (d[l] - a[l]) / 2,
        end = (e[l] - val) / 2;
      return (
        val +
        f *
          (slope +
            f *
              (3 * (d[l] - val) -
                2 * slope -
                end +
                f * (2 * (val - d[l]) + slope + end)))
      );
    });
    const p = [x + w * sin(tau * u), y, z + h * cos(tau * u)];
    return warp ? warp(p, tau * u, v) : p;
  });
}
// A radial setting in relief. The central enamel stands above the petals.
function flower(p, r, c = ruby, n = 8, angle = 0) {
  const [x, y, z] = p;
  if (high)
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n + angle;
      oval(
        metal,
        i % 2 ? gold : pale,
        x + sin(a) * r * 0.68,
        y + cos(a) * r * 0.68,
        z,
        r * 0.21,
        r * 0.43,
        r * 0.17,
        -a,
        0,
        0,
        7
      );
    }
  oval(metal, gold, x, y, z + r * 0.11, r * 0.58, r * 0.58, r * 0.27);
  oval(cloth, c, x, y, z + r * 0.3, r * 0.39, r * 0.39, r * 0.25);
}
function face() {
  const profile = [
    [2.084, 0.036, 0.056, 0, 0.043],
    [2.099, 0.077, 0.097, 0, 0.033],
    [2.14, 0.112, 0.122, 0, 0.016],
    [2.205, 0.143, 0.143, 0, 0.007],
    [2.263, 0.154, 0.147, 0, 0.002],
    [2.306, 0.152, 0.155, 0, 0],
    [2.35, 0.153, 0.153, 0, -0.003],
    [2.413, 0.144, 0.145, 0, -0.01],
    [2.49, 0.043, 0.06, 0, -0.014],
  ];
  const bell = (d, r) => exp(-((d / r) ** 2));
  loft(skin, green, profile, 76, 10, ([x, y, z], a) => {
    if (cos(a) > 0) {
      const q = abs(x);
      z +=
        bell(q - 0.082, 0.04) * bell(y - 2.213, 0.029) * 0.012 -
        bell(q - 0.066, 0.043) * bell(y - 2.267, 0.019) * 0.011 +
        bell(q - 0.066, 0.054) * bell(y - 2.294, 0.019) * 0.01 +
        bell(x, 0.023) * bell(y - 2.24, 0.058) * 0.035 +
        bell(x, 0.052) * bell(y - 2.16, 0.033) * 0.008 +
        bell(x, 0.044) * bell(y - 2.119, 0.019) * 0.012;
    }
    return [x, y, z];
  });
  oval(cloth, ink, 0, 2.316, -0.047, 0.164, 0.191, 0.146, 0, 0, 0, 26);
  if (!high) return;
  // Sockets, sweeping eyelids, arched brows, ears and temple ornaments.
  for (const s of sides) {
    const pts = arr => arr.map(([x, y, z]) => [s * x, y, z]);
    oval(
      skin,
      green,
      s * 0.151,
      2.228,
      -0.003,
      0.033,
      0.072,
      0.036,
      -s * 0.24,
      0,
      0,
      18
    );
    oval(skin, deep, s * 0.166, 2.24, 0.024, 0.015, 0.04, 0.009, -s * 0.23);
    line(
      skin,
      light,
      pts([
        [0.164, 2.215, 0.031],
        [0.172, 2.247, 0.029],
        [0.162, 2.274, 0.031],
        [0.144, 2.262, 0.038],
      ]),
      0.006
    );
    line(
      cloth,
      ink,
      pts([
        [0.017, 2.293, 0.158],
        [0.053, 2.303, 0.152],
        [0.084, 2.305, 0.135],
        [0.114, 2.3, 0.111],
        [0.133, 2.306, 0.09],
      ]),
      0.005,
      8,
      20
    );
    const lid = (t, open) => {
      const x = 0.023 + 0.088 * t,
        h = sin(t * PI);
      return [
        s * x,
        2.253 + 0.009 * t + open * h,
        0.151 - 0.044 * t * t - 0.005 * t + 0.006 * h,
      ];
    };
    surface(
      cloth,
      white,
      18,
      5,
      (u, v) => {
        const [x, y, z] = lid(s > 0 ? u : 1 - u, -0.008 + v * 0.021);
        return [x, y, z + 0.002 * sin(PI * v)];
      },
      false
    );
    for (const [o, c, r] of [
      [0.013, ink, 0.004],
      [-0.008, deep, 0.0024],
      [0.021, deep, 0.002],
    ]) {
      line(
        cloth,
        c,
        Array.from({ length: 11 }, (_, i) => lid(i / 10, o)),
        r
      );
    }
    oval(
      cloth,
      0x402218,
      s * 0.066,
      2.26,
      0.144,
      0.012,
      0.011,
      0.005,
      0,
      s * 0.44
    );
    oval(cloth, ink, s * 0.066, 2.259, 0.148, 0.007, 0.008, 0.003, 0, s * 0.44);
    bead(white, [s * 0.066 - 0.003, 2.263, 0.152], 0.002, cloth);
    oval(
      skin,
      green,
      s * 0.018,
      2.207,
      0.159,
      0.015,
      0.012,
      0.014,
      0,
      0,
      0,
      14
    );
    oval(skin, 0x06392f, s * 0.016, 2.201, 0.17, 0.005, 0.002, 0.003);
    line(
      metal,
      gold,
      pts([
        [0.148, 2.218, 0.041],
        [0.165, 2.26, 0.038],
        [0.193, 2.286, 0.025],
        [0.211, 2.349, 0.003],
      ]),
      0.012
    );
    oval(metal, gold, s * 0.181, 2.287, 0.034, 0.024, 0.067, 0.017, -s * 0.42);
    oval(cloth, ruby, s * 0.18, 2.29, 0.05, 0.011, 0.046, 0.009, -s * 0.42);
    flower([s * 0.161, 2.202, 0.049], 0.031, blue);
    oval(metal, gold, s * 0.163, 2.154, 0.048, 0.017, 0.034, 0.017);
    bead(ruby, [s * 0.163, 2.152, 0.062], 0.009, cloth);
    bead(pale, [s * 0.163, 2.119, 0.048], 0.009);
  }
  oval(skin, green, 0, 2.216, 0.168, 0.019, 0.019, 0.02, 0, 0, 0, 20);
  // The two curved edges meet at the corners of a slight smile.
  const lip = (u, v) => {
    const t = u * 2 - 1,
      k = 1 - t * t;
    return [
      t * 0.046,
      2.165 +
        0.006 * t * t +
        v *
          k *
          (v > 0
            ? 0.007 + 0.005 * exp(-(((abs(t) - 0.31) / 0.24) ** 2))
            : 0.01),
      0.159 - 0.012 * t * t + 0.004 * (1 - v * v) * k,
    ];
  };
  surface(cloth, 0x982032, 32, 5, lip, false);
  surface(cloth, 0xcd4441, 32, 5, (u, v) => lip(u, v - 1), false);
  line(
    cloth,
    0x53141d,
    Array.from({ length: 12 }, (_, i) => lip(i / 11, 0)),
    0.0017
  );
  oval(metal, pale, 0, 2.324, 0.155, 0.004, 0.008, 0.003);
}
function crown() {
  lathe(
    cloth,
    purple,
    0,
    -0.006,
    [
      [2.34, 0.16],
      [2.395, 0.172],
      [2.415, 0.151],
      [2.448, 0.121],
      [2.48, 0.104],
      [2.52, 0.084],
      [2.56, 0.064],
      [2.596, 0.033],
      [2.61, 0],
    ],
    40
  );
  for (const [y, r] of [
    [2.343, 0.16],
    [2.366, 0.168],
    [2.407, 0.163],
    [2.435, 0.139],
    [2.466, 0.116],
    [2.495, 0.1],
    [2.53, 0.082],
    [2.562, 0.062],
    [2.596, 0.039],
  ]) {
    loop(metal, gold, [0, y, -0.006], r, r, 0.008);
    if (high)
      for (let j = 0; j < Math.floor(138 * r); j++) {
        const a = (tau * j) / Math.floor(138 * r);
        bead(pale, [r * sin(a), y + 0.011, r * cos(a) - 0.006], 0.0066);
      }
  }
  for (let i = 0; i < (high ? 20 : 8); i++) {
    const a = (i * tau) / (high ? 20 : 8);
    oval(
      metal,
      gold,
      0.17 * sin(a),
      2.389,
      0.17 * cos(a) - 0.006,
      0.021,
      0.036,
      0.009,
      0,
      a
    );
    if (high)
      oval(
        cloth,
        i % 2 ? blue : ruby,
        0.178 * sin(a),
        2.389,
        0.178 * cos(a) - 0.006,
        0.009,
        0.017,
        0.006,
        0,
        a
      );
  }
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    line(
      metal,
      gold,
      [
        [0.155 * sin(a), 2.41, 0.155 * cos(a) - 0.006],
        [0.099 * sin(a), 2.5, 0.099 * cos(a) - 0.006],
        [0.038 * sin(a), 2.59, 0.038 * cos(a) - 0.006],
      ],
      0.006
    );
  }
  lathe(
    metal,
    gold,
    0,
    -0.006,
    [
      [2.59, 0.035],
      [2.611, 0.047],
      [2.64, 0.029],
      [2.655, 0.031],
      [2.707, 0],
    ],
    16
  );
  flower([0, 2.396, 0.188], 0.05, ruby, 10);
  oval(metal, gold, 0, 2.45, 0.153, 0.026, 0.05, 0.014);
  oval(cloth, blue, 0, 2.45, 0.166, 0.013, 0.028, 0.009);
  bead(pale, [0, 2.343, 0.17], 0.011);
}

// Rounded limbs with varying cross-sections, swept around the actual limb axes.
function limb(points, radii) {
  const path = new T.CatmullRomCurve3(points.map(vec)),
    count = high ? 24 : 8;
  const frames = path.computeFrenetFrames(count, false);
  surface(skin, green, high ? 22 : 9, count, (u, v) => {
    const i = Math.round(v * count),
      a = u * tau;
    const t = v * (radii.length - 1),
      j = Math.min(radii.length - 2, Math.floor(t));
    const r = T.MathUtils.lerp(radii[j], radii[j + 1], t - j);
    return path
      .getPointAt(v)
      .addScaledVector(frames.normals[i], r * sin(a))
      .addScaledVector(frames.binormals[i], r * cos(a))
      .toArray();
  });
}
function cuff(a, b, r) {
  rod(metal, bronze, a, b, r, r, 20);
  for (const t of [0, 0.32, 0.72, 1])
    rod(
      metal,
      t === 0.32 ? gold : pale,
      lerp(a, b, t - 0.08),
      lerp(a, b, t + 0.08),
      r + 0.003,
      r + 0.003,
      20
    );
  if (high)
    for (let i = 0; i < 10; i++) {
      const p = lerp(a, b, 0.5),
        t = (tau * i) / 10;
      bead(gold, [p[0] + sin(t) * r, p[1], p[2] + cos(t) * r], 0.008);
    }
}
function anatomy() {
  loft(
    skin,
    green,
    [
      [1.18, 0.254, 0.133],
      [1.26, 0.226, 0.157],
      [1.39, 0.198, 0.136],
      [1.51, 0.178, 0.125],
      [1.62, 0.202, 0.139],
      [1.73, 0.236, 0.151],
      [1.8, 0.268, 0.155],
      [1.885, 0.309, 0.162],
      [1.94, 0.333, 0.132],
      [1.992, 0.276, 0.116],
      [2.024, 0.163, 0.097],
      [2.055, 0.091, 0.093],
      [2.16, 0.085, 0.087],
    ],
    48,
    4,
    ([x, y, z], a) => {
      if (cos(a) > 0) {
        z +=
          exp(-(((abs(x) - 0.119) / 0.12) ** 2 + ((y - 1.86) / 0.071) ** 2)) *
          0.033;
        z +=
          exp(-(((abs(x) - 0.055) / 0.05) ** 2 + ((y - 1.66) / 0.12) ** 2)) *
          0.009;
      }
      return [x, y, z];
    }
  );
  for (const s of sides) {
    const x = s * 0.307,
      bent = s < 0;
    const shoulder = [x, 1.897, 0],
      elbow = bent ? [-0.446, 1.584, 0.055] : [0.365, 1.551, -0.028];
    const wrist = bent ? [-0.312, 1.784, 0.263] : [0.354, 1.225, 0.05];
    oval(skin, green, x, 1.887, 0, 0.113, 0.115, 0.119, 0, 0, 0, 22);
    limb(
      [shoulder, lerp(shoulder, elbow, 0.51), elbow],
      [0.105, 0.101, 0.094, 0.084, 0.089, 0.088, 0.076, 0.069]
    );
    oval(skin, green, ...elbow, 0.071, 0.07, 0.076, 0, 0, 0, 16);
    limb(
      [elbow, lerp(elbow, wrist, 0.55), wrist],
      [0.07, 0.078, 0.081, 0.074, 0.066, 0.057, 0.05, 0.046]
    );
    cuff(lerp(shoulder, elbow, 0.31), lerp(shoulder, elbow, 0.49), 0.108);
    const mid = lerp(shoulder, elbow, 0.4);
    flower([mid[0], mid[1], mid[2] + 0.108], 0.044, ruby);
    cuff(lerp(elbow, wrist, 0.79), lerp(elbow, wrist, 0.976), 0.06);
    if (!bent) {
      oval(
        skin,
        green,
        0.361,
        1.166,
        0.055,
        0.054,
        0.088,
        0.042,
        0.07,
        0,
        0,
        16
      );
      for (let i = 0; i < 4; i++) {
        const fx = 0.329 + i * 0.023;
        line(
          skin,
          green,
          [
            [fx, 1.152, 0.069],
            [fx + 0.006, 1.11, 0.08],
            [fx + 0.004, 1.064 + 0.009 * abs(i - 1), 0.07],
            [fx - 0.004, 1.059 + 0.009 * abs(i - 1), 0.052],
          ],
          0.012
        );
        if (high)
          oval(
            skin,
            light,
            fx + 0.003,
            1.076 + 0.009 * abs(i - 1),
            0.079,
            0.007,
            0.012,
            0.004
          );
      }
      line(
        skin,
        green,
        [
          [0.334, 1.19, 0.061],
          [0.311, 1.146, 0.084],
          [0.319, 1.122, 0.088],
        ],
        0.018
      );
      rod(
        silver,
        0xd1b581,
        [0.349, 1.11, 0.045],
        [0.358, 0.788, 0.074],
        0.0035
      );
      lathe(
        metal,
        gold,
        0.358,
        0.074,
        [
          [0.693, 0],
          [0.779, 0.03],
          [0.79, 0.023],
          [0.8, 0.008],
          [0.8, 0],
        ],
        12
      );
    } else {
      // Bent right hand with individual fingers wrapped around a graduated silver rule.
      const base = [-0.133, 0.827, 0.389],
        tip = [-0.399, 2.426, 0.256];
      const rule = t => lerp(base, tip, t);
      rod(silver, 0xf1eee2, base, tip, 0.014, 0.014, 12);
      for (const t of [0.01, 0.492, 0.695, 0.99]) {
        rod(metal, gold, rule(t - 0.01), rule(t + 0.01), 0.021);
      }
      if (high)
        for (let i = 1; i < 40; i++) {
          const p = rule(i / 40);
          rod(
            cloth,
            0x52566a,
            [p[0] - 0.012, p[1], p[2] + 0.011],
            [p[0] + (i % 5 === 0 ? 0.012 : 0), p[1], p[2] + 0.014],
            0.0018
          );
        }
      oval(
        skin,
        green,
        -0.312,
        1.823,
        0.285,
        0.064,
        0.087,
        0.063,
        -0.29,
        0,
        0,
        18
      );
      for (let i = 0; i < 4; i++) {
        const y = 1.78 + i * 0.03,
          x = -0.289 - i * 0.005;
        line(
          skin,
          green,
          [
            [x - 0.05, y, 0.303],
            [x - 0.035, y + 0.008, 0.343],
            [x + 0.005, y + 0.005, 0.355],
            [x + 0.027, y, 0.335],
            [x + 0.029, y, 0.306],
          ],
          0.017,
          8,
          13
        );
        if (high) oval(skin, light, x + 0.023, y, 0.342, 0.007, 0.01, 0.009);
      }
      line(
        skin,
        green,
        [
          [-0.27, 1.806, 0.273],
          [-0.247, 1.84, 0.311],
          [-0.263, 1.87, 0.351],
          [-0.301, 1.881, 0.355],
        ],
        0.021
      );
      oval(skin, light, -0.295, 1.888, 0.371, 0.014, 0.008, 0.004);
    }
    const dx = s * 0.139;
    loft(
      skin,
      green,
      [
        [0.058, 0.043, 0.048, dx, 0.002],
        [0.139, 0.045, 0.052, dx, 0],
        [0.212, 0.051, 0.054, dx, -0.003],
        [0.35, 0.07, 0.078, dx, -0.016],
        [0.506, 0.094, 0.099, dx, -0.017],
        [0.614, 0.093, 0.098, dx, 0.003],
        [0.77, 0.096, 0.107, dx, 0.012],
        [0.859, 0.112, 0.127, dx, 0],
      ],
      22,
      3
    );
    cuff([dx, 0.104, 0], [dx, 0.174, 0], 0.06);
    oval(
      skin,
      green,
      dx,
      0.059,
      0.045,
      0.069,
      0.055,
      0.129,
      0,
      s * 0.12,
      0,
      18
    );
    oval(
      skin,
      green,
      dx + s * 0.012,
      0.041,
      0.139,
      0.076,
      0.037,
      0.063,
      0,
      s * 0.12,
      0,
      16
    );
    if (high)
      for (let i = 0; i < 5; i++) {
        const x = dx + s * (-0.04 + i * 0.028),
          z = 0.195 - 0.009 * i;
        oval(skin, green, x, 0.03, z, 0.019 - 0.001 * i, 0.022, 0.036);
        oval(skin, light, x, 0.047, z + 0.014, 0.01, 0.004, 0.011);
      }
  }
}
function raiment() {
  for (const s of sides) {
    const x = 0.139 * s;
    // Wrapped song kben, with diagonal gold lattice and tiny inset stones.
    const fabric = (v, a, relief = 0) => {
      const f = 0.112 + 0.02 * v + 0.018 * sin(PI * v) + 0.003 * cos(a * 8);
      return [
        x + (f + relief) * sin(a),
        0.72 + v * 0.568 + 0.038 * s * sin(a) * (1 - v),
        (0.138 + 0.037 * v + 0.009 * sin(PI * v) + relief) * cos(a),
      ];
    };
    surface(cloth, 0x652044, high ? 50 : 14, high ? 14 : 5, (u, v) =>
      fabric(v, tau * u)
    );
    for (const t of [0.015, 0.061])
      line(
        metal,
        gold,
        Array.from({ length: 18 }, (_, i) => fabric(t, (i * tau) / 18, 0.005)),
        0.011,
        6,
        32,
        true
      );
    if (high)
      for (let k = 0; k < 9; k++) {
        for (const d of sides)
          line(
            metal,
            gold,
            Array.from({ length: 16 }, (_, j) =>
              fabric(j / 15, ((k + d * j * 0.3) * tau) / 9, 0.004)
            ),
            0.005,
            5,
            25
          );
        for (let j = 1; j < 9; j++)
          bead(
            pale,
            fabric(j / 9, ((k + (j % 2) / 2) * tau) / 9, 0.007),
            0.008
          );
      }
    // Hip flounces edged with gold, and inset violet channels.
    const fold = (a, v) => {
      const wave = 0.006 * cos(30 * a);
      return [
        (0.309 - 0.1 * v + wave) * sin(a),
        1.217 + 0.206 * v - 0.036 * abs(sin(a)) * (1 - v),
        (0.203 - 0.04 * v + wave) * cos(a),
      ];
    };
    if (s === 1)
      surface(cloth, purple, high ? 120 : 18, 6, (u, v) => fold(u * tau, v));
    if (s === 1) {
      for (let j = 0; j < 30; j++) {
        const a = (j * tau) / 30;
        line(metal, gold, [fold(a, 0), fold(a, 0.43), fold(a, 1)], 0.005, 5, 6);
      }
      for (const v of [0, 0.075])
        line(
          metal,
          pale,
          Array.from({ length: 30 }, (_, i) => fold((i * tau) / 30, v)),
          0.009,
          6,
          40,
          true
        );
    }
  }
  // Curved, flaring central panel, with a pleated fan at the hem.
  const bib = (u, v) => {
    const w = 0.064 + 0.048 * v + 0.052 * Math.max(0, v - 0.6);
    return [
      (2 * u - 1) * w + 0.026 * sin(PI * v),
      1.433 - 0.674 * v + 0.037 * abs(2 * u - 1) * v,
      0.173 + 0.076 * sin(v * PI * 0.72) + 0.007 * cos(8 * PI * u),
    ];
  };
  surface(cloth, blue, high ? 40 : 10, 18, (u, v) => bib(u, 1 - v), false);
  for (const u of [0, 0.086, 0.5, 0.914, 1])
    line(
      metal,
      gold,
      Array.from({ length: 10 }, (_, i) => bib(u, i / 9)),
      u === 0.5 ? 0.004 : 0.008
    );
  for (const v of [0.019, 0.533, 0.59, 0.914, 1])
    line(
      metal,
      gold,
      Array.from({ length: 13 }, (_, i) => bib(i / 12, v)),
      0.009
    );
  if (high)
    for (let i = 1; i < 10; i++) {
      const u = i / 10;
      line(
        metal,
        i % 2 ? gold : pale,
        [
          bib(0.5 + (u - 0.5) * 0.55, 0.59),
          bib(0.5 + (u - 0.5) * 0.8, 0.77),
          bib(u, 0.935),
        ],
        0.005
      );
    }
  for (let i = 0; i < 4; i++) {
    const p = bib(0.5, 0.12 + 0.11 * i);
    p[2] += 0.009;
    flower(p, 0.029, i % 2 ? ruby : blue, 6);
  }
  loft(
    metal,
    gold,
    [
      [1.389, 0.227, 0.169],
      [1.41, 0.233, 0.171],
      [1.44, 0.221, 0.161],
      [1.474, 0.203, 0.148],
    ],
    38
  );
  for (const [y, r, d] of [
    [1.395, 0.23, 0.176],
    [1.457, 0.216, 0.16],
    [1.473, 0.21, 0.153],
  ])
    loop(metal, pale, [0, y, 0], r, d, 0.009);
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    oval(
      cloth,
      i % 2 ? red : ruby,
      0.23 * sin(a),
      1.43,
      0.173 * cos(a),
      0.019,
      0.019,
      0.008,
      0,
      a,
      0,
      8
    );
  }
  flower([0, 1.436, 0.197], 0.069, ruby, 12);
  // Ceremonial thread, layered collar and gold pendant.
  for (const [y, r] of [
    [2.029, 0.123],
    [2.04, 0.114],
    [2.049, 0.103],
  ]) {
    loop(metal, gold, [0, y, 0], r, 0.098, 0.0055);
  }
  const thread = [
    [-0.234, 1.994, 0.078],
    [-0.179, 1.912, 0.159],
    [-0.081, 1.794, 0.177],
    [0.013, 1.65, 0.15],
    [0.112, 1.488, 0.115],
    [0.128, 1.446, 0.143],
  ];
  line(cloth, red, thread, 0.018);
  line(
    metal,
    gold,
    thread.map(([x, y, z]) => [x + 0.006, y, z + 0.016]),
    0.003
  );
  for (const s of sides) {
    const path = [
      [0.096, 2.032, 0.059],
      [0.155, 2.007, 0.089],
      [0.213, 1.978, 0.117],
      [0.151, 1.942, 0.159],
      [0.082, 1.899, 0.191],
      [0, 1.84, 0.196],
    ].map(([x, y, z]) => [s * x, y, z]);
    line(metal, gold, path, 0.019);
    if (high) {
      const curve = new T.CatmullRomCurve3(path.map(vec));
      for (let k = 1; k < 15; k++) {
        const p = curve.getPointAt(k / 15);
        p.z += 0.015;
        if (k % 3 === 0) flower(p.toArray(), 0.029, k % 2 ? ruby : blue, 6);
        else bead(pale, p.toArray(), 0.011);
      }
    }
  }
  flower([0, 1.831, 0.217], 0.061, ruby, 10);
  oval(metal, gold, 0, 1.76, 0.196, 0.018, 0.039, 0.017);
  bead(ruby, [0, 1.755, 0.212], 0.012, cloth);
}

const granite = 0xacabb4,
  ash = 0x646674,
  marble = 0xeeeae4,
  slate = 0x142440,
  steel = 0x9ea4ac;
function shrine() {
  // Low oval landing and six dressed risers. Front edge is +Z.
  for (const [h, r, c] of [
    [0.07, 1, granite],
    [0.14, 0.98, marble],
  ]) {
    put(
      new T.CylinderGeometry(1, 1, 0.07, high ? 80 : 38).scale(
        4.4 * r,
        1,
        3.25 * r
      ),
      c,
      stone,
      loc(0, h - 0.035, 0)
    );
  }
  block(stone, granite, 0, 0.635, -0.34, 5.68, 0.99, 3.56);
  block(stone, ash, 0, 1.116, -0.34, 5.82, 0.09, 3.68);
  block(stone, 0xe3dde0, 0, 1.18, -0.34, 5.88, 0.06, 3.74);
  for (let i = 0; i < 6; i++) {
    const h = 0.14 + ((i + 1) * 1.07) / 6,
      z = 2.93 - i * 0.263;
    block(stone, granite, 0, (h + 0.14) / 2, z - 0.14, 2.46, h - 0.14, 0.28);
    block(stone, 0xe4dde0, 0, h - 0.016, z - 0.113, 2.49, 0.032, 0.304);
  }
  for (const s of sides) {
    block(stone, ash, s * 1.256, 0.612, 2.166, 0.073, 0.12, 1.94, 0, 0.58);
    for (const [y, w, h] of [
      [0.24, 5.78, 0.13],
      [0.95, 5.76, 0.04],
    ]) {
      block(stone, 0xdedee3, 0, y, -0.34, w, h, 3.59);
    }
  }
  // Chamfered gable screen. Keep paired gold reveals concentric at every corner.
  const gable = new T.Shape();
  gable.moveTo(-1.87, 1.21);
  gable.lineTo(-2.48, 4.96);
  gable.lineTo(0, 6.89);
  gable.lineTo(2.48, 4.96);
  gable.lineTo(1.87, 1.21);
  gable.closePath();
  put(
    new T.ExtrudeGeometry(gable, {
      depth: 0.31,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.035,
      bevelSegments: 2,
    }),
    slate,
    navy,
    loc(0, 0, -1.47)
  );
  for (const s of sides) {
    const edge = (coords, r, z, c) => {
      const p = coords.map(([x, y]) => [s * x, y, z]);
      for (let i = 1; i < p.length; i++) rod(metal, c, p[i - 1], p[i], r, r, 8);
      for (const q of p) bead(c, q, r);
    };
    edge(
      [
        [0, 6.91],
        [2.48, 4.96],
        [1.87, 1.26],
      ],
      0.096,
      -1.24,
      gold
    );
    edge(
      [
        [0, 6.8],
        [2.391, 4.92],
        [1.8, 1.26],
      ],
      0.039,
      -1.115,
      bronze
    );
    edge(
      [
        [0, 6.75],
        [2.354, 4.91],
        [1.763, 1.26],
      ],
      0.021,
      -1.105,
      pale
    );
    for (const t of [0, 0.077]) {
      edge(
        [
          [0, 6.466 - t],
          [0.94 - t, 5.73 - 0.028 * t],
          [0.94 - t, 5.12 - t],
          [1.66 - t * 0.4, 5.12 - t],
          [2.14 - t, 4.741 - 0.45 * t],
          [1.59 - t, 1.335],
        ],
        0.012,
        -1.107,
        gold
      );
    }
  }
  // The white altar is stepped inwards behind the offerings.
  for (const [y, w, h, d, c] of [
    [1.27, 2.58, 0.12, 1.39, granite],
    [1.371, 2.31, 0.09, 1.25, marble],
    [1.57, 2.09, 0.321, 1.113, 0xe0dede],
    [1.739, 2.18, 0.05, 1.18, marble],
    [1.797, 2.29, 0.066, 1.23, marble],
    [1.86, 2.38, 0.07, 1.26, marble],
    [1.918, 2.48, 0.084, 1.3, 0xfffdfa],
  ]) {
    block(stone, c, 0, y, -0.375, w, h, d);
  }
  // Brass-framed tablet. Only the name is transcribed.
  block(metal, bronze, 0, 1.476, 1.395, 1.75, 0.48, 0.08, 0, -0.12);
  put(
    new T.PlaneGeometry(1.71, 0.438).rotateX(-0.12),
    0xffffff,
    sign,
    loc(0, 1.482, 1.437)
  );
  for (const s of sides) {
    block(metal, gold, 0.73 * s, 1.232, 1.374, 0.113, 0.045, 0.23);
    lantern(1.092 * s, 0.681);
    railing(2.115 * s);
    planter(1.68 * s, 2.026);
  }
  bouquet(0, 0.507);
  if (high)
    for (let i = -5; i <= 5; i++) {
      const x = i * 0.092 - 0.526;
      rod(metal, 0xadaa52, [x, 1.226, 0.843], [x, 1.433, 0.843], 0.036);
      rod(
        leaf,
        0x71cc87,
        [x, 1.435, 0.843],
        [x, 1.79 + 0.08 * cos(i), 0.843],
        0.018
      );
    }
}
function lantern(x, z) {
  const c = 0x777781;
  lathe(
    silver,
    c,
    x,
    z,
    [
      [1.21, 0.198],
      [1.268, 0.192],
      [1.3, 0.123],
      [1.374, 0.12],
      [1.44, 0.068],
      [1.86, 0.059],
      [1.91, 0.112],
      [1.933, 0.16],
      [2.024, 0.209],
      [2.064, 0.213],
      [2.106, 0.177],
    ],
    8
  );
  lathe(
    silver,
    0x524744,
    x,
    z,
    [
      [2.065, 0.179],
      [2.56, 0.179],
    ],
    8
  );
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8,
      px = x + 0.18 * sin(a),
      pz = z + 0.18 * cos(a);
    rod(silver, steel, [px, 2.064, pz], [px, 2.502, pz], 0.015);
    if (high)
      oval(
        cloth,
        0xf3c67b,
        x + 0.169 * sin(a + 0.393),
        2.295,
        z + 0.169 * cos(a + 0.393),
        0.041,
        0.118,
        0.01,
        0,
        a + 0.393
      );
  }
  for (const [y, r] of [
    [2.51, 0.301],
    [2.7, 0.186],
  ]) {
    lathe(
      silver,
      c,
      x,
      z,
      [
        [y - 0.028, r],
        [y, r],
        [y + 0.073, r * 0.48],
        [y + 0.095, r * 0.3],
        [y + 0.147, r * 0.3],
        [y + 0.156, 0],
      ],
      8
    );
    loop(silver, steel, [x, y, z], r, r, 0.014);
  }
  oval(silver, steel, x, 2.879, z, 0.053, 0.084, 0.053);
  bead(gold, [x, 2.967, z], 0.02);
}
function railing(x) {
  for (const z of [-0.417, 1.224]) {
    lathe(
      metal,
      gold,
      x,
      z,
      [
        [1.21, 0.11],
        [1.292, 0.11],
        [1.333, 0.063],
        [2.74, 0.05],
        [2.756, 0.085],
        [2.79, 0.09],
        [2.846, 0.045],
        [2.881, 0.077],
        [2.925, 0.063],
        [3.017, 0],
      ],
      14
    );
  }
  for (const y of [1.35, 2.739])
    rod(metal, gold, [x, y, -0.432], [x, y, 1.26], 0.032);
  const a = new T.CatmullRomCurve3(
    [
      [x, 0.0 + 2.762, -0.321],
      [x * 0.981, 1.965, -0.14],
      [x * 0.966, 1.59, 0.394],
      [x * 0.988, 1.993, 0.925],
      [x, 2.78, 1.15],
    ].map(vec)
  );
  put(new T.TubeGeometry(a, 36, 0.07, 8), 0xef7210, leaf);
  if (high)
    for (let i = 0; i <= 44; i++) {
      const p = a.getPointAt(i / 44);
      bead(i % 2 ? 0xff8f0c : 0xffb417, p.toArray(), 0.083, leaf);
      bead(
        0xf7810d,
        [p.x + 0.05 * sin(i * 1.62), p.y + 0.04 * cos(i), p.z + 0.026],
        0.054,
        leaf
      );
    }
  for (const z of [-0.33, 1.093]) {
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6;
      bead(
        i % 2 ? 0xffb514 : 0xff8510,
        [x + 0.085 * cos(a), 2.78 + 0.065 * sin(a), z + 0.046 * sin(a)],
        0.098,
        leaf
      );
    }
  }
}
function planter(x, z) {
  lathe(
    cloth,
    0x763b36,
    x,
    z,
    [
      [0.14, 0.197],
      [0.196, 0.239],
      [0.212, 0.22],
      [0.674, 0.323],
      [0.743, 0.337],
      [0.763, 0],
    ],
    16
  );
  for (const [y, r] of [
    [0.19, 0.23],
    [0.7, 0.33],
  ])
    loop(metal, bronze, [x, y, z], r, r, 0.013);
  if (high) flower([x, 0.46, z + 0.284], 0.105, bronze, 6);
  oval(leaf, 0x488631, x, 0.928, z, 0.43, 0.461, 0.43);
  if (high)
    for (let i = 0; i < 94; i++) {
      const t = i / 93,
        dy = t * 1.55 - 0.56,
        r = 0.394 * Math.sqrt(1 - dy * dy);
      bead(
        [0x366821, 0x508832, 0x7fa531, 0x9fbe43][
          Math.floor(t * 2 + (i % 2) + 0.65)
        ],
        [x + r * sin(i * 2.4), 0.928 + 0.43 * dy, z + r * cos(i * 2.4)],
        0.071 + 0.021 * cos(i * 79),
        leaf
      );
    }
}
function bouquet(x, z) {
  lathe(
    silver,
    0xc2b699,
    x,
    z,
    [
      [1.21, 0.103],
      [1.248, 0.109],
      [1.27, 0.061],
      [1.58, 0.082],
      [1.705, 0.138],
      [1.747, 0.151],
      [1.749, 0],
    ],
    18
  );
  for (const [y, r] of [
    [1.25, 0.102],
    [1.581, 0.085],
    [1.74, 0.15],
  ])
    loop(metal, gold, [x, y, z], r, r, 0.012);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      r = 0.17 * Math.sqrt(i / 9),
      p = [
        x + r * cos(a),
        2.115 - 0.25 * r + 0.04 * cos(i * 7),
        z + r * sin(a),
      ];
    rod(leaf, 0x457335, [x, 1.63, z], p, 0.009);
    oval(
      leaf,
      0x327733,
      x + r * cos(a),
      1.886 + 0.064 * sin(i),
      z + r * sin(a),
      0.046,
      0.111,
      0.033,
      -cos(a) * 0.83
    );
    bead(0xc20c20, p, 0.069, leaf);
    if (high)
      for (let j = 0; j < 6; j++)
        oval(
          leaf,
          j % 2 ? 0xe81621 : 0xff353e,
          p[0] + 0.048 * cos(j * 1.047),
          p[1] + 0.017,
          p[2] + 0.048 * sin(j * 1.047),
          0.025,
          0.05,
          0.037,
          0,
          -j * 1.047
        );
  }
}

// Flat indexed glTF matching the kiosk's narrow GLB reader. One draw per finish.
function exportGlb(path) {
  const doc = {
    asset: { version: "2.0", generator: "Nong Platoo | Samut Songkhram" },
    scene: 0,
    scenes: [{ nodes: [] }],
    meshes: [],
    nodes: [],
    materials: [],
    textures: [],
    images: [],
    buffers: [],
    bufferViews: [],
    accessors: [],
  };
  const parts = [];
  let offset = 0,
    triangles = 0;
  const bounds = new T.Box3();
  function add(bytes) {
    const id =
      doc.bufferViews.push({
        buffer: 0,
        byteOffset: offset,
        byteLength: bytes.length,
      }) - 1;
    const pad = (4 - (bytes.length % 4)) % 4;
    parts.push(bytes, Buffer.alloc(pad));
    offset += bytes.length + pad;
    return id;
  }
  function accessor(data, type, index = false) {
    const code = index
      ? Math.max(...data.slice(-60)) >= 65535 || data.some(x => x > 65535)
        ? 5125
        : 5123
      : 5126;
    const ArrayType =
      code === 5126 ? Float32Array : code === 5125 ? Uint32Array : Uint16Array;
    const bytes = Buffer.from(new ArrayType(data).buffer);
    const count = data.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    if (data.some(x => !Number.isFinite(x)) || !Number.isInteger(count))
      throw Error("Bad geometry");
    return (
      doc.accessors.push({
        bufferView: add(bytes),
        componentType: code,
        count,
        type,
      }) - 1
    );
  }
  for (const [m, a] of Object.entries(layers)) {
    const i = doc.meshes.length,
      [roughnessFactor, metallicFactor] = materials[m];
    const pbr = { roughnessFactor, metallicFactor };
    const attributes = {
      POSITION: accessor(a.pos, "VEC3"),
      NORMAL: accessor(a.norm, "VEC3"),
      COLOR_0: accessor(a.rgb, "VEC3"),
    };
    const box = new T.Box3().setFromArray(new Float32Array(a.pos));
    bounds.union(box);
    Object.assign(doc.accessors[attributes.POSITION], {
      min: box.min.toArray(),
      max: box.max.toArray(),
    });
    if (a.uv.length) {
      attributes.TEXCOORD_0 = accessor(a.uv, "VEC2");
      const texture = m === sign ? "name" : m === stone ? "granite" : "tile";
      const bytes = readFileSync(
        join(import.meta.dirname, "data/shrine-" + texture + ".png")
      );
      const source =
        doc.images.push({ mimeType: "image/png", bufferView: add(bytes) }) - 1;
      pbr.baseColorTexture = { index: doc.textures.push({ source }) - 1 };
    }
    doc.materials.push({
      name: m,
      doubleSided: true,
      pbrMetallicRoughness: pbr,
    });
    doc.meshes.push({
      name: m,
      primitives: [
        { attributes, indices: accessor(a.idx, "SCALAR", true), material: i },
      ],
    });
    doc.nodes.push({
      name: m,
      mesh: i,
      ...(isAbsolute(path) ? { translation: [0, -1.96, 0.33] } : {}),
    });
    doc.scenes[0].nodes.push(i);
    triangles += a.idx.length / 3;
  }
  doc.buffers.push({ byteLength: offset });
  const json = Buffer.from(JSON.stringify(doc)),
    size = json.length + ((4 - (json.length % 4)) % 4);
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + size + offset, 8);
  header.writeUInt32LE(size, 12);
  header.write("JSON", 16);
  bin.writeUInt32LE(offset);
  bin.write("BIN", 4);
  const file = Buffer.concat([
    header,
    json,
    Buffer.alloc(size - json.length, 32),
    bin,
    ...parts,
  ]);
  writeFileSync(isAbsolute(path) ? path : join(out, path), file);
  console.log(path, triangles, file.length);
  const round = v => v.toArray().map(x => +x.toFixed(4));
  return {
    triangles,
    bytes: file.length,
    actual_exported_bounds_m: {
      min: round(bounds.min),
      max: round(bounds.max),
    },
    mesh_groups: doc.meshes.length,
  };
}
const file = join(out, "manifest.json"),
  raw = readFileSync(file, "utf8"),
  manifest = JSON.parse(raw);
const entry = manifest.find(m => m.id === "campus-landmark");
for (high of [false, true]) {
  layers = {};
  parent = loc(0, 1.96, -0.33).scale(new T.Vector3(1.27, 1.27, 1.27));
  anatomy();
  raiment();
  face();
  crown();
  parent = null;
  if (high && process.argv[2]) exportGlb(join(process.cwd(), process.argv[2]));
  shrine();
  const name = high ? "campus-landmark-detail.glb" : "campus-landmark.glb";
  const info = exportGlb(name);
  if (high) entry.detail = { file: name, ...info };
  else
    Object.assign(entry, info, {
      name: "พระวิษณุกรรม",
      dimensions_nominal_m: [8.8, 6.5, 6.99],
      note: "Sculpted from the frontal photograph. Estimated side and rear details. +Z faces the gate.",
    });
}
writeFileSync(
  file,
  raw.replace(
    /  \{\r?\n    "id": "campus-landmark",[\s\S]*?\n  \},/,
    JSON.stringify(entry, null, 2).replace(/^/gm, "  ") + ","
  )
);
