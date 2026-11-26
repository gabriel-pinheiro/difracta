import {
  REPEAT_DIVISIONS,
  settings,
  type Document,
  type Repeat,
} from "@difracta/core";

import type { DocumentSession } from "../documents/document-session.ts";
import type { DocumentStore } from "../documents/document-store.ts";
import type { InstallationTempo } from "./installation-tempo.ts";

export interface RepeatGrid {
  /** Steady clock time of the most recent change to this grid. */
  readonly changedAt: number;
  next(division: number, offbeat: boolean, after: number): number;
}

interface Schedule {
  readonly division: Repeat["division"];
  readonly offbeat: boolean;
  readonly editedAt: number;
  readonly warned: Set<string>;
  timer?: ReturnType<typeof setTimeout>;
}

/** One timer per enabled Repeat, using the same steady clock as Tempo. */
export class RepeatScheduler {
  #session: DocumentSession | undefined;
  #unsubscribe: (() => void) | undefined;
  readonly #enabled = new Map<string, Schedule>();
  readonly #lastFired = new Map<string, number>();
  readonly #unsubscribeStore: () => void;
  readonly #unsubscribeGrid: () => void;

  constructor(
    store: DocumentStore,
    readonly tempo: InstallationTempo,
    readonly log: (message: string) => void,
  ) {
    this.#unsubscribeStore = store.onChange(() =>
      this.#follow(store.currentSession()),
    );
    this.#unsubscribeGrid = tempo.onRepeatGrid(() => {
      for (const [id, schedule] of this.#enabled) this.#arm(id, schedule);
    });
    this.#follow(store.currentSession());
  }

  close(): void {
    this.#unsubscribeStore();
    this.#unsubscribeGrid();
    this.#follow(undefined);
  }

  #follow(session: DocumentSession | undefined): void {
    if (session === this.#session) return;
    this.#unsubscribe?.();
    for (const { timer } of this.#enabled.values()) clearTimeout(timer);
    this.#enabled.clear();
    this.#lastFired.clear();
    this.#session = session;
    this.#unsubscribe = session?.onDelta((delta) => {
      if (
        delta.patches.some(
          ({ path }) =>
            path[0] === "repeats" ||
            (path[0] === "operational" && path[1] === "repeats"),
        )
      )
        this.#update(session.document);
    });
    if (session !== undefined) this.#update(session.document);
  }

  #update(document: Document): void {
    const at = this.tempo.now();
    for (const id of this.#lastFired.keys())
      if (document.repeats[id] === undefined) this.#lastFired.delete(id);
    for (const [id, { timer }] of this.#enabled)
      if (
        document.operational.repeats[id] !== true ||
        document.repeats[id] === undefined
      ) {
        clearTimeout(timer);
        this.#enabled.delete(id);
      }
    for (const id of Object.keys(document.operational.repeats)) {
      const repeat = document.repeats[id];
      if (repeat === undefined) continue;
      const current = this.#enabled.get(id);
      if (
        current?.division === repeat.division &&
        current.offbeat === repeat.offbeat
      )
        continue;
      clearTimeout(current?.timer);
      const schedule: Schedule = {
        editedAt: at,
        division: repeat.division,
        offbeat: repeat.offbeat,
        warned: current?.warned ?? new Set(),
      };
      this.#enabled.set(id, schedule);
      this.#arm(id, schedule);
    }
  }

  #arm(id: string, schedule: Schedule): void {
    clearTimeout(schedule.timer);
    const grid = this.tempo.repeatGrid();
    const session = this.#session;
    if (session === undefined || grid === undefined) return;
    const division = REPEAT_DIVISIONS[schedule.division].beats;
    const next = (after: number) =>
      grid.next(division, schedule.offbeat, after);
    const at = this.tempo.now();
    const due = next(
      Math.max(
        at,
        schedule.editedAt,
        grid.changedAt,
        this.#lastFired.get(id) ?? -Infinity,
      ),
    );
    const fire = () => {
      const now = this.tempo.now();
      if (now < due) {
        schedule.timer = setTimeout(fire, Math.ceil(due - now));
        schedule.timer.unref();
        return;
      }
      const repeat = session.document.repeats[id];
      // Allow timer jitter, and skip the pending point if the Runtime stalled.
      if (
        now - due <= settings.repeat.maxLatenessMs &&
        repeat !== undefined &&
        session.document.macros[repeat.macroId]?.kind === "macro"
      ) {
        this.#lastFired.set(id, due);
        const result = session.execute(
          "address.trigger",
          { address: `macro/${repeat.macroId}/run` },
          "repeat",
        );
        for (const warning of result.ok ? (result.warnings ?? []) : []) {
          if (schedule.warned.has(warning)) continue;
          schedule.warned.add(warning);
          this.log(`Repeat “${repeat.name}”: ${warning}`);
        }
      }
      // The Macro can change the grid or disable its own Repeat.
      if (
        this.#enabled.get(id) === schedule &&
        this.tempo.repeatGrid() === grid
      )
        this.#arm(id, schedule);
    };
    schedule.timer = setTimeout(fire, Math.ceil(due - at));
    schedule.timer.unref();
  }
}
