import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CAMPUS_BUILDINGS, CAMPUS_OVERVIEW } from "../../shared/campus.js";
import { FOOTBALL_FIELD } from "../../shared/campusAreas.js";
import {
  FOOTPRINTS,
  campusBoundary,
  distToSegment,
  makeProjector,
  placeBuildings,
  pointInPolygon,
  setFootprints,
  orientedBox,
} from "./kiosk/placement.js";
import { addFacilities } from "./kiosk/facilities.js";
import { planCampusRoute } from "../../shared/walkNetwork.js";
import { fitCampusModel, parseCampusGLB, shrineFit } from "./campus-models.js";

const read = name =>
  JSON.parse(readFileSync("shared/data/" + name + ".json", "utf8"));
const project = makeProjector(CAMPUS_OVERVIEW.mapCenter);
const { places, network } = addFacilities(
  CAMPUS_BUILDINGS,
  read("campusWalkNetwork")
);
setFootprints(read("campusFootprints"));
const { placed } = placeBuildings(places, project);
const find = id => placed.find(p => p.ids.includes(id));

it("keeps the field, parking bays, buildings and shrine inside the curbs", () => {
  const roads = FOOTPRINTS.roads.flatMap(r => {
    const path = r.path.map(ll => project(...ll));
    const major = [
      "primary",
      "secondary",
      "secondary_link",
      "tertiary",
    ].includes(r.kind);
    const radius = r.width / 2 + (major ? 1.1 : 0.725);
    return path.slice(1).map((b, i) => ({ a: path[i], b, radius }));
  });
  const { x, z, width, depth, rotation } = shrineFit(project);
  const base = Array.from({ length: 64 }, (_, i) => {
    const u = (width / 2) * Math.cos((i * Math.PI) / 32),
      v = (depth / 2) * Math.sin((i * Math.PI) / 32);
    return [
      x + u * Math.cos(rotation) + v * Math.sin(rotation),
      z - u * Math.sin(rotation) + v * Math.cos(rotation),
    ];
  });
  for (const { ids, poly } of [...placed, { ids: ["shrine"], poly: base }]) {
    let gap = Infinity;
    for (const [i, [ax, az]] of poly.entries()) {
      const [bx, bz] = poly[(i + 1) % poly.length];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) * 2));
      for (let j = 0; j < n; j++) {
        const p = [ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n];
        for (const { a, b, radius } of roads)
          gap = Math.min(gap, distToSegment(p, a, b) - radius);
      }
    }
    // Samples are at most half a metre apart. Allow for the unsampled midpoint.
    expect(gap, ids.join(",")).toBeGreaterThan(0.25);
  }
});

it("centres the field marker and keeps both hall pins on the one-storey roof", () => {
  const field = find("football-field");
  expect(field.poly).toEqual(FOOTBALL_FIELD.map(ll => project(...ll)));
  const { c } = orientedBox(field.poly);
  expect(field.anchor.x).toBeCloseTo(c[0]);
  expect(field.anchor.z).toBeCloseTo(c[1]);
  const hall = find("canteen");
  expect(hall).toBe(find("auditorium"));
  expect(hall.height).toBeCloseTo(4.2);
  expect(hall.height + hall.roofRise).toBeCloseTo(6.35);
  const box = orientedBox(hall.poly);
  expect(2 * box.a).toBeCloseTo(40.5);
  expect(2 * box.b).toBeCloseTo(33.1);
  for (const { x, z } of hall.pins)
    expect(pointInPolygon([x, z], hall.poly)).toBe(true);
});

it("keeps both approaches within a path end cap of the smaller hall", () => {
  const { poly } = find("canteen");
  const entries = read("campusWalkNetwork").nodes.filter(
    n => n.buildingId === "auditorium"
  );
  expect(entries).toHaveLength(2);
  for (const { lat, lng } of entries) {
    const end = project(lat, lng);
    const distances = poly.map((p, i) =>
      distToSegment(end, p, poly[(i + 1) % poly.length])
    );
    expect(Math.min(...distances)).toBeLessThan(2.55 / 2);
  }
});

it("faces the machine shop toward the inner drive", () => {
  const p = find("machine-shop");
  const { rotation } = fitCampusModel(p, orientedBox(p.poly), "machine-shop");
  expect(Math.sin(rotation)).toBeLessThan(-0.9);
});

it("encloses the grounds but leaves both drives and the parking apron clear", () => {
  const { outline, runs, gates } = campusBoundary(project);
  for (const p of placed) {
    expect(
      p.poly.every(q => pointInPolygon(q, outline)),
      p.ids.join(",")
    ).toBe(true);
  }
  const fence = runs.flatMap(run => run.slice(1).map((b, i) => [run[i], b]));
  for (const q of find("parking-1").poly) {
    expect(
      Math.min(...fence.map(([a, b]) => distToSegment(q, a, b)))
    ).toBeGreaterThan(1.3);
  }
  for (const [i, id] of [516202837, 825163094].entries()) {
    const path = FOOTPRINTS.roads
      .find(r => r.osmId === id)
      .path.map(ll => project(...ll));
    const [a, b] = gates[i];
    const midpoint = a.map((x, k) => (x + b[k]) / 2);
    expect(
      Math.min(
        ...path.slice(1).map((p, j) => distToSegment(midpoint, path[j], p))
      )
    ).toBeLessThan(0.6);
    for (const end of [a, b]) {
      expect(
        Math.min(...path.slice(1).map((p, j) => distToSegment(end, path[j], p)))
      ).toBeGreaterThan(3.9);
    }
  }
  for (const r of FOOTPRINTS.roads.filter(r => r.kind === "service")) {
    const pts = r.path.map(ll => project(...ll));
    let clearance = Infinity;
    for (const [i, b] of pts.entries()) {
      if (!i) continue;
      const a = pts[i - 1];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2);
      for (let j = 0; j <= steps; j++) {
        const q = a.map((x, k) => x + ((b[k] - x) * j) / steps);
        for (const [start, end] of fence)
          clearance = Math.min(clearance, distToSegment(q, start, end));
      }
    }
    expect(clearance, String(r.osmId)).toBeGreaterThan(
      r.width / 2 + 0.725 + 0.5
    );
  }
});

it("removes both road stubs and keeps the Electronics footpath connected", () => {
  for (const id of [825163095, 309261088])
    expect(FOOTPRINTS.roads.some(r => r.osmId === id)).toBe(false);
  expect(network.nodes.some(n => n.id === "osm-7704938453")).toBe(false);
  const ids = [
    "j-bank-turn",
    "j-bank-corner",
    "j-electronics-it",
    "entrance-electronics-it",
  ];
  for (let i = 1; i < ids.length; i++)
    expect(
      network.edges.some(
        e =>
          e.kind === "walkway" &&
          [e.a, e.b].includes(ids[i - 1]) &&
          [e.a, e.b].includes(ids[i])
      )
    ).toBe(true);
});

it("routes to the front of the bank and around it to Electronics", () => {
  const bank = find("school-bank");
  const gate = network.nodes.find(n => n.gate);
  const to = id =>
    planCampusRoute(network, gate, {
      ...network.nodes.find(n => n.buildingId === id),
      stopAtEntrance: true,
    }).path.map(p => project(...p));
  const front = to("school-bank"),
    bypass = to("electronics-it");
  expect(
    distToSegment(front.at(-1), bank.poly[0], bank.poly.at(-1))
  ).toBeLessThan(0.6);
  const corner = network.nodes.find(n => n.id === "j-bank-corner");
  expect(bypass).toContainEqual(project(corner.lat, corner.lng));
  for (const route of [front, bypass]) {
    for (let i = 1; i < route.length; i++) {
      for (let j = 0; j <= 50; j++) {
        const pt = route[i - 1].map((x, k) => x + ((route[i][k] - x) * j) / 50);
        expect(pointInPolygon(pt, bank.poly)).toBe(false);
      }
    }
  }
});

it("loads both shrine meshes with matching vertex colours and more detail close up", () => {
  const counts = ["campus-landmark", "campus-landmark-detail"].map(name => {
    const data = readFileSync("web/models/campus-v2/" + name + ".glb");
    const { doc, accessor } = parseCampusGLB(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
    );
    const parts = doc.meshes.flatMap(m => m.primitives);
    const painted = parts.filter(p => p.attributes.COLOR_0 !== undefined);
    expect(painted.length).toBeGreaterThan(0);
    for (const { attributes: a } of painted)
      expect(doc.accessors[a.COLOR_0].count).toEqual(
        doc.accessors[a.POSITION].count
      );
    return parts.reduce((n, p) => n + accessor(p.indices).data.length, 0);
  });
  expect(counts[1]).toBeGreaterThan(counts[0]);
});
