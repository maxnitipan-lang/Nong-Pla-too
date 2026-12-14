import { Vector3 } from "three";

// Retain the small model while the visitor is browsing the campus.
// Keep both levels in the same coordinate frame so the shrine never jumps.
export function updateShrine(scene) {
  const shrine = scene.landmark;
  if (!shrine) return;
  const distance = scene.camera.position.distanceTo(shrine.position);
  const data = shrine.userData;
  if (distance < 46 && data.request) {
    const request = data.request;
    data.request = null;
    request();
  }
  if (!data.detail) return;
  const close = distance < 52;
  if (data.detail.visible === close) return;
  data.detail.visible = close;
  data.overview.visible = !close;
  scene.renderer.shadowMap.needsUpdate = true;
}

// First tap frames the whole shrine, a second frames the figure, a third the face.
export function focusShrine(scene) {
  const { landmark, camera, controls } = scene;
  const near = controls.target.distanceTo(landmark.position) < 6;
  const distance = camera.position.distanceTo(controls.target);
  const full = Math.max(13.5, 11.6 / camera.aspect);
  const figure = Math.max(5.85, 3.3 / camera.aspect);
  const face = Math.max(2.28, 1.9 / camera.aspect);
  const d =
    !near || distance > full * 1.12 || distance < figure * 0.77
      ? full
      : distance > figure * 1.22
        ? figure
        : face;
  const target = landmark.position.clone();
  target.y += d === full ? 3.49 : d === figure ? 3.68 : 4.86;
  const front = new Vector3(0, 0, 1).applyQuaternion(landmark.quaternion);
  if (d !== full) target.addScaledVector(front, -0.33);
  scene.flyTo(target, d, 750);
  front.y = d === full ? 0.114 : 0.034;
  scene.tween.camTo.copy(target).addScaledVector(front.normalize(), d);
}
