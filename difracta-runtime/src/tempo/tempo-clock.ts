import { settings } from "@difracta/core";

const {
  minBpm,
  maxBpm,
  tapsPerSeries,
  tapTimeoutMs,
  tapIntervalTolerance,
  beatsPerBar,
} = settings.tempo;

export function beatCount(index: number): number {
  return (((index % beatsPerBar) + beatsPerBar) % beatsPerBar) + 1;
}

export interface TempoBeat {
  readonly index: number;
  readonly time: number;
  readonly count: number;
}

/** Musical grid on a steady clock. Index zero is beat 1 at open or the latest Resync. */
export class TempoClock {
  #anchorTime: number;
  #anchorIndex = 0;
  #bpm: number;
  #lastTap: number | undefined;
  #intervals: number[] = [];

  constructor(
    bpm: number,
    readonly now: () => number,
  ) {
    this.#bpm = bpm;
    this.#anchorTime = now();
  }

  get bpm(): number {
    return this.#bpm;
  }

  get periodMs(): number {
    return 60_000 / this.#bpm;
  }

  beatTime(index: number): number {
    return this.#anchorTime + (index - this.#anchorIndex) * this.periodMs;
  }

  beatAt(at = this.now()): TempoBeat {
    let index = this.#anchorIndex + Math.floor(this.#beatsSinceAnchor(at));
    if (this.beatTime(index) > at) index -= 1;
    if (this.beatTime(index + 1) <= at) index += 1;
    return this.#beat(index);
  }

  nextBeat(at = this.now()): TempoBeat {
    return this.#beat(this.beatAt(at).index + 1);
  }

  setBpm(bpm: number, at = this.now()): void {
    if (bpm === this.#bpm) return;
    const beat = this.beatAt(at);
    this.#anchorTime = beat.time;
    this.#anchorIndex = beat.index;
    this.#bpm = bpm;
  }

  resync(at = this.now()): void {
    this.#anchorIndex = 0;
    this.#anchorTime = at;
  }

  tap(at = this.now()): number {
    this.#anchorIndex += Math.round(this.#beatsSinceAnchor(at));
    this.#anchorTime = at;
    const interval = this.#lastTap === undefined ? 0 : at - this.#lastTap;
    this.#lastTap = at;
    const average = mean(this.#intervals);
    if (
      interval <= 0 ||
      interval > tapTimeoutMs ||
      (this.#intervals.length > 0 &&
        Math.abs(interval - average) > average * tapIntervalTolerance)
    ) {
      this.#intervals = [];
      return this.#bpm;
    }
    this.#intervals = [...this.#intervals, interval].slice(
      -(tapsPerSeries - 1),
    );
    this.#bpm = Math.min(
      maxBpm,
      Math.max(minBpm, 60_000 / mean(this.#intervals)),
    );
    return this.#bpm;
  }

  /** First fire time strictly after `at`. A division is measured in beats, from index zero. */
  nextEventTime(
    division: number,
    compensationMs: number,
    at = this.now(),
  ): number {
    const interval = division * this.periodMs;
    if (!Number.isFinite(interval) || interval <= 0)
      throw new RangeError(
        "A tempo division must have a finite, positive period.",
      );
    const origin = this.beatTime(0) - compensationMs;
    const index = Math.floor((at - origin) / interval);
    const candidate = origin + index * interval;
    if (candidate > at) return candidate;
    const following = origin + (index + 1) * interval;
    // At a fractional grid point the quotient can round just below its index.
    return following > at ? following : origin + (index + 2) * interval;
  }

  #beatsSinceAnchor(at: number): number {
    return (at - this.#anchorTime) / this.periodMs;
  }

  #beat(index: number): TempoBeat {
    return { index, time: this.beatTime(index), count: beatCount(index) };
  }
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
