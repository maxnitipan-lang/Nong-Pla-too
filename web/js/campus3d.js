import { focusShrine, updateShrine } from "./vishvakarma.js";
// (Converted from client/src/lib/campus3d.ts. In the browser "three" and "three/addons/…" come
// from web/vendor/three via the import map in the HTML page.)
/**
 * Three.js scene for the 3D campus map (used by components/CampusMap3D.tsx).
 *
 * Plain three.js, no React: the component owns one CampusScene and pushes data
 * into it (buildings, route, GPS fix, selection). 1 scene unit = 1 metre;
 * x = east, z = south, y = up, origin = the campus map centre.
 *
 * Building shapes come from OpenStreetMap (shared/data/campusFootprints.json,
 * made by scripts/buildCampusFootprintsFromOsm.ts). Each campus building pin is
 * matched to the footprint it stands in; its height comes from `floors`.
 */
import { campusTextures, alignedUV, facadeUV, addArchitecture, addLandscape } from "./campus-detail.js";
import { addParking } from "./parking.js";
import { addFence, addBankFront } from "./campus-frontage.js";
import { campusBoundary } from "./kiosk/placement.js";
import * as THREE from "three";
import { campusModelId, loadCampusModels, cancelCampusModels, paintDetailedModel } from "./campus-models.js";
import { MapControls } from "three/addons/controls/MapControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { FOOTBALL_FIELD, pitchMarkings } from "../../shared/campusAreas.js";

// OpenStreetMap outlines of the campus buildings and roads (shared/data/campusFootprints.json).
// The page fetches the file and hands it over with setFootprints() before drawing the scene.
import {placeBuildings,makeProjector,orientedBox,polygonCentroid,FLOOR_M,FOOTPRINTS} from './kiosk/placement.js'
export {placeBuildings,makeProjector,orientedBox,FLOOR_M,setFootprints} from './kiosk/placement.js'
export const LIGHT_PALETTE = {
  sky: "#c5e4fa",
  ground: "#b5ce99",
  campus: "#9ecc83",
  road: "#646f81",
  roadMajor: "#455367",
  grass: "#78c74e",
  grassLine: "#ffffff",
  context: "#e0ddd2",
  contextRoof: "#a3afbd",
  edge: "#0b3550",
};

export const DARK_PALETTE = {
  sky: "#0b1d2b",
  ground: "#254357",
  campus: "#2b594f",
  road: "#57748e",
  roadMajor: "#415770",
  grass: "#2f6b3e",
  grassLine: "#cfe8d6",
  context: "#24405a",
  contextRoof: "#6886a1",
  edge: "#9fd3e6",
};

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

/** lat/lng → local metres (equirectangular around `origin`; plenty for a campus). */
function prism(poly, height, base = 0) {
  // Shape is drawn in (x, -z) so that rotating -90° about X lays it on the ground with the right handedness.
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, base, 0);
  return geo;
}

/**
 * A flat ribbon (road, walking route) along a polyline, `width` metres wide at
 * height y. Joins are mitred (capped), so corners don't crack.
 */
function ribbon(path, width, y) {
  const pts = path.filter((p, i) => i === 0 || Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) > 0.05);
  if (pts.length < 2) return null;
  const half = width / 2;
  const pos = [];
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    // Average direction of the two neighbouring segments → mitre normal.
    const cur = pts[i];
    const u = Math.hypot(cur[0]-prev[0],cur[1]-prev[1]) || 1;
    const v = Math.hypot(next[0]-cur[0],next[1]-cur[1]) || 1;
    let dx = (cur[0]-prev[0])/u + (next[0]-cur[0])/v;
    let dz = (cur[1]-prev[1])/u + (next[1]-cur[1])/v;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    let scale = 1;
    if (i > 0 && i < pts.length - 1) {
      const ax = pts[i][0] - prev[0];
      const az = pts[i][1] - prev[1];
      const al = Math.hypot(ax, az) || 1;
      const cos = (ax / al) * dx + (az / al) * dz;
      scale = Math.min(2.5, 1 / Math.max(0.2, cos));
    }
    const nx = -dz * half * scale;
    const nz = dx * half * scale;
    pos.push(pts[i][0] + nx, y, pts[i][1] + nz, pts[i][0] - nx, y, pts[i][1] - nz);
    if (i > 0) {
      const a = (i - 1) * 2;
      // Counter-clockwise seen from above, so the face points up (+y) and isn't culled.
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Split a polyline into dash pieces (for the off-campus "approach" leg). */
function dashes(path, on, off) {
  const out = [];
  let cur = [path[0]];
  let drawing = true;
  let left = on;
  for (let i = 1; i < path.length; i++) {
    let [ax, az] = path[i - 1];
    const [bx, bz] = path[i];
    let seg = Math.hypot(bx - ax, bz - az);
    while (seg > left) {
      const t = left / seg;
      const mx = ax + (bx - ax) * t;
      const mz = az + (bz - az) * t;
      if (drawing) {
        cur.push([mx, mz]);
        out.push(cur);
      } else cur = [[mx, mz]];
      drawing = !drawing;
      seg -= left;
      ax = mx;
      az = mz;
      left = drawing ? on : off;
    }
    left -= seg;
    if (drawing) cur.push([bx, bz]);
  }
  if (drawing && cur.length > 1) out.push(cur);
  return out;
}

function disposeObject(obj) {
  obj.traverse(o => {
    const mesh = o;
    if(mesh.isInstancedMesh) mesh.dispose();
    mesh.geometry?.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach(m => m.dispose());
    else mat?.dispose();
  });
}

function soup(roofTris, sideTris) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([...roofTris, ...sideTris], 3));
  geo.addGroup(0, roofTris.length / 3, 0);
  geo.addGroup(roofTris.length / 3, sideTris.length / 3, 1);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Roof on top of the walls. Pitched/arched roofs are built on the footprint's
 * oriented box (ridge along the long side) with a 1 m overhang; flat roofs are
 * a thin slab slightly bigger than the footprint (the eave).
 */
function roofGeometry(p) {
  const type = p.style?.roofType ?? "flat";
  const H = p.height;
  if (type === "flat" || p.roofRise <= 0) {
    const c = polygonCentroid(p.poly);
    const eave = p.poly.map(([x, z]) => {
      const dx = x - c[0];
      const dz = z - c[1];
      const l = Math.hypot(dx, dz) || 1;
      return [x + (dx / l) * 1.1, z + (dz / l) * 1.1];
    });
    return prism(eave, 0.7, H - 0.2);
  }
  const box = orientedBox(p.poly);
  const o = 1;
  const A = box.a + o;
  const B = box.b + o;
  const r = p.roofRise;
  const at = (x, y, z) => [box.c[0] + box.u[0] * x + box.v[0] * z, y, box.c[1] + box.u[1] * x + box.v[1] * z];
  const tri = (out, ...pts) => pts.forEach(q => out.push(...q));
  const roof = [];
  const ends = [];
  if (type === "gable") {
    // A shallow roof should still clear the wall cap inside its metre of overhang.
    const e = H - Math.min(0.15, 0.65 * r / B);
    tri(roof, at(-A, e, -B), at(A, e, -B), at(A, H + r, 0), at(-A, e, -B), at(A, H + r, 0), at(-A, H + r, 0));
    tri(roof, at(-A, e, B), at(-A, H + r, 0), at(A, H + r, 0), at(-A, e, B), at(A, H + r, 0), at(A, e, B));
    // Gable-end triangles, flush with the walls.
    for (const x of [-box.a, box.a]) tri(ends, at(x, H, -box.b), at(x, H, box.b), at(x, H + r * (box.b / B), 0));
  } else {
    const N = 14;
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * Math.PI;
      const t1 = ((i + 1) / N) * Math.PI;
      const [z0, y0] = [B * Math.cos(t0), H - 0.15 + r * Math.sin(t0)];
      const [z1, y1] = [B * Math.cos(t1), H - 0.15 + r * Math.sin(t1)];
      tri(roof, at(-A, y0, z0), at(A, y0, z0), at(A, y1, z1), at(-A, y0, z0), at(A, y1, z1), at(-A, y1, z1));
      // Arched end walls (fan from the middle of the wall top).
      for (const x of [-box.a, box.a]) {
        const k = box.b / B;
        tri(
          ends,
          at(x, H - 0.15, 0),
          at(x, H - 0.15 + r * Math.sin(t0) * 0.97, z0 * k),
          at(x, H - 0.15 + r * Math.sin(t1) * 0.97, z1 * k)
        );
      }
    }
  }
  return soup(roof, ends);
}

export class CampusScene {
  renderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 3, 4000);
  controls;
  project;

  palette;
  world = new THREE.Group();
  ground = new THREE.Group();
  buildingGroup = new THREE.Group();
  routeGroup = new THREE.Group();
  userGroup = new THREE.Group();
  hemi = new THREE.HemisphereLight("#ffffff", "#b9cfc6", 1.6);
  sun = new THREE.DirectionalLight("#fff6e8", 2.2);
  tiles = campusTextures();
  visuals = [];
  byId = new Map();
  selected;
  tween = null;
  dirty = true;
  raf = 0;
  bounds = new THREE.Box3(new THREE.Vector3(-250, 0, -250), new THREE.Vector3(250, 0, 250));
  home = { target: new THREE.Vector3(), camera: new THREE.Vector3(0, 320, 380) };
  pulse = null;
  lawn = null;
  halo = null;
  down = null;
  opts;
  /** Called after each rendered frame (labels follow the camera). */
  onFrame = null;

  constructor(canvas, opts) {
    this.opts = opts;
    this.palette = opts.palette;
    this.project = makeProjector(opts.origin);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.09;
    this.tiles.grass.repeat.set(1/16,1/16);
    this.tiles.stripes.rotation = Math.PI/2;
    if (opts.shadows !== false) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      // Static sun and casters. Camera movement does not change the depth map.
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.sun.position.set(-205, 300, -105);
    this.sun.castShadow = opts.shadows !== false;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -250;
    this.sun.shadow.camera.right = 250;
    this.sun.shadow.camera.top = 250;
    this.sun.shadow.camera.bottom = -250;
    this.sun.shadow.camera.far = 900;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.22;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.world.add(this.ground, this.buildingGroup, this.routeGroup, this.userGroup);
    this.scene.add(this.world);

    this.controls = new MapControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 45;
    this.controls.maxDistance = 900;
    this.controls.maxPolarAngle = 1.22; // never look from below the horizon
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", () => {
      this.clampTarget();
      this.dirty = true;
    });
    this.controls.addEventListener("start", () => (this.tween = null));

    if (opts.externalGestures) {
      this.controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
      this.controls.enableDamping = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    } else {
      canvas.addEventListener("pointerdown", this.onPointerDown);
      canvas.addEventListener("pointerup", this.onPointerUp);
    }

    this.applyPalette();
    this.buildGround();
    this.loop();
  }

  // ----- lifecycle -----------------------------------------------------------

  resize(width, height) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  dispose() {
    cancelCampusModels(this);
    cancelAnimationFrame(this.raf);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    const root = canvas.getRootNode();
    if (this.controls._interceptControlDown) root.removeEventListener("keydown", this.controls._interceptControlDown, true);
    this.controls.dispose();
    disposeObject(this.world);
    for(const tile of Object.values(this.tiles)) tile.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
  }

  invalidate() {
    this.dirty = true;
  }

  setPalette(palette) {
    this.palette = palette;
    this.applyPalette();
    disposeObject(this.ground);
    this.ground.clear();
    this.buildGround();
    this.lawn?.material?.color.set(palette.campus);
    this.paintSelection();
  }

  applyPalette() {
    const dark = this.palette === DARK_PALETTE;
    this.scene.background = new THREE.Color(this.palette.sky);
    this.scene.fog = new THREE.Fog(this.palette.sky, 490, 970);
    this.hemi.intensity = dark ? 1.35 : 1.7;
    this.hemi.groundColor.set(dark ? "#8190ac" : "#e2e5f2");
    this.sun.intensity = dark ? 0.9 : 2.05;
    this.sun.color.set(dark ? "#9fc4ff" : "#fffaf3");
    this.dirty = true;
  }

  // ----- static layers -----------------------------------------------------------

  buildGround() {
    const groundMat = new THREE.MeshStandardMaterial({ color: this.palette.ground, map:this.tiles.grass, roughness: 1 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), groundMat);
    // Feed the same metre-scaled UVs to the surrounding ground and the campus.
    const pos=plane.geometry.attributes.position, uv=plane.geometry.attributes.uv;
    for(let i=0;i<pos.count;i++) uv.setXY(i,pos.getX(i),pos.getY(i));
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = true;
    this.ground.add(plane);

    // Roads from OSM, merged into two meshes (campus driveways / public roads).
    const minor = [];
    const major = [], curbs=[], lane=[], divider=[], walks=[], borders=[];
    for (const r of FOOTPRINTS.roads) {
      const isMajor = ["primary", "secondary", "secondary_link", "tertiary"].includes(r.kind);
      const path = r.path.map(([lat, lng]) => this.project(lat, lng));
      if (r.kind === "walkway") {
        // Tile seams use global metre coordinates so adjoining paths line up.
        // Extend the ends under intersecting strips, including outside corners.
        const extended = path.map(([x,z],i) => {
          const [u,v] = path[1-i], d = Math.hypot(x-u,z-v) || 1;
          return [x + (x-u)*r.width/2/d, z + (z-v)*r.width/2/d];
        });
        const border = ribbon(extended,r.width+0.44,0.19);
        const slab = ribbon(extended,r.width,0.21);
        if (!slab || !border) continue;
        const pos = slab.attributes.position, uv = [];
        for (let i=0; i<pos.count; i++) uv.push(pos.getX(i),-pos.getZ(i));
        slab.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
        walks.push(slab);
        borders.push(border);
        continue;
      }
      const curb=ribbon(path,r.width+(isMajor?2.2:1.45),0.18);
      if(curb) curbs.push(curb);
      if(r.kind!=="footway" && path.length>1 && r.width>=4.5) {
        for(const dash of dashes(path,isMajor?4:2.15,isMajor?3:3.6)){
          const mark=ribbon(dash,isMajor?0.32:0.22,isMajor?0.35:0.29);
          if(mark) (isMajor ? divider : lane).push(mark);
        }
      }
      const g = ribbon(
        path,
        r.width,
        // Cover side-road end caps and white dashes at the highway edge.
        isMajor ? 0.32 : 0.26
      );
      if (g) (isMajor ? major : minor).push(g);
    }
    for (const [geos, color] of [
      [curbs, this.palette === DARK_PALETTE ? "#4c606c" : "#e6e6df"],
      [borders, this.palette === DARK_PALETTE ? "#e3d1b5" : "#fff7de"],
      [walks, this.palette === DARK_PALETTE ? "#e7c496" : "#f1d4ad"],
      [lane,"#fbfbf7"],
      [divider,"#ffcd69"],
      [major, this.palette.roadMajor],
      [minor, this.palette.road],
    ]) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos);
      geos.forEach(g => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
        color, roughness: 0.95, map: geos === walks ? this.tiles.paving : null
      }));
      mesh.receiveShadow = true;
      this.ground.add(mesh);
    }
    this.buildField();
    this.dirty = true;
  }

  /** The football field: grass over the ground, with white pitch markings. */
  buildField() {
    const pts = FOOTBALL_FIELD.map(([lat, lng]) => this.project(lat, lng));
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const grass = new THREE.Mesh(
      alignedUV(new THREE.ShapeGeometry(shape),pts,18,18,true),
      new THREE.MeshStandardMaterial({ color: this.palette.grass, map:this.tiles.stripes, roughness: 1 })
    );

    grass.rotation.x = -Math.PI / 2;
    grass.position.y = 0.3; // above the lawn and internal driveways
    grass.receiveShadow = true;
    this.ground.add(grass);
    const lines = pitchMarkings()
      .map(line => ribbon(line.map(([lat, lng]) => this.project(lat, lng)), 0.6, 0.34))
      .filter(Boolean);
    if (!lines.length) return;
    const merged = mergeGeometries(lines);
    lines.forEach(g => g.dispose());
    if (merged) this.ground.add(new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color: this.palette.grassLine })));
  }

  /** Rebuild every building from the current list (pins/floors may have been edited in admin). */
  setBuildings(buildings) {
    cancelCampusModels(this);
    disposeObject(this.buildingGroup); // buildings, lawn and selection ring
    this.buildingGroup.clear();
    this.halo = null;
    this.visuals = [];
    this.byId.clear();

    const { placed, context } = placeBuildings(buildings, this.project);

    // The lawn ends at the railings and spans the openings at the gates.
    const box = new THREE.Box3();
    for (const p of placed) for (const [x, z] of p.poly) box.expandByPoint(new THREE.Vector3(x, 0, z));
    if (box.isEmpty()) box.set(new THREE.Vector3(-150, 0, -150), new THREE.Vector3(150, 0, 150));
    const boundary = campusBoundary(this.project);
    const lawnShape = new THREE.Shape(boundary.outline.map(([x,z]) => new THREE.Vector2(x,-z)));
    const lawn = new THREE.Mesh(
      new THREE.ShapeGeometry(lawnShape),
      new THREE.MeshStandardMaterial({ color: this.palette.campus, map:this.tiles.grass, roughness: 1 })
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = 0.12;
    this.lawn = lawn;
    lawn.receiveShadow = true;
    this.buildingGroup.add(lawn);
    addFence(this.buildingGroup, boundary);

    const all = [...context, ...placed];
    const walkEnds = FOOTPRINTS.roads.filter(r => r.kind === "walkway")
      .flatMap(r => [r.path[0], r.path.at(-1)]).map(ll => this.project(...ll));
    addArchitecture(this.buildingGroup, placed.filter(p => !p.parking && !campusModelId(p)), walkEnds);
    const field=FOOTBALL_FIELD.map(([lat,lng])=>this.project(lat,lng));
    const roads=FOOTPRINTS.roads.map(r=>({width:r.width,path:r.path.map(([lat,lng])=>this.project(lat,lng))}));
    const noTrees = [field, ...all.map(p => p.poly)];
    // Keep the lawn and approach beside the cafe restroom clear.
    const wc = placed.find(p => p.ids.includes("wc-cafe"));
    if (wc) {
      const {c,u,v} = orientedBox(wc.poly);
      const along = Math.sign(u[0]), across = Math.sign(v[1]);
      noTrees.push([[-7,-2],[14,-2],[14,11],[-7,11]].map(([a,b]) =>
        c.map((n,k) => n + along*a*u[k] + across*b*v[k])));
    }
    const cafe = placed.find(p => campusModelId(p) === "plernfae-cafe");
    if (cafe) {
      // Reserve the space between the storefront and the pedestrian path.
      const {v} = orientedBox(cafe.poly);
      const shift = Math.sign(v[0]) * 8;
      noTrees.push(cafe.poly.map(([x,z]) => [x + shift*v[0], z + shift*v[1]]));
    }
    this.grove=addLandscape(this.buildingGroup,noTrees,roads,box,boundary.outline);
    this.renderer.shadowMap.needsUpdate=true;
    const aprons=[];
    for (const p of all) {
      const isCampus = p.ids.length > 0;
      const showWindows = isCampus && !p.roofOnly && p.style?.windows !== false;
      const wall = new THREE.MeshStandardMaterial({
        roughness: 0.85,
        map: showWindows ? this.tiles.windows : null,
        side: THREE.DoubleSide,
      });
      const roof = new THREE.MeshStandardMaterial({
        roughness: 0.7,
        map: isCampus ? p.roofRise ? this.tiles.panels : this.tiles.paving : null,
        metalness: p.style?.roofType && p.style.roofType !== "flat" ? 0.15 : 0,
        side: THREE.DoubleSide,
      });
      const trim = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
      const group = new THREE.Group();
      group.userData.ids = p.ids;
      const parts = [];
      if (p.open) {
        // nothing to build — the grass is drawn with the ground
      } else if (p.parking) {
        parts.push(new THREE.Mesh(prism(p.parking.slab ?? p.poly,p.parking.slabHeight),roof));
        addParking(group,p);
      } else if (p.roofOnly) {
        // The slab starts at ground level, including where it crosses the lawn edge.
        roof.map = this.tiles.paving;
        parts.push(new THREE.Mesh(prism(p.poly, p.height), roof));
      } else {
        // Walls (group 0 = top cap, hidden under the roof; group 1 = sides).
        const shell=prism(p.poly,p.height);
        if(showWindows) facadeUV(shell,p.height);
        parts.push(new THREE.Mesh(shell, [roof, wall]));
        if (isCampus) {
          // Flat roof = eave slab in the trim colour with the roof colour on top; pitched/arched = roof + trim-coloured ends.
          const flat = !p.roofRise;
          const cover=alignedUV(roofGeometry(p),p.poly,3.5,flat?3.5:3);
          parts.push(new THREE.Mesh(cover, [roof, trim]));
          // A low base band in the trim colour (orange stripes, mint plinth, ...).
          const c = polygonCentroid(p.poly);
          const edge = p.poly.map(([x,z])=>{
            const dx=x-c[0],dz=z-c[1],len=Math.hypot(dx,dz)||1;
            return [x+3.3*dx/len,z+3.3*dz/len];
          });
          const paving=new THREE.ShapeGeometry(new THREE.Shape(edge.map(([x,z])=>new THREE.Vector2(x,-z))));
          paving.rotateX(-Math.PI/2);
          paving.translate(0,0.16,0);
          aprons.push(paving);
          const band = p.poly.map(([x, z]) => {
            const dx = x - c[0];
            const dz = z - c[1];
            const l = Math.hypot(dx, dz) || 1;
            return [x + (dx / l) * 0.12, z + (dz / l) * 0.12];
          });
          parts.push(new THREE.Mesh(prism(band, 0.9, 0), trim));
        }
      }
      const edges = [];
      for (const m of parts) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData.ids = p.ids;
        group.add(m);
        if (!isCampus) continue;
        const e = new THREE.LineSegments(
          new THREE.EdgesGeometry(m.geometry, 30),
          new THREE.LineBasicMaterial({ color: this.palette.edge, transparent: true, opacity: 0.86 })
        );
        m.add(e);
        edges.push(e);
      }
      if (campusModelId(p)) addArchitecture(group, [p]);
      if (p.ids.includes("school-bank")) addBankFront(group,p);
      if (p.ids[0]?.startsWith("wc-")) {
        // Align a recessed-looking double door with the end of the access path.
        const ends = roads.filter(r=>r.path.length).map(r=>r.path.at(-1));
        const sides = p.poly.map(([x,z],i)=>{
          const [x2,z2]=p.poly[(i+1)%p.poly.length];
          const cx=(x+x2)/2, cz=(z+z2)/2;
          return {cx,cz,angle:-Math.atan2(z2-z,x2-x),dist:Math.min(...ends.map(([a,b])=>Math.hypot(cx-a,cz-b)))};
        });
        const side=sides.sort((a,b)=>a.dist-b.dist)[0];
        const door=new THREE.Group();
        door.position.set(side.cx,0,side.cz);
        door.rotation.y=side.angle;
        for(const [x,y,w,h,d,color] of [[0,1.42,2.4,2.55,.36,"#f5fafb"],[-.52,1.3,.96,2.24,.4,"#13526a"],[.52,1.3,.96,2.24,.4,"#13526a"],[0,2.75,2.9,.18,1.4,"#118ca1"]]){
          const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color}));
          part.position.set(x,y,0);
          part.userData.ids=p.ids;
          door.add(part);
        }
        group.add(door);
      }
      this.buildingGroup.add(group);
      const visual = { placed: p, mesh: group, wall, roof, trim, edges };
      this.visuals.push(visual);
      for (const id of p.ids) this.byId.set(id, visual);
    }

    if (aprons.length) {
      const pavement = new THREE.Mesh(mergeGeometries(aprons), new THREE.MeshStandardMaterial({
        color:"#ced2d5",map:this.tiles.paving,roughness:1
      }));
      pavement.receiveShadow=true;
      this.buildingGroup.add(pavement);
      aprons.forEach(g=>g.dispose());
    }

    // Camera limits + the "home" view framing the campus.
    this.bounds = box.clone().expandByScalar(160);
    const center = box.getCenter(new THREE.Vector3());
    const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 120);
    this.home.target.copy(center);
    this.home.camera.set(center.x - size * 0.42, size * 0.90, center.z + size * 0.99);
    this.paintSelection();
    this.dirty = true;
    void loadCampusModels(this, orientedBox, roads);
    return placed;
  }

  // ----- selection / camera ---------------------------------------------------

  setSelected(id, fly = true) {
    this.selected = id;
    this.paintSelection();
    const v = id ? this.byId.get(id) : undefined;
    if (v && fly) {
      const parking = v.placed.parking;
      const [x,z]=parking ? polygonCentroid(v.placed.poly) : [v.placed.anchor.x,v.placed.anchor.z];
      const bank = id === "school-bank";
      const distance=bank ? Math.max(48,31/this.camera.aspect) : parking ? Math.max(66,80/this.camera.aspect) : this.opts.externalGestures ? 130 : 280;
      this.flyTo(new THREE.Vector3(x,0,z), distance,570);
      if(bank) this.tween.camTo.copy(this.tween.to).add(new THREE.Vector3(-.83,.51,.23).normalize().multiplyScalar(distance));
      else if(parking?.outdoor) this.tween.camTo.copy(this.tween.to).add(new THREE.Vector3(-.34,.88,.32).multiplyScalar(distance));
      else if(parking) this.tween.camTo.copy(this.tween.to).add(new THREE.Vector3(-.76,.55,-.35).multiplyScalar(distance));
    }
  }

  /** Base colours: the photo colours (shared/building3dStyles.ts), toned down at night. */
  colorsFor(p) {
    if (!p.style || p.open) {
      const wall = new THREE.Color(this.palette.context);
      const roof = new THREE.Color(this.palette.contextRoof);
      return { wall, roof, trim: roof.clone() };
    }
    const night = this.palette === DARK_PALETTE ? 0.28 : 0;
    const c = hex => new THREE.Color(hex).lerp(new THREE.Color(this.palette.sky), night);
    const roof=c(p.style.roof);
    return { wall: c(p.style.wall), roof, trim: c(p.style.trim ?? p.style.roof) };
  }

  paintSelection() {
    const sel = this.selected ? this.byId.get(this.selected) : undefined;
    for (const v of this.visuals) {
      const active = v === sel;
      const isCampus = v.placed.ids.length > 0;
      const dim = !!sel && !active && isCampus;
      const base = this.colorsFor(v.placed);
      const glow = new THREE.Color(v.placed.accent ?? "#1a73e8");
      if (v.detailModel) { paintDetailedModel(v, active, dim, glow, this.palette === DARK_PALETTE ? new THREE.Color(this.palette.sky) : null); continue; }
      for (const [mat, color] of [
        [v.wall, base.wall],
        [v.roof, base.roof],
        [v.trim, base.trim],
      ]) {
        mat.color.copy(color);
        // The selected building keeps its campus palette but glows in its department colour.
        mat.emissive.copy(active ? glow : new THREE.Color("#000000"));
        mat.emissiveIntensity = active ? 0.03 : 0;
        if(dim) mat.color.multiplyScalar(0.85);
      }
      for (const e of v.edges) {
        const edge = e.material;
        e.visible = active;
        edge.color.copy(glow);
      }
    }
    // Department-coloured ring on the ground around the selected building.
    if (this.halo) {
      disposeObject(this.halo);
      this.halo.removeFromParent();
      this.halo = null;
    }
    if (sel) {
      const c = polygonCentroid(sel.placed.poly);
      const ring = sel.placed.poly.map(([x, z]) => {
        const dx = x - c[0];
        const dz = z - c[1];
        const l = Math.hypot(dx, dz) || 1;
        const gap = sel.placed.parking ? 0 : 0.4;
        return [x + (dx / l) * gap, z + (dz / l) * gap];
      });
      const g = ribbon([...ring, ring[0], ring[1]], sel.placed.parking ? 0.35 : 0.9, 0.3);
      if (g) {
        this.halo = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: this.opts.externalGestures ? "#ffaf15" : (sel.placed.accent ?? "#1a73e8") }));
        this.buildingGroup.add(this.halo);
      }
    }
    this.dirty = true;
  }

  /** Smoothly move the view to look at `target` from `distance` m, keeping the current heading. */
  flyTo(target, distance, ms = 900) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (distance) offset.setLength(distance);
    this.tween = {
      from: this.controls.target.clone(),
      to: target.clone(),
      camFrom: this.camera.position.clone(),
      camTo: target.clone().add(offset),
      t0: performance.now(),
      ms: this.opts.externalGestures && matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : ms,
    };
    this.dirty = true;
  }

  resetView(ms = 900) {
    this.tween = {
      from: this.controls.target.clone(),
      to: this.home.target.clone(),
      camFrom: this.camera.position.clone(),
      camTo: this.home.camera.clone(),
      t0: performance.now(),
      ms: this.opts.externalGestures && matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : ms,
    };
    this.dirty = true;
  }

  /** Look straight down (map-like), keeping the current target. */
  topDown(ms = 700) {
    const t = this.controls.target.clone();
    const d = Math.max(220, this.camera.position.distanceTo(t));
    this.tween = {
      from: t.clone(),
      to: t,
      camFrom: this.camera.position.clone(),
      camTo: t.clone().add(new THREE.Vector3(0, d, 0.01)),
      t0: performance.now(),
      ms: this.opts.externalGestures && matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : ms,
    };
    this.dirty = true;
  }

  zoomBy(factor) {
    const t = this.controls.target;
    const offset = this.camera.position.clone().sub(t);
    const len = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    this.flyTo(t.clone(), len, 300);
  }

  jumpHome() {
    this.controls.target.copy(this.home.target);
    this.camera.position.copy(this.home.camera);
    this.controls.update();
    this.dirty = true;
  }

  /** Compass heading of the camera (0 = looking north), degrees. */
  heading() {
    const d = this.controls.target.clone().sub(this.camera.position);
    return (Math.atan2(d.x, -d.z) * 180) / Math.PI;
  }

  clampTarget() {
    const t = this.controls.target;
    const nearShrine = this.landmark && Math.hypot(t.x-this.landmark.position.x,t.z-this.landmark.position.z)<6;
    this.controls.minDistance = nearShrine ? 1.35 : 45;
    this.controls.maxPolarAngle = nearShrine ? 1.565 : 1.22;
    const nearPlane=nearShrine ? .14 : 3;
    if(this.camera.near!==nearPlane){
      this.camera.near=nearPlane;
      this.camera.updateProjectionMatrix();
    }
    const c = t
      .clone()
      .clamp(
        new THREE.Vector3(this.bounds.min.x, 0, this.bounds.min.z),
        new THREE.Vector3(this.bounds.max.x, nearShrine ? 6.4 : 0, this.bounds.max.z)
      );
    if (!c.equals(t)) {
      const delta = c.clone().sub(t);
      t.add(delta);
      this.camera.position.add(delta);
    }
  }

  // ----- route + walker ---------------------------------------------------------

  setRoute(route, approach, activeStep, showPin = true) {
    if (this.grove && this.grove.visible === !!route) {
      this.grove.visible = !route;
      this.renderer.shadowMap.needsUpdate = true;
    }
    disposeObject(this.routeGroup);
    this.routeGroup.clear();
    this.pulse = null;
    const toXZ = path => path.map(([lat, lng]) => this.project(lat, lng));

    if (approach && approach.length > 1) {
      const geos = dashes(toXZ(approach), 5, 4)
        .map(d => ribbon(d, 2.2, 0.5))
        .filter(g => !!g);
      const merged = geos.length ? mergeGeometries(geos) : null;
      geos.forEach(g => g.dispose());
      if (merged)
        this.routeGroup.add(
          new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color: "#1a73e8", transparent: true, opacity: 0.8 }))
        );
    }
    if (route && route.path.length > 1) {
      const xz = toXZ(route.path);
      const casing = ribbon(xz, 4.4, 0.55);
      const line = ribbon(xz, 2.8, 0.62);
      if (casing) this.routeGroup.add(new THREE.Mesh(casing, new THREE.MeshBasicMaterial({ color: "#ffffff" })));
      if (line) this.routeGroup.add(new THREE.Mesh(line, new THREE.MeshBasicMaterial({ color: "#1a73e8" })));

      if (showPin) {
        const [ex, ez] = xz[xz.length - 1];
        const pin = new THREE.Group();
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35, 0.35, 9, 10),
          new THREE.MeshStandardMaterial({ color: "#ffffff" })
        );
        stem.position.y = 4.5;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(2.4, 24, 16),
          new THREE.MeshStandardMaterial({ color: "#e8563f", emissive: "#e8563f", emissiveIntensity: 0.25 })
        );
        head.position.y = 10;
        head.castShadow = true;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(3, 4.4, 40),
          new THREE.MeshBasicMaterial({ color: "#e8563f", transparent: true, opacity: 0.55, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.5;
        this.pulse = ring;
        pin.add(stem, head, ring);
        pin.position.set(ex, 0, ez);
        this.routeGroup.add(pin);
      }

      const step = activeStep != null ? route.steps[activeStep] : undefined;
      if (step) {
        const [sx, sz] = this.project(step.at[0], step.at[1]);
        const dot = new THREE.Mesh(
          new THREE.CylinderGeometry(2.2, 2.2, 0.5, 28),
          new THREE.MeshBasicMaterial({ color: "#ffffff" })
        );
        const inner = new THREE.Mesh(
          new THREE.CylinderGeometry(1.3, 1.3, 0.6, 28),
          new THREE.MeshBasicMaterial({ color: "#1a73e8" })
        );
        dot.position.set(sx, 0.6, sz);
        inner.position.set(sx, 0.65, sz);
        this.routeGroup.add(dot, inner);
      }
    }
    this.dirty = true;
  }

  /** Fit the whole route on screen (called once when a new route arrives). */
  frameRoute(route) {
    const box = new THREE.Box3();
    for (const [lat, lng] of route.path) {
      const [x, z] = this.project(lat, lng);
      box.expandByPoint(new THREE.Vector3(x, 0, z));
    }
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const dist = THREE.MathUtils.clamp(Math.max(size.x, size.z) * 1.9 / Math.min(1,this.camera.aspect), 140, 700);
    const target = box.getCenter(new THREE.Vector3());
    this.flyTo(target, dist);
    // Return from the low sightseeing angle so buildings cannot hide the route.
    if (this.opts.externalGestures) {
      this.tween.camTo.copy(target).add(new THREE.Vector3(0, dist, 0.01));
    }
  }

  setUser(fix, follow) {
    disposeObject(this.userGroup);
    this.userGroup.clear();
    if (!fix) {
      this.dirty = true;
      return;
    }
    const [x, z] = this.project(fix.lat, fix.lng);
    const acc = new THREE.Mesh(
      new THREE.CircleGeometry(Math.min(Math.max(fix.accuracy, 4), 300), 48),
      new THREE.MeshBasicMaterial({ color: "#1a73e8", transparent: true, opacity: 0.14, depthWrite: false })
    );
    acc.rotation.x = -Math.PI / 2;
    acc.position.set(x, 0.5, z);
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 3, 0.7, 32),
      new THREE.MeshStandardMaterial({ color: "#ffffff" })
    );
    ring.position.set(x, 0.7, z);
    const dot = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.1, 0.9, 32),
      new THREE.MeshStandardMaterial({ color: "#1a73e8", emissive: "#1a73e8", emissiveIntensity: 0.35 })
    );
    dot.position.set(x, 0.8, z);
    this.userGroup.add(acc, ring, dot);
    this.userGroup.userData.anchor = new THREE.Vector3(x, 2, z);
    if (follow) this.flyTo(new THREE.Vector3(x, 0, z), undefined, 600);
    this.dirty = true;
  }

  userAnchor() {
    return this.userGroup.userData.anchor ?? null;
  }

  // ----- picking ---------------------------------------------------------------

  onPointerDown = e => {
    this.down = { x: e.clientX, y: e.clientY };
  };

  onPointerUp = e => {
    const d = this.down;
    this.down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return; // that was a drag
    const id = this.pick(e.clientX, e.clientY);
    if (id) this.opts.onPick?.(id);
  };

  pick(clientX, clientY, all = false) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = ray.intersectObjects(
      this.visuals.filter(v => v.placed.ids.length).map(v => v.mesh),
      true
    );
    if (this.landmark) {
      const hit = ray.intersectObjects(this.landmark.children.filter(child=>child.visible), true)[0];
      if (hit && (!hits.length || hit.distance < hits[0].distance)) {
        focusShrine(this);
        return;
      }
    }
    for (const h of hits) {
      if (h.object.isLineSegments) continue;
      const ids = h.object.userData.ids;
      if (ids?.length) return all ? ids : ids[0];
    }
    return undefined;
  }

  tmp = new THREE.Vector3();

  /** Scene point → CSS pixels inside the canvas; false when it's behind the camera. */
  toScreenXYZ(x, y, z, out) {
    const v = this.tmp.set(x, y, z);
    out.depth = this.camera.position.distanceTo(v);
    v.project(this.camera);
    if (v.z > 1 || v.z < -1) return false;
    const el = this.renderer.domElement;
    out.x = ((v.x + 1) / 2) * el.clientWidth;
    out.y = ((1 - v.y) / 2) * el.clientHeight;
    return true;
  }

  // ----- loop --------------------------------------------------------------------

  loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.onTick?.();
    const now = performance.now();
    if (this.tween) {
      const k = Math.min(1, (now - this.tween.t0) / this.tween.ms);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.controls.target.lerpVectors(this.tween.from, this.tween.to, e);
      this.camera.position.lerpVectors(this.tween.camFrom, this.tween.camTo, e);
      if (k >= 1) this.tween = null;
      this.dirty = true;
    }
    if (this.pulse) {
      const s = 1 + ((now / 1200) % 1) * 0.9;
      this.pulse.scale.setScalar(s);
      this.pulse.material.opacity = 0.6 * (1 - ((now / 1200) % 1));
      this.dirty = true;
    }
    // Damping keeps moving for a moment after the finger lifts; update() returns true while it does.
    if (this.controls.update()) this.dirty = true;
    if (!this.dirty || document.hidden) return;
    this.dirty = false;
    updateShrine(this);
    this.renderer.render(this.scene, this.camera);
    this.onFrame?.();
  };
}

/** True when this browser/PC can draw WebGL at all (old kiosk PCs sometimes can't). */
export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
