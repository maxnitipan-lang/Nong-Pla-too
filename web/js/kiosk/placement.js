import { building3dStyle } from "/shared/building3dStyles.js";
import {
  bankPlot,
  cafeRestroomRing,
  grid,
  campusOrigin,
  campusRoads,
} from "./facilities.js";
import {
  FOOTBALL_FIELD,
  COURTYARD,
  COURTYARD_LINKS,
} from "/shared/campusAreas.js";
export let FOOTPRINTS = { buildings: [], roads: [] };

// Approximate campus outline on the same metre grid as the buildings. The two
// breaks line up with the main drive and the service drive beside the gym.
export function campusBoundary(project) {
  const origin = project(...campusOrigin());
  const line = points =>
    points.map(([u, v]) => grid(u, v).map((value, i) => value + origin[i]));
  const front = line([
    [-141.9, -110],
    [-127, -113.6],
    [-119, -116.7],
    [-110, -123.2],
    [-64, -136.95],
    [-6, -153.05],
    [6.8, -156.4],
  ]);
  const perimeter = line([
    [16.45, -158.95],
    [72, -172.5],
    [80, -170.5],
    [89, -148.5],
    [113, -77],
    [119, -31],
    [141, 55],
    [141, 108],
    [65.7, 127.2],
    [-19, 147.7],
    [-28.6, 144.7],
    [-106.7, -11.8],
    [-151.1, -105.9],
  ]);
  return {
    outline: [...front, ...perimeter],
    runs: [front, perimeter],
    gates: [
      [front.at(-1), perimeter[0]],
      [perimeter.at(-1), front[0]],
    ],
  };
}
// Draw pedestrian links from the same coordinates used by the directions.
export function withWalkways(foot, graph) {
  const nodes = new Map(graph.nodes.map(n => [n.id, [n.lat, n.lng]]));
  const walks = graph.edges
    .filter(e => e.kind === "walkway" && nodes.has(e.a) && nodes.has(e.b))
    .map(({ a, b }) => ({
      kind: "walkway",
      width: 2.55,
      path: [nodes.get(a), nodes.get(b)],
    }));
  return { ...foot, roads: [...foot.roads, ...walks] };
}
export function setFootprints(data) {
  const source = data ?? { buildings: [], roads: [] };
  if (!source.buildings.some(b => b.osmId === 830679886 && b.kind === "roof")) {
    FOOTPRINTS = source;
    return;
  }
  // Replace the two adjoining unclaimed slabs with a continuous paved court.
  FOOTPRINTS = {
    buildings: source.buildings
      .filter(b => !(b.osmId === 830679887 && b.kind === "roof"))
      .map(b =>
        b.osmId === 830679886 && b.kind === "roof"
          ? { ...b, ring: COURTYARD }
          : b
      ),
    roads: [...campusRoads(source.roads), ...COURTYARD_LINKS],
  };
}

/** Storey height used to turn `floors` into metres. */
export const FLOOR_M = 3.6;
// Until support geometry is available, show unclaimed roof outlines as
// ground slabs. Keep them above the lawn (0.12 m) and below paving (0.16 m).
const SLAB_TOP_M = 0.15;
/** A pin this close to a footprint (but not inside it) still claims it. */
const MATCH_M = 12;
/** Box used for a building with no OSM footprint near its pin. */
const FALLBACK_SIZE = [18, 12];

export function makeProjector(origin) {
  const mPerLat = 110_574;
  const mPerLng = 111_320 * Math.cos((origin.lat * Math.PI) / 180);
  return (lat, lng) => [
    (lng - origin.lng) * mPerLng,
    -(lat - origin.lat) * mPerLat,
  ];
}

export function pointInPolygon([x, z], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
      inside = !inside;
  }
  return inside;
}

function distToSegment([px, pz], [ax, az], [bx, bz]) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function distToPolygon(p, poly) {
  if (pointInPolygon(p, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++)
    best = Math.min(
      best,
      distToSegment(p, poly[i], poly[(i + 1) % poly.length])
    );
  return best;
}

function polygonCentroid(poly) {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const f = x0 * z1 - x1 * z0;
    a += f;
    cx += (x0 + x1) * f;
    cz += (z0 + z1) * f;
  }
  if (Math.abs(a) < 1e-6) {
    const n = poly.length || 1;
    return [
      poly.reduce((s, p) => s + p[0], 0) / n,
      poly.reduce((s, p) => s + p[1], 0) / n,
    ];
  }
  return [cx / (3 * a), cz / (3 * a)];
}

/** Flat prism from a ground polygon (x/z metres), from y=base to y=base+height. Group 0 = roof/floor, group 1 = walls. */
export function orientedBox(poly) {
  let best = null;
  let bestArea = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-6) continue;
    const u = [(x1 - x0) / len, (z1 - z0) / len];
    const v = [-u[1], u[0]];
    let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of poly) {
      const pu = x * u[0] + z * u[1];
      const pv = x * v[0] + z * v[1];
      minU = Math.min(minU, pu);
      maxU = Math.max(maxU, pu);
      minV = Math.min(minV, pv);
      maxV = Math.max(maxV, pv);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < bestArea) {
      bestArea = area;
      const cu = (minU + maxU) / 2;
      const cv = (minV + maxV) / 2;
      const c = [cu * u[0] + cv * v[0], cu * u[1] + cv * v[1]];
      const a = (maxU - minU) / 2;
      const b = (maxV - minV) / 2;
      best =
        a >= b ? { c, u, v, a, b } : { c, u: v, v: [-u[0], -u[1]], a: b, b: a };
    }
  }
  return best ?? { c: poly[0] ?? [0, 0], u: [1, 0], v: [0, 1], a: 1, b: 1 };
}

/** Rotated rectangle polygon (length 2a along u, width 2b along v). */
function boxPoly({ c, u, v, a, b }) {
  return [
    [-a, -b],
    [a, -b],
    [a, b],
    [-a, b],
  ].map(([x, z]) => [c[0] + u[0] * x + v[0] * z, c[1] + u[1] * x + v[1] * z]);
}

function roofRiseFor(style, poly) {
  if (!style || !style.roofType || style.roofType === "flat") return 0;
  if (style.roofRise != null) return style.roofRise;
  const { b } = orientedBox(poly);
  return style.roofType === "gable"
    ? Math.min(b * 0.45, 4.5)
    : Math.min(b * 0.55, 7);
}

// The five old roof strips cover the parking lot behind the gate. Use one
// contiguous apron with drive aisles and three rows of covered bays instead.
function parkingLot(project, building) {
  const [x, z] = project(13.4211403, 100.0100529);
  const angle = Math.atan2(0.484, 0.875);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const pointOnLot = ([u, v]) => [x + c * u + s * v, z - s * u + c * v];
  const poly = [
    [1, 13],
    [10, 9],
    [52, 9],
    [53, 20],
    [45, 34],
    [38, 45],
    [8, 37],
    [11.4, 22.9],
    [3, 20.6],
    [-1, 20.6],
  ].map(pointOnLot);
  const rows = [
    { x: 12, z: 12.6, angle: 0, count: 14, covered: 10, front: 1 },
    { x: 14, z: 26.5, angle: 0, count: 10, covered: 8, front: -1 },
    { x: 11, z: 34.4, angle: 0.255, count: 10, covered: 7, front: -1 },
  ];
  const pitch = 2.76;
  for (const row of rows) {
    const a = Math.cos(row.angle),
      b = Math.sin(row.angle);
    row.outline = [
      [0, -2.6],
      [row.covered * pitch, -2.6],
      [row.covered * pitch, 2.6],
      [0, 2.6],
    ].map(([l, d]) =>
      pointOnLot([row.x + l * a - d * b, row.z + l * b + d * a])
    );
  }
  const [px, pz] = project(
    Number(building.latitude),
    Number(building.longitude)
  );
  return {
    ids: [building.id],
    poly,
    height: FLOOR_M + 0.8,
    roofRise: 0,
    roofOnly: false,
    parking: { x, z, angle, rows, pitch, slabHeight: 0.17 },
    accent: building.accent,
    style: null,
    anchor: point(px, 4.6, pz),
  };
}

// Model envelopes measured in metres on the campus grid. The imported outlines
// include awnings and some road surface. Keep the displayed buildings inside
// the kerbs without moving any surveyed pin or walking-network coordinate.
// Columns: west, east, north, south. Only apply to the matching campus plots.
const plots = {
  // Shared hall. The east and west paths end just outside the doorways.
  canteen: [28.4, 61.5, 37.5, 78],
  "machine-shop": [81.4, 100.6, -60.5, -13.95],
  "building-10": [71.85, 107, -4.4, 20],
  "ivec-central-5": [23, 40.5, -4.6, 19.5],
  "ict-building": [73.2, 121.2, 39.35, 67.35],
  "wc-food": [73.1, 87.1, 102, 110.9],
  "home-economics": [28.5, 60.8, 95.5, 109],
  "fix-it-center": [-14, -5, -147.8, -134.3],
  "school-bank": bankPlot,
  "supplies-dept": [26, 32, 111.7, 123.5],
  "student-development": [-20.3, 20, 111, 126],
};
function fitPlot(id, poly, origin) {
  const limits = plots[id];
  if (!limits) return poly;
  const [west, east, north, south] = limits;
  const at = (u, v) => grid(u, v).map((value, i) => value + origin[i]);
  const c = at((west + east) / 2, (north + south) / 2);
  const old = polygonCentroid(poly);
  if (Math.hypot(c[0] - old[0], c[1] - old[1]) > 10) return poly;
  return [at(west, north), at(east, north), at(east, south), at(west, south)];
}

export function placeBuildings(buildings, project, styleOf = building3dStyle) {
  const origin = project(...campusOrigin());
  const courtyard = buildings.find(b => b.id === "parking-10");
  const parking = buildings.find(b => b.id === "parking-1");
  const isStrip = f =>
    f.kind === "roof" && f.osmId >= 830679891 && f.osmId <= 830679895;
  const lot =
    parking && FOOTPRINTS.buildings.some(isStrip)
      ? parkingLot(project, parking)
      : null;
  const shapes = FOOTPRINTS.buildings
    .filter(f => !lot || !isStrip(f))
    .map(f => ({
      f,
      poly: (f.osmId === 830665352 && buildings.some(b => b.id === "wc-cafe")
        ? cafeRestroomRing()
        : f.ring
      ).map(([lat, lng]) => project(lat, lng)),
    }));
  const claimed = new Map();
  const loose = [];

  for (const b of buildings) {
    if (b === courtyard) continue;
    if (lot && b.id === "parking-1") continue;
    const lat = Number(b.latitude);
    const lng = Number(b.longitude);
    if (
      !b.latitude ||
      !b.longitude ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    )
      continue;
    const p = project(lat, lng);
    // A building with its own size in the style isn't in OSM — always draw its box.
    if (styleOf(b.id).size) {
      loose.push({ b, p });
      continue;
    }
    let best = -1;
    let bestD = MATCH_M;
    shapes.forEach((s, i) => {
      if (s.f.kind === "roof") return; // a shelter roof is never "the building"
      const d = distToPolygon(p, s.poly);
      // Prefer an unclaimed footprint when two are about as close.
      const penalty = claimed.has(i) && d > 0 ? 6 : 0;
      if (d + penalty < bestD) {
        bestD = d + penalty;
        best = i;
      }
    });
    if (best >= 0 && b.id === "personnel-registration") {
      // Shift the facade toward the roundabout, keeping the original GPS fix.
      shapes[best].poly = shapes[best].poly.map(([x, z]) => [
        x - 0.38,
        z - 1.35,
      ]);
    }
    if (best >= 0) claimed.set(best, [...(claimed.get(best) ?? []), b]);
    else loose.push({ b, p });
  }

  // The cafe occupies the end of Building 1 nearest its own pin. Partition
  // only the shared footprint, leaving independently surveyed outlines alone.
  for (const [i, owners] of claimed) {
    const cafe = owners.find(b => b.id === "plernfae-cafe");
    const block = owners.find(b => b.id === "building-1");
    if (!cafe || !block || owners.length !== 2) continue;
    const s = shapes[i],
      box = orientedBox(s.poly);
    const { c, u, v, a, b } = box;
    if (a < 16 || b < 4) continue;
    const pin = project(+cafe.latitude, +cafe.longitude);
    const side = (pin[0] - c[0]) * u[0] + (pin[1] - c[1]) * u[1] > 0 ? 1 : -1;
    const offset = (along, across = 0) =>
      c.map((n, k) => n + side * along * u[k] + across * v[k]);
    // The cafe backs onto the end wall. Fit its facade across the block
    // and retain the exported model's width-to-depth ratio.
    const half = Math.min((b * 11.905) / 19.01, a * 0.4);
    s.poly = boxPoly({ ...box, c: offset(-half), a: a - half });
    claimed.set(i, [block]);
    claimed.set(shapes.length, [cafe]);
    shapes.push({
      f: s.f,
      poly: boxPoly({ u, v, c: offset(a - half), a: half, b }),
    });
    break;
  }

  const wallHeight = owners => {
    const style = styleOf(owners[0].id);
    if (style.height) return style.height;
    const floors =
      style.floors ?? Math.max(...owners.map(o => Math.max(1, o.floors || 1)));
    return floors * FLOOR_M + 0.8;
  };

  const placed = lot ? [lot] : [];
  const context = [];
  const angles = [];
  shapes.forEach((s, i) => {
    const owners = claimed.get(i);
    const roofOnly = s.f.kind === "roof";
    const sharedHall =
      owners?.some(o => o.id === "canteen") &&
      owners.some(o => o.id === "auditorium");
    if (sharedHall) s.poly = fitPlot("canteen", s.poly, origin);
    else if (owners?.length === 1)
      s.poly = fitPlot(owners[0].id, s.poly, origin);
    const c = polygonCentroid(s.poly);
    if (courtyard && s.f.osmId === 830679886 && roofOnly) {
      // Two illustrative rows with a central drive aisle, clear of perimeter roads.
      const [x, z] = project(courtyard.latitude, courtyard.longitude);
      const u = grid(0, -1),
        v = grid(1, 0);
      const pitch = 2.75,
        rows = [];
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const cx = (i - 2.5) * pitch,
            cz = side * 4.35;
          const outline = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([a, b]) => {
            const l = cx + (a * pitch) / 2,
              d = cz + b * 2.4;
            return [x + l * u[0] + d * v[0], z + l * u[1] + d * v[1]];
          });
          rows.push({ x: cx, z: cz, front: -side, outline });
        }
      }
      const bounds = [
        [-8.9, -6.9],
        [8.9, -6.9],
        [8.9, 6.9],
        [-8.9, 6.9],
      ].map(([l, d]) => [x + l * u[0] + d * v[0], z + l * u[1] + d * v[1]]);
      placed.push({
        ids: [courtyard.id],
        poly: bounds,
        height: 3.2,
        roofRise: 0,
        roofOnly: false,
        style: null,
        accent: courtyard.accent,
        anchor: point(x, 3.2, z),
        parking: {
          outdoor: true,
          slab: s.poly,
          x,
          z,
          angle: Math.atan2(-u[1], u[0]),
          rows,
          pitch,
          slabHeight: SLAB_TOP_M,
        },
      });
      return;
    }
    if (owners) {
      const style = styleOf(owners[0].id);
      const height = wallHeight(owners);
      const roofRise = roofRiseFor(style, s.poly);
      placed.push({
        ids: owners.map(o => o.id),
        poly: s.poly,
        height,
        roofRise,
        roofOnly: false,
        accent: owners[0].accent,
        style,
        anchor: point(c[0], height + roofRise, c[1]),
        // Each unit's own pin — units placed apart on one building (อาคาร 8: ไฟฟ้า left,
        // ก่อสร้าง right) get their own label there.
        pins: owners.map(o => {
          const [x, z] = project(Number(o.latitude), Number(o.longitude));
          // The auditorium GPS point is on the west approach. Inset only its label.
          if (sharedHall && o.id === "auditorium")
            return {
              id: o.id,
              x: x + (c[0] - x) * 0.3,
              z: z + (c[1] - z) * 0.3,
            };
          return { id: o.id, x, z };
        }),
      });
    } else {
      const levels = s.f.levels ?? (s.f.kind === "apartments" ? 3 : 1);
      const height = roofOnly ? SLAB_TOP_M : levels * FLOOR_M + 0.6;
      context.push({
        ids: [],
        poly: s.poly,
        height,
        roofRise: 0,
        roofOnly,
        style: null,
        anchor: point(c[0], height, c[1]),
      });
    }
    if (s.f.kind === "college") {
      const { u } = orientedBox(s.poly);
      angles.push(
        ((Math.atan2(u[1], u[0]) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)
      );
    }
  });
  // Buildings OSM doesn't have are turned to the campus grid (the usual angle of the college blocks).
  angles.sort((x, y) => x - y);
  const gridAngle = angles.length ? angles[Math.floor(angles.length / 2)] : 0;
  for (const { b, p } of loose) {
    const style = styleOf(b.id);
    // Open areas (the football field): a pin and label on the ground, no building box.
    if (style.open) {
      const field = FOOTBALL_FIELD.map(ll => project(...ll));
      const [x, z] = polygonCentroid(field);
      placed.push({
        ids: [b.id],
        poly: field,
        height: 0.4,
        roofRise: 0,
        roofOnly: false,
        open: true,
        accent: b.accent,
        style,
        anchor: point(x, 1, z),
      });
      continue;
    }
    const [len, wid] = style.size ?? FALLBACK_SIZE;
    const angle = gridAngle + ((style.turn ?? 0) * Math.PI) / 180;
    const u = [Math.cos(angle), Math.sin(angle)];
    const poly = fitPlot(
      b.id,
      boxPoly({ c: p, u, v: [-u[1], u[0]], a: len / 2, b: wid / 2 }),
      origin
    );
    const [x, z] = polygonCentroid(poly);
    const height = wallHeight([b]);
    const roofRise = roofRiseFor(style, poly);
    placed.push({
      ids: [b.id],
      poly,
      height,
      roofRise,
      roofOnly: false,
      accent: b.accent,
      style,
      anchor: point(x, height + roofRise, z),
    });
  }
  return { placed, context };
}

function point(x, y, z) {
  return { x, y, z };
}
export { polygonCentroid, boxPoly, distToSegment };
