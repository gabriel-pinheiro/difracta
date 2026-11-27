import { describe, expect, it } from "vitest";

import { stage } from "./media-fakes.ts";

const beats = { clip: { beats: 16, firstBeat: 0.25 } };
const at = (beat: number | null, bpm = 120) => ({ beat, bpm });

describe("Video synced to the Installation", () => {
  function started(values: Record<string, unknown> = {}) {
    const staged = stage({ sync: true, ...values }, beats);
    staged.frame({}, at(0));
    staged.clip().duration = 8;
    return staged;
  }

  function decoded(clip: ReturnType<ReturnType<typeof stage>["clip"]>) {
    clip.frameReady = true;
    clip.handle.version += 1;
  }

  it("waits for the grid, metadata and an aligned decoded frame on startup", () => {
    const { frame, clip, poster } = stage({ sync: true }, beats);
    poster.version = 1;
    expect(frame({}, at(null)).blank).toBe(true);
    decoded(clip()); // first frame, before we get the grid or duration
    expect(frame({}, at(10)).blank).toBe(true);
    clip().duration = 8;
    expect(frame({}, at(null)).blank).toBe(true);
    expect(frame({}, at(10)).blank).toBe(true);
    expect(clip().position).toBe(5.25);
    expect(clip().calls).not.toContain("play");
    expect(frame({}, at(10)).blank).toBe(true);
    decoded(clip());
    expect(frame({}, at(10)).blank).toBe(false);
    expect(clip().calls.at(-1)).toBe("play");
    expect(clip().rate).toBe(1);
  });

  it("keeps a slow startup seek hidden until its decoded frame catches the live grid", () => {
    const { frame, clip } = started();
    frame({}, at(2));
    for (let step = 1; step < 12; step += 1) frame({}, at(2 + step / 30));
    decoded(clip());
    expect(frame({}, at(2.4)).blank).toBe(true);
    expect(clip().position).toBeCloseTo(1.65);
    expect(clip().calls).not.toContain("play");
    for (let step = 1; step < 12; step += 1) frame({}, at(2.4 + step / 30));
    decoded(clip());
    expect(frame({}, at(2.8)).blank).toBe(false);
    expect(clip().calls.at(-1)).toBe("play");
  });

  it("chases Tap, Resync, BPM and live Speed changes without seeking while playing", () => {
    const { frame, cue, clip } = started();
    frame({}, at(6));
    decoded(clip());
    frame({}, at(6));
    clip().calls.length = 0;
    frame({}, at(5.5)); // Tap adjusted phase
    expect(clip().rate).toBeCloseTo(0.9);
    frame({}, at(0)); // Resync
    expect(clip().rate).toBeCloseTo(0.9);
    frame({}, at(6, 140));
    expect(clip().rate).toBeCloseTo(140 / 120);
    frame({ speed: 0.6 }, at(6)); // at half speed the position is ahead
    expect(clip().rate).toBeCloseTo(0.45);
    frame({}, at(null)); // clock estimate unavailable after reconnect
    expect(clip().rate).toBe(1);
    cue("play");
    frame({}, at(7));
    expect(clip().rate).toBeCloseTo(1.1);
    expect(clip().calls.every((call) => call.startsWith("rate "))).toBe(true);
  });

  it("enabling Sync to Tempo while visible starts chasing at the existing position", () => {
    const { frame, clip } = stage({}, beats);
    frame({}, at(4));
    clip().duration = 8;
    clip().position = 1;
    decoded(clip());
    clip().calls.length = 0;
    expect(frame({ sync: true }, at(4)).blank).toBe(false);
    expect(clip().calls).toEqual(["rate 1.1"]);
  });

  it("holds on Pause, resumes at the same position and joins again after Stop or hiding", () => {
    const { frame, cue, hide, clip, clips } = started({ keepWarm: true });
    frame({}, at(2));
    decoded(clip());
    frame({}, at(2));
    cue("pause");
    frame({}, at(4));
    expect(clip().position).toBe(1.25);
    expect(clip().rate).toBe(1);
    cue("play");
    expect(frame({}, at(4)).blank).toBe(false);
    expect(clip().position).toBe(1.25);
    expect(clip().rate).toBeCloseTo(1.1);
    hide();
    expect(frame({}, at(8)).blank).toBe(true);
    expect(clip().position).toBe(4.25);
    decoded(clip());
    expect(frame({}, at(8)).blank).toBe(false);
    cue("stop");
    expect(frame({}, at(10)).blank).toBe(true);
    cue("play");
    expect(frame({}, at(12)).blank).toBe(true);
    expect(clip().position).toBe(6.25);
    expect(clips).toHaveLength(1);
  });

  it("only reveals the current seek after a pending startup is released and retriggered", () => {
    const { frame, cue, hide, clip } = started();
    frame({}, at(2));
    const released = clip();
    hide();
    cue("stop");
    cue("play");
    clip().duration = 8;
    expect(frame({}, at(4)).blank).toBe(true);
    decoded(released);
    expect(frame({}, at(4)).blank).toBe(true);
    expect(released.calls).toContain("dispose");
    expect(released.calls).not.toContain("play");
    cue("pause");
    decoded(clip());
    expect(frame({}, at(5)).blank).toBe(false);
    expect(clip().position).toBe(2.25);
    expect(clip().calls).not.toContain("play");
    cue("play");
    frame({}, at(5));
    expect(clip().calls.at(-1)).toBe("play");
    expect(clip().rate).toBeCloseTo(1.1);
  });

  it("matches BPM for one-shots from the beginning without reacting to phase", () => {
    const { frame, cue, clip } = started({ loop: false, speed: 0.6 });
    expect(clip().calls).not.toContain("play");
    decoded(clip());
    frame({}, at(7));
    expect(clip().calls.at(-1)).toBe("play");
    expect(clip().position).toBe(0);
    clip().calls.length = 0;
    clip().position = 2;
    expect(frame({}, at(7, 150)).blank).toBe(false);
    expect(clip().rate).toBe(0.625);
    frame({}, at(0, 150)); // same-BPM Resync
    expect(clip().position).toBe(2);
    expect(clip().calls).toEqual(["rate 0.625"]);
    cue("play");
    frame({}, at(10, 150));
    expect(clip().calls).toEqual(["rate 0.625", "rewind", "play"]);
    expect(clip().position).toBe(0);
  });

  it("uses ordinary Speed without Beats or in Preview", () => {
    const values = { sync: true, speed: 0.6 };
    for (const [staged, time] of [
      [stage(values), at(3, 150)],
      [stage(values, beats), undefined],
    ] as const) {
      staged.frame({}, time);
      staged.clip().duration = 8;
      staged.frame({}, time);
      expect(staged.clip().rate).toBe(0.6);
      expect(staged.clip().calls).toContain("play");
    }
  });
});
