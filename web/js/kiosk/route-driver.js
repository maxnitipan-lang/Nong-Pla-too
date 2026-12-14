import { distanceM } from "/shared/walkNetwork.js";

// Measure along each leg so short turns take proportionately less time.
export function makeTrack(path, project) {
  let length = 0;
  const points = path.map(([lat, lng], i) => {
    if (i)
      length += distanceM(
        { lat: path[i - 1][0], lng: path[i - 1][1] },
        { lat, lng }
      );
    const [x, z] = project(lat, lng);
    return { x, z, m: length };
  });
  function at(m) {
    const i = points.findIndex(p => p.m > m);
    if (i < 0) return points.at(-1);
    if (!i) return points[0];
    const a = points[i - 1],
      b = points[i],
      t = (m - a.m) / (b.m - a.m);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }
  return { length, at };
}

export function routeDriver(surface, project) {
  const mascot = document.createElement("div");
  mascot.className = "route-driver";
  mascot.hidden = true;
  mascot.setAttribute("aria-hidden", "true");
  mascot.innerHTML =
    '<img src="/mascots/greeting-small.webp" alt=""><img class="rider" src="/mascots/rider.jpg" alt=""><img src="/mascots/jump.webp" alt="">';
  const destination = document.createElement("div");
  destination.className = "route-destination";
  destination.hidden = true;
  destination.innerHTML = '<img src="/mascots/greeting-small.webp" alt="">';
  surface.append(destination, mascot);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let track,
    live,
    begin,
    duration,
    meters,
    face = 1;
  function start(route, gps, replay = false) {
    destination.hidden = mascot.hidden = true;
    track = route?.path?.length ? makeTrack(route.path, project) : null;
    if (!track) return;
    live = gps;
    begin = performance.now() + 2250;
    duration = Math.min(22000, Math.max(6000, track.length * 65));
    meters = gps ? null : reduced.matches && !replay ? track.length : 0;
    face = 1;
  }
  function draw(camera, now, progress) {
    if (!track || (live && !progress)) {
      destination.hidden = mascot.hidden = true;
      return;
    }
    if (live) {
      meters = progress.arrived ? track.length : progress.along;
    } else
      meters =
        Math.min(1, Math.max(0, (now - begin) / duration)) * track.length;
    const screen = m => camera.project({ ...track.at(m), y: 0 });
    // A live companion stays with the same GPS fix as the blue dot, even
    // when the walker pauses or steps away from the planned path.
    const arrived = live ? progress.arrived : meters >= track.length - 0.01;
    let pos = screen(meters);
    if (live && !arrived) {
      const [x, z] = project(progress.fix.lat, progress.fix.lng);
      pos = camera.project({ x, y: 0, z });
    }
    const end = screen(track.length);
    destination.hidden =
      !end ||
      arrived ||
      (pos && Math.hypot(end[0] - pos[0], end[1] - pos[1]) < 76);
    if (!destination.hidden)
      destination.style.transform =
        "translate(" + end[0] + "px," + end[1] + "px) translate(-50%,-100%)";
    mascot.hidden = !pos;
    if (!pos) return;
    const moving = !arrived && (live || now > begin);
    const pose = arrived ? "finish" : moving ? "guide" : "start";
    if (mascot.dataset.pose !== pose) mascot.dataset.pose = pose;
    const ahead = screen(Math.min(track.length, meters + 2));
    if (ahead && Math.abs(ahead[0] - pos[0]) > 0.4)
      face = Math.sign(ahead[0] - pos[0]);
    let offset = live ? (pos[1] < 90 ? "15px" : "calc(-100% - 13px)") : "-100%";
    // Keep the character centred on the line even near the top of the map.
    offset = `max(${offset}, ${8 - pos[1]}px)`;
    mascot.style.transform =
      "translate(" +
      pos[0] +
      "px," +
      pos[1] +
      "px) translate(-50%," +
      offset +
      ") scaleX(" +
      (moving ? face : 1) +
      ")";
  }
  return { start, draw };
}
