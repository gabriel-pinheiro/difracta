import { expect, it } from "vitest";

import { TempoClock } from "./tempo-clock.ts";

it("keeps the last four taps and rephases on every tap", () => {
  let now = 0;
  const clock = new TempoClock(128, () => now);
  for (const [at, bpm] of [
    [50, 128],
    [550, 120],
    [1_100, 60_000 / 525],
    [1_700, 60_000 / 550],
    [2_350, 100],
  ] as const) {
    now = at;
    expect(clock.tap()).toBeCloseTo(bpm);
    expect(clock.beatAt().time).toBe(at);
  }
});

it("restarts the tap series after a pause or outlier and clamps fast taps", () => {
  const clock = new TempoClock(128, () => 0);
  expect(clock.tap(100)).toBe(128);
  expect(clock.tap(600)).toBe(120);
  expect(clock.tap(1_230)).toBe(120);
  expect(clock.beatAt(1_230).time).toBe(1_230);
  expect(clock.tap(1_830)).toBe(100);
  expect(clock.tap(3_831)).toBe(100);
  expect(clock.tap(3_931)).toBe(300);
  expect(clock.tap(3_931)).toBe(300);
});

it("keeps the nearest beat's count on Tap", () => {
  const clock = new TempoClock(120, () => 0);
  expect(clock.beatAt().count).toBe(1);
  expect(clock.tap(1_290)).toBe(120);
  expect(clock.beatAt(1_290)).toMatchObject({ time: 1_290, count: 4 });
  expect(clock.nextBeat(1_290).count).toBe(1);
});

it("makes each Resync beat 1 at the current BPM across different intervals", () => {
  const clock = new TempoClock(120, () => 0);
  for (const at of [650, 1_250, 1_550, 1_550, 4_200]) {
    clock.resync(at);
    expect(clock.bpm).toBe(120);
    expect(clock.beatAt(at)).toEqual({ index: 0, time: at, count: 1 });
    expect(clock.nextBeat(at)).toEqual({ index: 1, time: at + 500, count: 2 });
  }
});

it("keeps the previous Tap and its interval history through Resync", () => {
  const clock = new TempoClock(128, () => 0);
  clock.tap(100);
  expect(clock.tap(600)).toBe(120);
  clock.resync(750);
  clock.resync(900);
  expect(clock.bpm).toBe(120);
  expect(clock.tap(1_150)).toBeCloseTo(60_000 / 525);
});

it("keeps the most recent beat as the anchor when BPM is set", () => {
  let now = 100;
  const clock = new TempoClock(120, () => now);
  now = 775;
  clock.setBpm(150);
  expect(clock.beatAt()).toMatchObject({ time: 600, count: 2 });
  expect(clock.nextBeat()).toMatchObject({ time: 1_000, count: 3 });
});

it("finds the next strictly future fire time for a beat fraction or multiple", () => {
  const clock = new TempoClock(120, () => 100);
  expect(clock.nextEventTime(0.5, 100)).toBe(250);
  expect(clock.nextEventTime(0.5, 100, 250)).toBe(500);
  expect(clock.nextEventTime(2, -150)).toBe(250);
  expect(clock.nextEventTime(2, 100)).toBe(1_000);
  expect(() => clock.nextEventTime(0, 0)).toThrow(RangeError);
});

it("steps past a fractional grid point whose quotient rounds below its index", () => {
  const clock = new TempoClock(120, () => 100);
  const first = clock.nextEventTime(1 / 6, 0);
  expect(clock.nextEventTime(1 / 6, 0, first)).toBe(100 + 2 * (500 * (1 / 6)));
});
