import { settings } from "@difracta/core";
import type { TempoLive } from "@difracta/protocol";

const { maxRoundTripMs, sampleLifetimeMs } = settings.live.clock;

interface ClockSample {
  readonly at: number;
  readonly roundTrip: number;
  readonly offset: number;
}

/** Estimates runtime time from recent probes, favoring the least queued round trip. */
export class OutputClock {
  readonly #samples: ClockSample[] = [];

  reset(): void {
    this.#samples.length = 0;
  }

  record(sent: number, received: number, remoteIn: number, remoteOut: number) {
    const roundTrip = received - sent - (remoteOut - remoteIn);
    if (remoteOut < remoteIn || roundTrip < 0 || roundTrip > maxRoundTripMs)
      return;
    this.#expire(received);
    this.#samples.push({
      at: received,
      roundTrip,
      offset: (remoteIn - sent + (remoteOut - received)) / 2,
    });
  }

  beatAt(now: number, tempo: TempoLive, compensationMs: number): number | null {
    if (tempo.nextBeatAtMs === undefined) return null;
    this.#expire(now);
    let best: ClockSample | undefined;
    for (const sample of this.#samples) {
      if (best === undefined || sample.roundTrip <= best.roundTrip)
        best = sample;
    }
    if (best === undefined) return null;
    const sinceBeat = now + best.offset - tempo.nextBeatAtMs + compensationMs;
    return tempo.nextBeatIndex + (sinceBeat * tempo.bpm) / 60_000;
  }

  #expire(now: number): void {
    while (
      this.#samples[0] !== undefined &&
      now - this.#samples[0].at > sampleLifetimeMs
    )
      this.#samples.shift();
  }
}
