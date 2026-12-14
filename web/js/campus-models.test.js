import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { campusModelId, parseCampusGLB, fitCampusModel } from "./campus-models.js";
import { placeBuildings, makeProjector, orientedBox, setFootprints } from "./campus3d.js";
import { CAMPUS_BUILDINGS, CAMPUS_OVERVIEW } from "../../shared/campus.js";

const read = name => readFileSync(new URL("../models/campus-v2/" + name, import.meta.url));
const manifest = JSON.parse(read("manifest.json"));
it("validates every supplied GLB and its mesh buffers", () => {
  expect(manifest).toHaveLength(22);
  for (const {id, bytes} of manifest) {
    const data = read(id + ".glb");
    expect(data.length).toBe(bytes);
    const glb = parseCampusGLB(data.buffer.slice(data.byteOffset, data.byteOffset + bytes));
    expect(glb.doc.meshes.length).toBeGreaterThan(0);
    glb.doc.accessors.forEach((_, i) => expect(glb.accessor(i).data.length).toBeGreaterThan(0));
  }
});
it("fits 15 buildings, separates the cafe and preserves both building 8 pin IDs", () => {
  setFootprints(JSON.parse(readFileSync(new URL("../../shared/data/campusFootprints.json", import.meta.url))));
  const {placed} = placeBuildings(CAMPUS_BUILDINGS, makeProjector(CAMPUS_OVERVIEW.mapCenter));
  const chosen = placed.filter(campusModelId);
  expect(new Set(chosen.map(campusModelId)).size).toBe(15);
  expect(chosen.find(p => campusModelId(p) === "plernfae-cafe").ids).toEqual(["plernfae-cafe"]);
  expect(placed.find(p => p.ids.includes("building-1")).ids).toEqual(["building-1"]);
  expect(chosen.find(p => campusModelId(p) === "building-8").ids).toHaveLength(2);
  for (const p of chosen) {
    const id = campusModelId(p);
    expect(manifest.some(m => m.id === id)).toBe(true);
    const box = orientedBox(p.poly);
    const fit = fitCampusModel(p, box, id);
    expect(fit.width * fit.depth).toBeCloseTo(4 * box.a * box.b);
    expect([fit.x, fit.z]).toEqual(box.c);
    if (id === "plernfae-cafe") {
      const block = orientedBox(placed.find(q => q.ids.includes("building-1")).poly);
      const front = [Math.sin(fit.rotation), Math.cos(fit.rotation)];
      const distance = front.reduce((sum, n, i) => sum + n * (box.c[i] - block.c[i]), 0);
      expect(distance).toBeCloseTo(block.a + fit.depth / 2);
      expect(fit.width / fit.depth).toBeCloseTo(19.01 / 11.905);
    }
  }
});
