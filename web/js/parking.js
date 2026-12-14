import * as T from "three";

// Small-scale illustrative model. Dimensions are in metres, relative to the gate.
// Batch all vehicles, roof sections and markings by geometry, not by car.
export function addParking(parent, lot) {
  const { x, z, angle, rows, pitch } = lot.parking;
  const pad = new T.Group();
  pad.name = lot.parking.outdoor ? "Building 10 parking" : "Covered parking";
  pad.position.set(x, lot.parking.slabHeight, z);
  pad.rotation.y = angle;
  parent.add(pad);
  const ivory = "#f6fbff",
    blue = "#3776ac",
    dark = "#24475f",
    yellow = "#ffbf31";
  const boxes = [],
    wheels = [],
    leaves = [];
  const place = new T.Object3D();
  let base = new T.Matrix4();
  function piece(list, x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) {
    place.position.set(x, y, z);
    place.scale.set(w, h, d);
    place.rotation.set(rx, ry, rz, "YXZ");
    place.updateMatrix();
    list.push([place.matrix.clone().premultiply(base), new T.Color(color)]);
  }
  const box = (...args) => piece(boxes, ...args);
  function batch(shape, items) {
    const mesh = new T.InstancedMesh(
      shape,
      new T.MeshStandardMaterial({ roughness: 0.8 }),
      items.length
    );
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.ids = lot.ids;
    pad.add(mesh);
  }
  const paints = [
    "#ef6353",
    "#f7f9fd",
    "#0e8295",
    "#f7b43a",
    "#b8cbda",
    "#365f9b",
    "#eef6ef",
  ];
  function car(x, front, index) {
    const row = base;
    base = row
      .clone()
      .multiply(new T.Matrix4().makeTranslation(x, 0, 0))
      .multiply(new T.Matrix4().makeRotationY(front > 0 ? 0 : Math.PI));
    const paint = paints[index % paints.length],
      glass = "#163e54",
      rubber = "#1f2a33";
    box(0, 0.53, 0, 1.77, 0.62, 4.08, paint);
    box(0, 0.82, -0.04, 1.72, 0.18, 3.9, paint);
    box(0, 1.14, -0.24, 1.59, 0.57, 1.96, glass);
    box(0, 1.46, -0.25, 1.61, 0.12, 2.06, paint);
    for (const sign of [-1, 1]) {
      box(0, 1.14, -0.24 + sign * 1.07, 1.57, 0.13, 0.91, glass, sign * 0.72);
      box(sign * 0.8, 1.15, -0.22, 0.06, 0.58, 0.08, paint);
      box(sign * 0.57, 0.61, 2.045, 0.46, 0.17, 0.05, "#fff2bc");
      box(sign * 0.61, 0.62, -2.045, 0.41, 0.2, 0.05, "#b93225");
      for (const axle of [-1.28, 1.28]) {
        piece(
          wheels,
          sign * 0.84,
          0.325,
          axle,
          0.325,
          0.21,
          0.325,
          rubber,
          0,
          0,
          Math.PI / 2
        );
        piece(
          wheels,
          sign * 0.95,
          0.325,
          axle,
          0.17,
          0.03,
          0.17,
          "#c8d9e6",
          0,
          0,
          Math.PI / 2
        );
      }
    }
    box(0, 0.43, 2.055, 0.78, 0.16, 0.04, rubber);
    box(0, 0.44, -2.055, 0.45, 0.18, 0.045, ivory);
    base = row;
  }
  if (lot.parking.outdoor) {
    for (const [i, row] of rows.entries()) {
      base.makeTranslation(row.x, 0, row.z);
      for (const side of [-1, 1])
        box((side * pitch) / 2, 0.02, 0, 0.1, 0.04, 4.8, ivory);
      box(0, 0.02, -row.front * 2.4, pitch, 0.04, 0.1, ivory);
      box(0, 0.09, -row.front * 1.86, 1.5, 0.18, 0.19, yellow);
      if ([0, 2, 3, 5, 7, 8, 11].includes(i))
        car(0, row.front, i + Math.floor(i / 6));
    }
    base.identity();
    for (const dir of [-1, 1]) {
      box(dir * 4.6, 0.02, 0, 2.3, 0.04, 0.2, ivory);
      for (const s of [-1, 1])
        box(
          dir * 5.36,
          0.02,
          s * 0.34,
          1.1,
          0.04,
          0.2,
          ivory,
          0,
          dir * s * 0.75
        );
    }
    base.makeTranslation(-7.8, 0, 2.12);
  } else {
    coveredLot();
  }
  function coveredLot() {
    for (const [lane, row] of rows.entries()) {
      base = new T.Matrix4()
        .makeRotationY(-row.angle)
        .setPosition(row.x, 0, row.z);
      const length = row.covered * pitch,
        mid = length / 2;
      for (let k = 0; k <= row.count; k++) {
        box(k * pitch, 0.025, 0, 0.085, 0.05, 5.12, ivory);
        if (k === row.count) break;
        const x = (k + 0.5) * pitch;
        box(x, 0.09, -row.front * 2.28, 1.42, 0.18, 0.2, yellow);
        for (const s of [-1, 1])
          box(x + s * 0.41, 0.185, -row.front * 2.28, 0.23, 0.025, 0.21, dark);
        if ((k + lane * 3) % 4 !== 1 && !(lane === 1 && k < 3))
          car(x, row.front, k * 2 + lane);
      }
      // Slender steel portal frames with raised feet and a continuous ridge.
      for (let i = 0; i <= row.covered; i++) {
        if (i % 2 && i !== row.covered) continue;
        const u = i * pitch;
        for (const s of [-1, 1]) {
          box(u, 1.66, s * 2.16, 0.17, 3.32, 0.18, ivory);
          box(u, 0.32, s * 2.16, 0.28, 0.64, 0.3, dark);
          box(u, 0.64, s * 2.16, 0.29, 0.14, 0.31, yellow);
          box(u, 3.57, s * 1.28, 0.14, 0.17, 2.68, ivory, s * 0.24);
        }
        box(u, 3.22, 0, 0.16, 0.18, 4.56, dark);
        box(u, 3.56, 0, 0.13, 0.7, 0.13, ivory);
      }
      for (const s of [-1, 1]) {
        box(mid, 3.18, s * 2.19, length + 0.24, 0.23, 0.17, dark);
        box(mid, 3.72, s * 1.31, length + 0.48, 0.13, 2.72, blue, s * 0.24);
        box(mid, 3.36, s * 2.63, length + 0.53, 0.22, 0.12, ivory);
        for (const end of [-0.26, length + 0.26])
          box(end, 3.68, s * 1.31, 0.12, 0.2, 2.74, ivory, s * 0.24);
        for (let i = 0; i < row.covered * 4; i++)
          box(
            ((i + 0.5) * pitch) / 4,
            3.8,
            s * 1.31,
            0.047,
            0.055,
            2.68,
            "#619ec8",
            s * 0.24
          );
        for (let i = 0; i < row.covered; i += 3)
          box(
            (i + 0.5) * pitch,
            3.805,
            s * 1.31,
            0.43,
            0.032,
            2.53,
            "#85c4d6",
            s * 0.24
          );
      }
      box(mid, 4.08, 0, length + 0.55, 0.14, 0.23, "#99c7dd");
    }
    base = new T.Matrix4();
    // Main driveway, pedestrian crossing and two planter islands.
    for (let k = 0; k < 8; k++)
      box(5 + k * 0.75, 0.035, 17.65, 0.38, 0.055, 5.45, ivory);
    for (let x = 13; x < 48; x += 3)
      box(x, 0.035, 19.2, 1.55, 0.05, 0.115, yellow);
    for (const x of [16, 34]) {
      box(x, 0.04, 17.12, 2.6, 0.055, 0.25, ivory);
      for (const s of [-1, 1])
        box(
          x + 0.88,
          0.045,
          17.12 + s * 0.38,
          1.21,
          0.06,
          0.23,
          ivory,
          0,
          s * 0.7
        );
    }
    for (const [u, v] of [
      [10.15, 11.86],
      [48, 23.3],
    ]) {
      box(u, 0.2, v, 2.4, 0.4, 3.7, ivory);
      box(u, 0.42, v, 2.12, 0.08, 3.42, "#519766");
      for (const offset of [-1, 0, 1])
        piece(
          leaves,
          u,
          0.75,
          v + offset,
          0.88,
          0.72,
          0.84,
          offset ? "#60ab65" : "#429057"
        );
    }
    // A low curb faces the highway, with a break at the pedestrian crossing.
    for (let i = 0; i < 40; i++)
      box(11.5 + i, 0.14, 9.37, 1, 0.28, 0.26, i % 2 ? ivory : dark);
    for (let i = 0; i < 14; i++)
      piece(
        leaves,
        12.5 + i * 2.8,
        0.54,
        8.63,
        1.43,
        0.66,
        0.64,
        i % 2 ? "#469861" : "#65a85a"
      );
    base.makeRotationY(-Math.PI / 2).setPosition(9.6, 0, 13.85);
  }
  // Both sides of the entrance sign have a raised P.
  box(0, 1.54, 0, 0.17, 3.08, 0.17, dark);
  box(0, 3.1, 0, 2.32, 2.4, 0.18, ivory);
  for (const s of [-1, 1]) {
    box(0, 3.1, s * 0.11, 2.12, 2.2, 0.08, "#0859a2");
    box(-s * 0.42, 3.1, s * 0.17, 0.25, 1.56, 0.06, ivory);
    for (const y of [3.76, 3.04]) box(0, y, s * 0.17, 1, 0.24, 0.06, ivory);
    box(s * 0.41, 3.4, s * 0.17, 0.24, 0.8, 0.06, ivory);
  }
  batch(new T.BoxGeometry(), boxes);
  batch(new T.CylinderGeometry(1, 1, 1, 10), wheels);
  if (leaves.length) batch(new T.DodecahedronGeometry(1, 0), leaves);
}
