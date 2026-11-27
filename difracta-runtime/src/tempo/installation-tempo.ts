import { settings } from "@difracta/core";
import type { TempoLive } from "@difracta/protocol";

import type { DocumentSession } from "../documents/document-session.ts";
import type { DocumentStore } from "../documents/document-store.ts";
import type { RepeatGrid } from "./repeat-scheduler.ts";
import { TempoClock } from "./tempo-clock.ts";

export interface BeatFeedback {
  readonly beat: boolean;
  readonly count: number;
}

/** Follows the open Installation and schedules uncompensated musical feedback. */
export class InstallationTempo {
  readonly #liveListeners = new Set<() => void>();
  readonly #beatListeners = new Set<(feedback: BeatFeedback) => void>();
  readonly #repeatGridListeners = new Set<() => void>();
  readonly #unsubscribeStore: () => void;
  #unsubscribeSession: (() => void) | undefined;
  #session: DocumentSession | undefined;
  #clock: TempoClock | undefined;
  #grid: RepeatGrid | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #lastBeat = 0;
  #feedback: BeatFeedback = { beat: false, count: 1 };

  constructor(
    store: DocumentStore,
    readonly now = () => performance.now(),
  ) {
    this.#unsubscribeStore = store.onChange(() =>
      this.#follow(store.currentSession()),
    );
    this.#follow(store.currentSession());
  }

  close(): void {
    this.#unsubscribeStore();
    this.#unsubscribeSession?.();
    clearTimeout(this.#timer);
  }

  live(includeTimestamp = true): TempoLive | null {
    if (this.#clock === undefined) return null;
    const now = this.now();
    const next = this.#clock.nextBeat(now);
    return {
      bpm: this.#clock.bpm,
      nextBeatInMs: next.time - now,
      nextCount: next.count,
      nextBeatIndex: next.index,
      ...(includeTimestamp ? { nextBeatAtMs: next.time } : {}),
    };
  }

  repeatGrid(): RepeatGrid | undefined {
    return this.#grid;
  }

  onRepeatGrid(listener: () => void): () => void {
    this.#repeatGridListeners.add(listener);
    return () => this.#repeatGridListeners.delete(listener);
  }

  #setGrid(clock: TempoClock, compensationMs: number, changedAt: number): void {
    this.#grid = {
      changedAt,
      next: (division, offbeat, after) =>
        clock.nextEventTime(
          division,
          compensationMs - (offbeat ? (division * clock.periodMs) / 2 : 0),
          after,
        ),
    };
    for (const listener of this.#repeatGridListeners) listener();
  }

  feedback(): BeatFeedback {
    return this.#feedback;
  }

  nextEventTime(division: number): number | undefined {
    const tempo = this.#session?.document.installation.tempo;
    if (tempo === undefined) return undefined;
    return this.#clock?.nextEventTime(division, tempo.compensationMs);
  }

  onLive(listener: () => void): () => void {
    this.#liveListeners.add(listener);
    return () => this.#liveListeners.delete(listener);
  }

  onBeat(listener: (feedback: BeatFeedback) => void): () => void {
    this.#beatListeners.add(listener);
    return () => this.#beatListeners.delete(listener);
  }

  #follow(session: DocumentSession | undefined): void {
    if (session === this.#session) return;
    this.#unsubscribeSession?.();
    clearTimeout(this.#timer);
    this.#session = session;
    this.#clock = undefined;
    this.#grid = undefined;
    if (session === undefined) {
      this.#setFeedback({ beat: false, count: 1 });
      return;
    }
    const clock = new TempoClock(
      session.document.installation.tempo.bpm,
      this.now,
    );
    this.#clock = clock;
    let compensationMs = session.document.installation.tempo.compensationMs;
    this.#setGrid(clock, compensationMs, clock.beatTime(0));
    const delta = session.onDelta(() => {
      const { bpm, compensationMs: nextCompensation } =
        session.document.installation.tempo;
      const bpmChanged = bpm !== clock.bpm;
      if (!bpmChanged && nextCompensation === compensationMs) return;
      const at = this.now();
      compensationMs = nextCompensation;
      clock.setBpm(bpm, at);
      this.#setGrid(clock, compensationMs, at);
      if (!bpmChanged) return;
      const beat = clock.beatAt(at);
      this.#lastBeat = beat.index;
      if (beat.count !== this.#feedback.count)
        this.#setFeedback({ beat: false, count: beat.count });
      this.#schedule(clock);
      this.#publishLive();
    });
    const event = session.onEvent(({ address }) => {
      if (address !== "tempo/tap" && address !== "tempo/resync") return;
      const at = this.now();
      if (address === "tempo/resync") {
        clock.resync(at);
      } else {
        const bpm = clock.tap(at);
        session.execute(
          "address.set",
          { address: "tempo/bpm", value: bpm },
          "tempo",
        );
      }
      this.#setGrid(clock, compensationMs, at);
      this.#pulse(clock, at);
      this.#publishLive();
    });
    this.#unsubscribeSession = () => {
      delta();
      event();
    };
    this.#pulse(clock, clock.beatTime(0));
  }

  #pulse(clock: TempoClock, at: number): void {
    const beat = clock.beatAt(at);
    this.#lastBeat = beat.index;
    this.#setFeedback({ beat: true, count: beat.count });
    this.#schedule(clock);
  }

  #schedule(clock: TempoClock): void {
    clearTimeout(this.#timer);
    const at = this.now();
    const nextTime = clock.beatTime(this.#lastBeat + 1);
    const pulseEnd =
      clock.beatTime(this.#lastBeat) +
      clock.periodMs * settings.tempo.beatPulseFraction;
    if (this.#feedback.beat && at >= pulseEnd)
      this.#setFeedback({ ...this.#feedback, beat: false });
    const due = this.#feedback.beat ? Math.min(nextTime, pulseEnd) : nextTime;
    this.#timer = setTimeout(
      () => {
        const now = this.now();
        const beat = clock.beatAt(now);
        if (beat.index > this.#lastBeat) {
          const barChanged =
            Math.floor(beat.index / settings.tempo.beatsPerBar) >
            Math.floor(this.#lastBeat / settings.tempo.beatsPerBar);
          this.#lastBeat = beat.index;
          this.#setFeedback({
            beat:
              now <
              beat.time + clock.periodMs * settings.tempo.beatPulseFraction,
            count: beat.count,
          });
          if (barChanged) this.#publishLive();
        }
        this.#schedule(clock);
      },
      Math.ceil(due - at),
    );
    this.#timer.unref();
  }

  #setFeedback(feedback: BeatFeedback): void {
    this.#feedback = feedback;
    for (const listener of this.#beatListeners) listener(feedback);
  }

  #publishLive(): void {
    for (const listener of this.#liveListeners) listener();
  }
}
