import { FOOTBALL_FIELD, pitchMarkings } from "/shared/campusAreas.js";
import { campusBoundary, pointInPolygon } from "./placement.js";
const clamp = (x, l, h) => Math.max(l, Math.min(x, h));
const extent = (pts, w, h) => {
  const xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]),
    l = Math.min(...xs),
    r = Math.max(...xs),
    u = Math.min(...ys),
    b = Math.max(...ys);
  return {
    x: (l + r) / 2,
    y: (u + b) / 2,
    z: Math.min(
      (w - 75) / Math.max(100, r - l),
      (h - 85) / Math.max(100, b - u)
    ),
    a: 0,
  };
};
export function flat(
  canvas,
  { foot, placed, context, project, frame, tick, dark }
) {
  let ctx = canvas.getContext("2d"),
    w,
    h,
    home,
    view,
    dest,
    route,
    id,
    raf,
    dirty = true;
  const line = p => p.map(x => project(...x));
  const boundary = campusBoundary(project);
  const roads = foot.roads.map(r => ({ ...r, path: line(r.path) })),
    field = line(FOOTBALL_FIELD),
    marks = pitchMarkings().map(line);
  const focus = v => {
    dest = v;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) view = { ...v };
    dirty = true;
  };
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    home = extent(
      placed.flatMap(p => p.poly),
      w,
      h
    );
    if (!view) view = { ...home };
    dirty = true;
  }
  function screen([x, y]) {
    let c = Math.cos(view.a),
      s = Math.sin(view.a);
    x -= view.x;
    y -= view.y;
    return [w / 2 + (x * c - y * s) * view.z, h / 2 + (x * s + y * c) * view.z];
  }
  function draw(points, fill, stroke, size = 1) {
    ctx.beginPath();
    for (let p of points) ctx.lineTo(...screen(p));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = size;
      ctx.stroke();
    }
  }
  function render() {
    raf = requestAnimationFrame(render);
    tick();
    if (dest) {
      let diff = 0;
      for (let k of ["x", "y", "z", "a"]) {
        let n = dest[k] - view[k];
        diff += Math.abs(n);
        view[k] += n * 0.19;
      }
      if (diff < 0.008) {
        view = { ...dest };
        dest = null;
      }
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    ctx.fillStyle = dark ? "#153342" : "#dcefe5";
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = ctx.lineJoin = "round";
    draw(boundary.outline, dark ? "#194438" : "#c2e2b1");
    for (let p of context)
      draw(p.poly, dark ? "#2a485a" : "#eaf2f1", dark ? "#35566c" : "#cfdfde");
    for (const r of roads.filter(r => r.kind === "walkway"))
      draw(
        r.path,
        null,
        dark ? "#f3c797" : "#ddab78",
        (r.width + 0.6) * view.z
      );
    for (const r of roads.filter(r => r.kind === "walkway"))
      draw(r.path, null, dark ? "#ceaa80" : "#fff0d3", r.width * view.z);
    for (let r of roads.filter(r => r.kind !== "walkway"))
      draw(r.path, null, dark ? "#66849b" : "#ffffff", r.width * view.z);
    draw(field, dark ? "#25705c" : "#89cea2");
    marks.forEach(m => draw(m, null, "#f4fff9", 1.3));
    for (const run of boundary.runs) {
      draw(
        run,
        null,
        dark ? "#143445" : "#fff9e6",
        Math.max(2.6, view.z * 0.64)
      );
      draw(
        run,
        null,
        dark ? "#94c4ca" : "#436678",
        Math.max(1.25, view.z * 0.29)
      );
    }
    draw(
      boundary.gates[1],
      null,
      dark ? "#a1c3d2" : "#204559",
      Math.max(2, view.z * 0.3)
    );
    for (const gate of boundary.gates) {
      for (const end of gate) {
        ctx.beginPath();
        ctx.arc(...screen(end), Math.max(1.8, view.z * 0.65), 0, 2 * Math.PI);
        ctx.fillStyle = "#ca8b29";
        ctx.fill();
      }
    }

    for (let p of placed) {
      const sel = p.ids.includes(id);
      if (p.open) continue;
      if (p.parking) {
        draw(
          p.poly,
          dark ? "#39516a" : "#d5dde1",
          sel ? "#ec901e" : "#8d9baf",
          sel ? 3 : 1
        );
        for (const row of p.parking.rows)
          draw(
            row.outline,
            sel ? "#ffd379" : dark ? "#25648e" : "#5999c4",
            "#eef9ff",
            1
          );
        continue;
      }

      ctx.shadowColor = "#50768540";
      ctx.shadowOffsetY = 3;
      draw(
        p.poly,
        p.style?.roof ?? (dark ? "#286286" : "#accbdc"),
        sel ? "#ffae23" : dark ? "#bdd1dd" : "#f9fcff",
        sel ? 3 : 1.2
      );
      ctx.shadowColor = "transparent";
    }
    if (route) {
      const path = line(route.path);
      draw(path, null, "white", 10);
      draw(path, null, "#1266de", 6);

    }
    frame();
  }
  function pan(dx, dy, z = 1, a = 0) {
    dest = null;
    let c = Math.cos(view.a),
      s = Math.sin(view.a);
    view.x = clamp(view.x + (dx * c + dy * s) / view.z, -220, 220);
    view.y = clamp(view.y + (dy * c - dx * s) / view.z, -220, 220);
    view.z = clamp(view.z * z, home.z * 0.7, home.z * 6);
    view.a += a;
    dirty = true;
  }
  resize();
  render();
  return {
    resize,
    setDark(value) {
      dark = value;
      dirty = true;
    },
    pan,
    follow(x, z, span = 0) {
      focus({ x, y: z, z: Math.min(w, h) / Math.max(105, span * 1.5), a: 0 });
    },
    cancel() {
      dest = null;
    },
    destroy() {
      cancelAnimationFrame(raf);
    },
    project: ({ x, z }) => screen([x, z]),
    pick(x, y) {
      let r = canvas.getBoundingClientRect(),
        pt = [x - r.left, y - r.top];
      return placed.find(p =>
        pointInPolygon(pt, p.open ? field.map(screen) : p.poly.map(screen))
      )?.ids;
    },
    move(act, t) {
      let d = t * h * 0.65;
      if (act === "top" || act === "reset") return focus(home);
      pan(
        act === "left" ? -d : act === "right" ? d : 0,
        act === "up" ? -d : act === "down" ? d : 0,
        Math.exp((act === "in" ? 1 : act === "out" ? -1 : 0) * t * 1.7),
        (act === "cw" ? 1 : act === "ccw" ? -1 : 0) * t * 1.6
      );
    },
    snapshot: () => ({ ...view }),
    restore(saved) {
      view = { ...saved };
      focus(saved);
    },
    update(next, r) {
      id = next;
      route = r;
      let p = placed.find(b => b.ids.includes(id));
      if (r) focus(extent(line(r.path), w, h));
      else if (p)
        focus({ ...view, x: p.anchor.x, y: p.anchor.z, z: home.z * 2.25 });
      else focus(home);
    },
  };
}
