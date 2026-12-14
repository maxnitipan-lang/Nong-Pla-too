import {
  currentStepIndex,
  distanceM,
  locateOnPath,
  snapToNetwork,
} from "/shared/walkNetwork.js";
import { network, routeTo } from "./data-v2.js";

// A position far from campus is not a walking route. Never draw an approach
// straight through the surrounding buildings or send the fix off the device.
export function walkUpdate(id, fix, previous) {
  if (!Number.isFinite(fix.accuracy) || fix.accuracy > 35)
    return { error: "weak" };
  const near = snapToNetwork(network, fix);
  if (!near) return { error: "missing" };
  if (near.distance > 45) return { error: "outside" };
  let route = previous?.route;
  let location = route && locateOnPath(route.path, fix);
  const reroute = !!route && location.offBy > Math.max(22, fix.accuracy + 8);
  if (!route || reroute) {
    route = routeTo(fix, id);
    if (!route || route.offCampus) return { error: "missing" };
    location = locateOnPath(route.path, fix);
  }
  const [lat, lng] = route.path.at(-1);
  const toDoor = distanceM(fix, { lat, lng });
  const arrived = toDoor <= 12 && fix.accuracy <= 20;
  if (!arrived && toDoor <= 12) return { error: "weak" };
  const along = location.along;
  const remaining = arrived
    ? 0
    : Math.ceil(Math.max(toDoor, route.distance - along));
  const index = arrived
    ? route.steps.length - 1
    : Math.max(
        0,
        Math.min(route.steps.length - 2, currentStepIndex(route.steps, along))
      );
  const step = route.steps[index],
    next = route.steps[index + 1];
  const until =
    next && next.maneuver !== "arrive"
      ? Math.max(1, Math.round(next.startAlong - along))
      : remaining;
  return { fix, route, along, reroute, arrived, remaining, index, step, next, until };
}
