import { building3dStyle } from "/shared/building3dStyles.js";
import { COURTYARD, COURTYARD_LINKS } from "/shared/campusAreas.js";
export let FOOTPRINTS = { buildings: [], roads: [] };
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
    roads: [...source.roads, ...COURTYARD_LINKS],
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
    [-1, 13],
    [10, 9],
    [52, 9],
    [53, 20],
    [45, 34],
    [38, 45],
    [8, 37],
    [11.4, 22.9],
    [3, 20.6],
    [-3.4, 20.6],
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

export function placeBuildings(buildings, project, styleOf = building3dStyle) {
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
      poly: f.ring.map(([lat, lng]) => project(lat, lng)),
    }));
  const claimed = new Map();
  const loose = [];

  for (const b of buildings) {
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
    if (best >= 0) claimed.set(best, [...(claimed.get(best) ?? []), b]);
    else loose.push({ b, p });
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
    const c = polygonCentroid(s.poly);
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
  const grid = angles.length ? angles[Math.floor(angles.length / 2)] : 0;
  for (const { b, p } of loose) {
    const style = styleOf(b.id);
    // Open areas (the football field): a pin and label on the ground, no building box.
    if (style.open) {
      placed.push({
        ids: [b.id],
        poly: boxPoly({ c: p, u: [1, 0], v: [0, 1], a: 4, b: 4 }),
        height: 0.4,
        roofRise: 0,
        roofOnly: false,
        open: true,
        accent: b.accent,
        style,
        anchor: point(p[0], 1, p[1]),
      });
      continue;
    }
    const [len, wid] = style.size ?? FALLBACK_SIZE;
    const angle = grid + ((style.turn ?? 0) * Math.PI) / 180;
    const u = [Math.cos(angle), Math.sin(angle)];
    const poly = boxPoly({ c: p, u, v: [-u[1], u[0]], a: len / 2, b: wid / 2 });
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
      anchor: point(p[0], height + roofRise, p[1]),
    });
  }
  return { placed, context };
}

function point(x, y, z) {
  return { x, y, z };
}
export { polygonCentroid, boxPoly };
