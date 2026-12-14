import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { CAMPUS_BUILDINGS, CAMPUS_OVERVIEW } from "../../../shared/campus.js";
import { COURTYARD_LINKS } from "../../../shared/campusAreas.js";
import { planCampusRoute } from "../../../shared/walkNetwork.js";
import { english, englishAnswer } from "./language.js";
import { walkUpdate } from "./walk-progress.js";
import { addFacilities } from "./facilities.js";
import {
  makeProjector,
  placeBuildings,
  pointInPolygon,
  setFootprints,
  withWalkways,
} from "./placement.js";
import {
  bindData,
  routeTo,
  starts,
  defaultStart,
  routeText,
  search,
  answer,
} from "./data-v2.js";
const graph = JSON.parse(
  readFileSync("shared/data/campusWalkNetwork.json", "utf8")
);
const load = buildings =>
  bindData(
    { buildings, news: [] },
    graph,
    () => null,
    () => ""
  );
describe("Kiosk V2", () => {
  beforeEach(() => load(CAMPUS_BUILDINGS));
  it("connects the cafe and adjacent WC to the main walk with a clear gap between the two buildings", () => {
    const project = makeProjector(CAMPUS_OVERVIEW.mapCenter);
    const {network,places} = addFacilities(CAMPUS_BUILDINGS, graph);
    setFootprints(JSON.parse(readFileSync("shared/data/campusFootprints.json","utf8")));
    const {placed}=placeBuildings(places,project);
    const span = id => placed.find(p=>p.ids.includes(id)).poly.map(([x,z])=>.26821*x+.96336*z);
    expect(Math.min(...span("wc-cafe"))-Math.max(...span("plernfae-cafe"))).toBeGreaterThan(2.9);
    for (const id of ["plernfae-cafe","wc-cafe"]) {
      const path=routeTo(starts.find(n=>n.gate),id).path;
      const node=network.nodes.find(n=>n.buildingId===id);
      expect(path.at(-1)).toEqual([node.lat,node.lng]);
      const other = placed.find(p=>p.ids.includes(id==="wc-cafe"?"plernfae-cafe":"wc-cafe"));
      for(let i=1;i<path.length;i++){
        const a=project(...path[i-1]),b=project(...path[i]);
        for(let k=0;k<=20;k++)
          expect(pointInPolygon(a.map((v,j)=>v+(b[j]-v)*k/20),other.poly)).toBe(false);
      }
    }
  });
  it("finds three distinct restroom footprints and routes from the gate", () => {
    setFootprints(JSON.parse(readFileSync("shared/data/campusFootprints.json", "utf8")));
    const {placed} = placeBuildings(search(""), makeProjector(CAMPUS_OVERVIEW.mapCenter));
    expect(search("ห้องน้ำ")).toHaveLength(3);
    expect(search("เพลินแฟร์").map(b=>b.id)).toEqual(["plernfae-cafe"]);
    for (const wc of search("WC")) {
      expect(placed.find(p => p.ids.includes(wc.id)).ids).toEqual([wc.id]);
      expect(routeTo(starts.find(n=>n.gate),wc.id)?.path.length).toBeGreaterThan(1);
    }
  });
  it("gives parking its own selectable lot with a clear path to the entrance", () => {
    const foot = JSON.parse(
      readFileSync("shared/data/campusFootprints.json", "utf8")
    );
    setFootprints(foot);
    const project = makeProjector(CAMPUS_OVERVIEW.mapCenter);
    const { placed } = placeBuildings(CAMPUS_BUILDINGS, project);
    const lot = placed.find(p => p.ids.includes("parking-1"));
    expect(lot.ids).toEqual(["parking-1"]);
    expect(lot.parking.rows).toHaveLength(3);
    for (const row of lot.parking.rows) {
      for (const point of row.outline)
        expect(pointInPolygon(point, lot.poly)).toBe(true);
    }
    const path = routeTo(
      starts.find(n => n.gate),
      "parking-1"
    ).path.map(p => project(...p));
    expect(pointInPolygon(path.at(-1), lot.poly)).toBe(true);
    for (let i = 1; i < path.length; i++) {
      for (let k = 0; k <= 25; k++) {
        const pos = path[i].map((x, j) => x + ((path[i - 1][j] - x) * k) / 25);
        expect(lot.parking.rows.some(r => pointInPolygon(pos, r.outline))).toBe(
          false
        );
      }
    }
  });
  it("finds the outdoor lot separately and routes to its edge clear of parked cars", () => {
    const project = makeProjector(CAMPUS_OVERVIEW.mapCenter);
    const {places} = addFacilities(CAMPUS_BUILDINGS, graph);
    setFootprints(JSON.parse(readFileSync("shared/data/campusFootprints.json", "utf8")));
    const id = "parking-10";
    expect(search("ที่จอดรถ").map(b=>b.id)).toContain(id);
    const {placed} = placeBuildings(places,project);
    const lot = placed.find(p=>p.ids.includes(id));
    expect(lot.parking.outdoor).toBe(true);
    const end = project(...routeTo(starts.find(n=>n.gate),id).path.at(-1));
    for (const row of lot.parking.rows) {
      expect(row.outline.every(pt=>pointInPolygon(pt,lot.poly))).toBe(true);
      expect(pointInPolygon(end,row.outline)).toBe(false);
    }
  });
  const gps = (lat, lng, accuracy = 4) => ({ lat, lng, accuracy });
  const office = "director-office";
  const gateFix = gps(13.4211403, 100.0100529);
  const doorFix = gps(13.4194815, 100.0096992);
  it("advances directions on the same path and stops at the entrance", () => {
    const start = walkUpdate(office, gateFix);
    const pass = walkUpdate(office, gps(13.4196755, 100.0099406), start);
    expect(pass.route).toBe(start.route);
    expect(pass.index).toBeGreaterThan(start.index);
    expect(pass.remaining).toBeLessThan(start.remaining);
    expect(pass.arrived).toBe(false);
    const end = walkUpdate(office, doorFix, pass);
    expect(end.arrived).toBe(true);
    expect(end.remaining).toBe(0);
    expect(end.step.maneuver).toBe("arrive");
  });
  it("replans from a different campus path after a wrong turn", () => {
    const start = walkUpdate(office, gateFix);
    const moved = walkUpdate(office, gps(13.419372, 100.0113117), start);
    expect(moved.reroute).toBe(true);
    expect(moved.route).not.toBe(start.route);
    expect(moved.route.path.at(-1)).toEqual([doorFix.lat, doorFix.lng]);
  });
  it("does not guide with an inaccurate or distant fix", () => {
    expect(walkUpdate(office, { ...gateFix, accuracy: 80 }).error).toBe("weak");
    expect(walkUpdate(office, { ...doorFix, accuracy: 25 }).error).toBe("weak");
    expect(walkUpdate(office, gps(13.432, 100.023)).error).toBe("outside");
    expect(walkUpdate("unknown", gateFix).error).toBe("missing");
  });
  it("uses the closest reachable entrance without drawing a line through the building", () => {
    const gate = starts.find(n => n.gate);
    const north = starts.find(n => n.id === "entrance-building-85-north");
    const route = routeTo(gate, "building-85");
    expect(route.path.at(-1)).toEqual([north.lat, north.lng]);
    expect(route.distance).toBeCloseTo(240, 0);
    const south = starts.find(n => n.id === "entrance-registration-south");
    expect(routeTo(north, "personnel-registration").path.at(-1)).toEqual([
      south.lat,
      south.lng,
    ]);
  });
  it("draws the walking graph between buildings without cutting through a footprint", () => {
    const foot = JSON.parse(
      readFileSync("shared/data/campusFootprints.json", "utf8")
    );
    const paths = withWalkways(foot, graph).roads.filter(
      r => r.kind === "walkway"
    );
    const blocks = foot.buildings.filter(b => b.kind !== "roof");
    expect(paths.length).toBeGreaterThan(20);
    for (const {
      path: [a, b],
    } of paths) {
      for (let k = 0; k <= 50; k++) {
        const p = a.map((v, i) => v + ((b[i] - v) * k) / 50);
        expect(
          blocks.some(o => pointInPolygon(p, o.ring)),
          String(p)
        ).toBe(false);
      }
    }
  });
  it("has English names and summaries for every location and supports local queries", () => {
    for (const b of CAMPUS_BUILDINGS) {
      expect(english(b.shortName)).not.toMatch(/[ก-๙]/);
      expect(english(b.description)).not.toMatch(/[ก-๙]/);
    }
    expect(englishAnswer("Where is the library?").id).toBe("general-subjects");
    expect(englishAnswer("How do I apply?").id).toBe("personnel-registration");
  });
  it("routes through both ends of the paved court in either direction", () => {
    const byId = id => graph.nodes.find(n => n.id === id);
    const north = byId("j-court-north");
    const south = byId("j-court-south");
    for (const [a, b] of [
      [north, south],
      [south, north],
    ]) {
      const route = planCampusRoute(graph, a, b);
      expect(route.distance).toBeCloseTo(34.15, 1);
      for (const { path } of COURTYARD_LINKS) {
        for (const point of path) expect(route.path).toContainEqual(point);
      }
    }
  });
  it("prefers a room to a nearby building mentioning it", () => {
    for (const q of ["งานทะเบียนอยู่ที่ไหน?", "registration", "ทะเบียณ"])
      expect(search(q).map(b => b.id)).toEqual(["personnel-registration"]);
  });
  it("refreshes the index with the buildings supplied by the API", () => {
    load(CAMPUS_BUILDINGS.filter(b => b.id !== "personnel-registration"));
    expect(
      search("registration").find(b => b.id === "personnel-registration")
    ).toBeUndefined();
  });
  it("does not claim to have opened the map", () => {
    expect(
      routeText("งานทะเบียน ผมเปิดเส้นทางเดินให้บนแผนที่แล้วครับ")
    ).toContain("แตะ “ดูเส้นทาง”");
    expect(routeText("ห้องสมุด ชั้น 1")).toBe("ห้องสมุด ชั้น 1");
  });
  it("uses mapped entrances and never invents missing routes", () => {
    const gate = starts.find(n => n.gate);
    expect(routeTo(gate, "personnel-registration").distance).toBeCloseTo(
      189,
      0
    );
    expect(routeTo(gate, "unknown")).toBeNull();
    expect(routeTo(null, "personnel-registration")).toBeNull();
  });
  it("keeps destination controls available offline", () => {
    expect(answer("งานทะเบียนอยู่ที่ไหน?").more).toContain(
      'data-route="personnel-registration"'
    );
  });
  it("starts routes at the kiosk's saved spot (คุณอยู่ที่นี่), else at the gate", () => {
    expect(defaultStart().gate).toBeTruthy();
    const gate = graph.nodes.find(n => n.gate);
    // A spot ~40 m inside the gate.
    bindData(
      { buildings: CAMPUS_BUILDINGS, news: [], kiosk: { name: "ตู้หน้าอาคาร", lat: gate.lat - 0.0003, lng: gate.lng } },
      graph,
      () => null,
      () => ""
    );
    const start = defaultStart();
    expect(start.kiosk).toBe(true);
    expect(start.name).toContain("คุณอยู่ที่นี่");
    expect(starts[0]).toBe(start);
    const route = routeTo(start, "personnel-registration");
    expect(route?.steps.length).toBeGreaterThan(1);
    expect(route.steps.every(s => Array.isArray(s.at))).toBe(true);
    // The gate fallback (no spot saved in admin) is not "you are here".
    bindData({ buildings: CAMPUS_BUILDINGS, news: [], kiosk: { name: "ประตู", lat: gate.lat, lng: gate.lng, fallback: true } }, graph, () => null, () => "");
    expect(defaultStart().kiosk).toBeUndefined();
  });
});
