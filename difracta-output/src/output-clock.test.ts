import { settings } from "@difracta/core";
import { expect, it } from "vitest";

import { OutputClock } from "./output-clock.ts";

const grid = {
  bpm: 120,
  nextBeatAtMs: 6_000,
  nextBeatIndex: 0,
  nextBeatInMs: 25,
  nextCount: 1,
};

it("measures runtime phase with symmetric transit and applies signed lookahead", () => {
  const clock = new OutputClock();
  // Runtime is 5 seconds ahead, with 10 ms transit and 5 ms handling.
  clock.record(0, 25, 5_010, 5_015);
  expect(clock.beatAt(900, grid, 100)).toBe(0);
  expect(clock.beatAt(900, grid, -100)).toBe(-0.4);
  expect(clock.beatAt(1_050, grid, 0)).toBe(0.1);
  // A periodic refresh names another point on the very same grid.
  expect(
    clock.beatAt(1_050, { ...grid, nextBeatIndex: 4, nextBeatAtMs: 8_000 }, 0),
  ).toBeCloseTo(0.1);
});

it("favors clean samples, then refreshes after expiry or reconnect", () => {
  const clock = new OutputClock();
  const { sampleLifetimeMs, maxRoundTripMs } = settings.live.clock;
  expect(clock.beatAt(0, grid, 0)).toBeNull();
  clock.record(0, maxRoundTripMs + 5, 10, 10);
  expect(clock.beatAt(200, grid, 0)).toBeNull();
  clock.record(200, 204, 5_202, 5_202);
  clock.record(300, 360, 5_302, 5_302);
  expect(clock.beatAt(1_000, grid, 0)).toBe(0);
  expect(clock.beatAt(sampleLifetimeMs + 205, grid, 0)).toBeCloseTo(
    (sampleLifetimeMs - 823) / 500,
  );
  expect(clock.beatAt(sampleLifetimeMs + 361, grid, 0)).toBeNull();
  clock.record(16_000, 16_004, 25_002, 25_002);
  expect(clock.beatAt(16_005, grid, 0)).not.toBeNull();
  clock.reset();
  expect(clock.beatAt(16_005, grid, 0)).toBeNull();
});
