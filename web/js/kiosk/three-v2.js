import { CampusScene, LIGHT_PALETTE, DARK_PALETTE } from "../campus3d.js";
import { Vector3 } from "three";
export function create(canvas, { center, frame, tick, fail, places, dark }) {
  const scene = new CampusScene(canvas, {
    externalGestures: true,
    origin: center,
    palette: dark ? DARK_PALETTE : LIGHT_PALETTE,
    shadows: true,
  });
  const { controls, camera, renderer } = scene;
  scene.setBuildings(places);
  scene.jumpHome();
  const lite = matchMedia("(max-width:860px)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1 : 1.5));
  const stats = (window.mapStats = { frames: 0 });
  let last = 0,
    slow = 0;
  scene.onFrame = () => {
    const now = performance.now();
    if (last && now - last > 44 && now - last < 250) slow++;
    if (slow >= 12 && renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = false;
      renderer.setPixelRatio(1);
      scene.invalidate();
    }
    last = now;
    const { calls, triangles } = renderer.info.render;
    Object.assign(stats, {
      calls,
      triangles,
      ...renderer.info.memory,
      frames: stats.frames + 1,
      shadows: renderer.shadowMap.enabled,
    });
    frame();
  };
  scene.onTick = tick;
  canvas.addEventListener("webglcontextlost", fail, { once: true });
  const up = new Vector3(0, 1, 0);
  return {
    setDark(value) {
      scene.setPalette(value ? DARK_PALETTE : LIGHT_PALETTE);
    },
    resize() {
      scene.resize(canvas.clientWidth, canvas.clientHeight);
    },
    project({ x, y, z }, id) {
      // Nearby labels otherwise float over the figure even behind the stone screen.
      if (id && scene.landmark && scene.camera.position.distanceTo(scene.landmark.position) < 24
        && controls.target.distanceTo(scene.landmark.position) < 7) return null;
      const visual = scene.byId.get(id);
      if (visual?.detailModel) y = visual.placed.anchor.y;
      let out = {};
      return scene.toScreenXYZ(x, y + 1, z, out) ? [out.x, out.y] : null;
    },
    pick(x, y) {
      return scene.pick(x, y, true);
    },
    cancel() {
      scene.tween = null;
    },
    follow(x, z, span = 0) {
      // A steep north-up view keeps corners visible above the building fronts. `span`: how wide
      // an area must fit (a route step and the next turn), so the buildings around show too.
      const target = new Vector3(x, 0, z);
      const distance = Math.min(420, Math.max(Math.min(205, 125 / Math.min(1, camera.aspect)), (span * 1.5) / Math.min(1, camera.aspect)));
      scene.flyTo(target, distance, 520);
      scene.tween.camTo
        .copy(target)
        .add(new Vector3(0, distance * 0.96, distance * 0.28));
    },
    move(act, t) {
      if (act === "reset") return scene.resetView(480);
      if (act === "top") return scene.topDown(450);
      scene.tween = null;
      const goal = controls.target,
        delta = camera.position.clone().sub(goal);
      const length = delta.length();
      if (act === "tour") {
        const tilt = Math.atan2(delta.y, Math.hypot(delta.x, delta.z));
        const angle = tilt + (0.44 - tilt) * (1 - Math.exp(-2 * t));
        const yaw = Math.atan2(delta.x, delta.z) + t * 0.145;
        delta
          .set(
            Math.sin(yaw) * Math.cos(angle),
            Math.sin(angle),
            Math.cos(yaw) * Math.cos(angle)
          )
          .multiplyScalar(length);
      } else if (["cw", "ccw"].includes(act))
        delta.applyAxisAngle(up, (act === "cw" ? 1 : -1) * t * 1.45);
      else if (["in", "out"].includes(act))
        delta.setLength(
          Math.min(
            850,
            Math.max(controls.minDistance, length * Math.exp(t * (act === "in" ? -1.35 : 1.35)))
          )
        );
      else {
        const right = new Vector3()
          .setFromMatrixColumn(camera.matrixWorld, 0)
          .normalize();
        const dir = ["up", "down"].includes(act) ? right.cross(up) : right;
        goal.addScaledVector(
          dir,
          length * 0.56 * t * (["up", "left"].includes(act) ? -1 : 1)
        );
      }
      camera.position.copy(goal).add(delta);
      scene.clampTarget();
      scene.invalidate();
    },
    snapshot() {
      return {position:camera.position.clone(), target:controls.target.clone()};
    },
    restore(view) {
      scene.tween = null;
      camera.position.copy(view.position);
      controls.target.copy(view.target);
      controls.update();
      scene.invalidate();
    },
    update(id, route) {
      // The kiosk uses a screen-aligned mascot instead of the sphere.
      scene.setRoute(route, undefined, undefined, false);
      scene.setSelected(id, !route);
      if (route) scene.frameRoute(route);
      else if (!id) scene.resetView(480);
    },
    destroy() {
      canvas.removeEventListener("webglcontextlost", fail);
      scene.dispose();
      renderer.forceContextLoss();
    },
  };
}
