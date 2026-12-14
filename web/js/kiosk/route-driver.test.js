import { expect, it, vi } from "vitest";
import { makeTrack, routeDriver } from "./route-driver.js";

it("keeps the rider at the live GPS fix until the walker moves", () => {
  const layers = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", {
    createElement: () => ({ style: {}, dataset: {}, setAttribute() {} }),
  });
  try {
    const guide = routeDriver(
      { append: (...items) => layers.push(...items) },
      (lat, lng) => [lng * 10000, lat * 10000]
    );
    const camera = { project: ({ x, z }) => [x, z] };
    const progress = { along: 0, fix: { lat: 0.02, lng: 0.011 } };
    guide.start(
      {
        path: [
          [0.02, 0.01],
          [0.02, 0.05],
        ],
      },
      true
    );
    const rider = layers[1];
    guide.draw(camera, 1000, progress);
    expect(rider.dataset.pose).toBe("guide");
    expect(rider.style.transform).toContain("translate(110px,200px)");
    guide.draw(camera, 60000, progress);
    expect(rider.style.transform).toContain("translate(110px,200px)");
    guide.draw(camera, 61000, { ...progress, fix: { lat: 0.02, lng: 0.025 } });
    expect(rider.style.transform).toContain("translate(250px,200px)");
    guide.draw(camera, 62000, null);
    expect(rider.hidden).toBe(true);
    guide.draw(camera, 63000, { ...progress, arrived: true });
    expect(rider.dataset.pose).toBe("finish");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("drives around turns by distance and stops at the last point", () => {
  const track = makeTrack(
    [
      [0, 0],
      [0, 0],
      [0, 0.001],
      [0.003, 0.001],
    ],
    (lat, lng) => [lng, lat]
  );
  expect(track.at(0)).toMatchObject({ x: 0, z: 0 });
  expect(track.at(track.length / 2).x).toBe(0.001);
  expect(track.at(track.length / 2).z).toBeCloseTo(0.001, 5);
  expect(track.at(track.length + 5)).toMatchObject({ x: 0.001, z: 0.003 });
});
