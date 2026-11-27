import { describe, expect, it } from "vitest";

import {
  alignedPosition,
  chaseRate,
  syncClip,
  syncedSpeed,
} from "./video-sync.ts";

describe("tempo sync arithmetic", () => {
  it("snaps Speed in powers of two by ratio", () => {
    expect([0.0625, 0.6, 1.3, 2.8, 3, 16].map(syncedSpeed)).toEqual([
      0.25, 0.5, 1, 2, 4, 4,
    ]);
  });

  it("uses exact clip duration and First Beat at each snap, including before Resync", () => {
    const clip = syncClip({ beats: 16, firstBeat: 0.25 }, 8.25, 150, 0.6)!;
    expect(clip.rate).toBeCloseTo((8.25 * 150) / 16 / 60 / 2);
    expect(alignedPosition(0, clip)).toBe(0.25);
    expect(alignedPosition(8, clip)).toBeCloseTo(2.3125);
    expect(alignedPosition(40, clip)).toBeCloseTo(2.3125);
    expect(alignedPosition(-2, clip)).toBeCloseTo(7.984375);
    expect(syncClip({ beats: 16, firstBeat: 0 }, 0, 150, 1)).toBeUndefined();
  });

  it("takes the shortest path across the full loop with a bounded rate", () => {
    const clip = syncClip({ beats: 16, firstBeat: 0 }, 8, 120, 1)!;
    expect(chaseRate(7.9, 0.1, clip)).toBeCloseTo(1.1);
    expect(chaseRate(0.1, 7.9, clip)).toBeCloseTo(0.9);
    expect(chaseRate(0.01, 0, clip)).toBeLessThan(1);
    expect(chaseRate(0.004, 0, clip)).toBe(1);
    expect(chaseRate(0, 2, clip)).toBeCloseTo(1.1);
  });
});
