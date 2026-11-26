import {
  createBuiltInRegistry,
  REPEAT_DIVISIONS,
  type RepeatDivision,
} from "@difracta/core";
import { afterEach, expect, it, vi } from "vitest";

import { DocumentStore } from "../documents/document-store.ts";
import { InstallationTempo } from "./installation-tempo.ts";
import { RepeatScheduler } from "./repeat-scheduler.ts";

afterEach(() => vi.useRealTimers());

async function setup(division: RepeatDivision, offbeat = false) {
  vi.useFakeTimers({ now: 0, toFake: ["Date", "setTimeout", "clearTimeout"] });
  let offset = 0;
  const now = () => Date.now() + offset;
  const store = new DocumentStore({ registry: createBuiltInRegistry() });
  const tempo = new InstallationTempo(store, now);
  const warnings: string[] = [];
  const scheduler = new RepeatScheduler(store, tempo, (warning) =>
    warnings.push(warning),
  );
  await store.create("Stage", { blank: true });
  const session = store.currentSession();
  if (session === undefined) throw new Error("No Installation");
  const run = (command: string, payload: unknown) => {
    const result = session.execute(command, payload, "test");
    if (!result.ok) throw new Error(result.error);
  };
  run("address.set", { address: "tempo/bpm", value: 120 });
  run("macro.create", { id: "hit" });
  run("repeat.create", { id: "r", macroId: "hit", division, offbeat });
  const fires: number[] = [];
  const execute = session.execute.bind(session);
  vi.spyOn(session, "execute").mockImplementation((command, payload, actor) => {
    if (actor === "repeat") fires.push(now());
    return execute(command, payload, actor);
  });
  return {
    fires,
    warnings,
    run,
    session,
    tempo,
    stall(time: number) {
      offset += time - now();
    },
    enabled(value: boolean) {
      run("address.set", { address: "repeat/r/enabled", value });
    },
    advance(time: number) {
      vi.advanceTimersByTime(time - now());
    },
    close() {
      scheduler.close();
      tempo.close();
      vi.useRealTimers();
    },
  };
}

it.each(Object.keys(REPEAT_DIVISIONS) as RepeatDivision[])(
  "runs both phases of the %s grid from beat index zero",
  async (division) => {
    const period = REPEAT_DIVISIONS[division].beats * 500;
    for (const offbeat of [false, true]) {
      const stage = await setup(division, offbeat);
      const point = offbeat ? period / 2 : period;
      stage.enabled(true);
      for (let count = 0; count < 16; count += 1) {
        const due = Math.ceil(point + count * period);
        stage.advance(due - 1);
        expect(stage.fires).toHaveLength(count);
        stage.advance(due);
        expect(stage.fires.at(-1)).toBe(due);
      }
      stage.close();
    }
  },
);

it("fires at the exact grid with signed compensation and waits strictly after enable", async () => {
  const stage = await setup("1/8");
  stage.run("installation.tempo.compensation", { ms: 10 });
  stage.advance(240);
  stage.enabled(true);
  stage.advance(489);
  expect(stage.fires).toEqual([]);
  stage.advance(490);
  stage.advance(740);
  expect(stage.fires).toEqual([490, 740]);
  stage.advance(750);
  stage.run("installation.tempo.compensation", { ms: -10 });
  stage.advance(759);
  expect(stage.fires).toEqual([490, 740]);
  stage.advance(760);
  expect(stage.fires).toEqual([490, 740, 760]);
  stage.enabled(false);
  stage.advance(1_500);
  expect(stage.fires).toHaveLength(3);
  stage.close();
});

it("does not repeat a grid point after a switch cycle", async () => {
  const stage = await setup("1/4");
  stage.run("installation.tempo.compensation", { ms: 10 });
  stage.enabled(true);
  stage.advance(490);
  stage.advance(495);
  stage.enabled(false);
  stage.enabled(true);
  stage.advance(500);
  stage.advance(990);
  expect(stage.fires).toEqual([490, 990]);
  stage.close();
});

it.each([760, 1_260])(
  "drops missed points after a stall until %s ms and re-arms on the grid",
  async (resume) => {
    const stage = await setup("1/4");
    stage.enabled(true);
    stage.advance(499);
    stage.stall(resume);
    stage.advance(resume + 1);
    const next = (Math.floor(resume / 500) + 1) * 500;
    stage.advance(next - 1);
    expect(stage.fires).toEqual([]);
    stage.advance(next);
    stage.advance(next + 500);
    expect(stage.fires).toEqual([next, next + 500]);
    stage.close();
  },
);

it("uses the new grid after Tap, BPM, Resync, Division and Off-beat changes", async () => {
  const stage = await setup("1/4");
  stage.enabled(true);
  stage.advance(500);
  stage.advance(670);
  stage.run("address.trigger", { address: "tempo/tap" });
  stage.advance(675);
  stage.advance(1_000);
  stage.advance(1_170);
  stage.advance(1_200);
  stage.run("address.set", { address: "tempo/bpm", value: 150 });
  stage.advance(1_570);
  stage.advance(1_590);
  stage.run("repeat.update", { id: "r", division: "1/8", offbeat: true });
  stage.advance(1_670);
  stage.advance(1_700);
  stage.run("address.trigger", { address: "tempo/resync" });
  stage.advance(1_700);
  stage.advance(1_800);
  expect(stage.fires).toEqual([500, 1_170, 1_570, 1_670, 1_800]);
  stage.close();
});

it("logs skipped actions once for each enable period and stops after removal", async () => {
  const stage = await setup("1/4");
  stage.run("scene.create", { id: "s", name: "Live" });
  stage.run("layer.create", { id: "v", sceneId: "s", kind: "visual" });
  stage.run("macro.actions.add", {
    macroId: "hit",
    actions: [{ kind: "set", address: "layer/v/opacity", value: 0.5 }],
  });
  // A linked Address is skipped when the Macro runs.
  stage.run("controller.create", { id: "fader", kind: "number" });
  stage.run("link.create", {
    controllerId: "fader",
    addresses: ["layer/v/opacity"],
  });
  stage.enabled(true);
  stage.advance(500);
  stage.advance(1_000);
  expect(stage.warnings).toHaveLength(1);
  stage.enabled(false);
  stage.enabled(true);
  stage.advance(1_500);
  expect(stage.warnings).toHaveLength(2);
  stage.run("macro.remove", { macroId: "hit" });
  stage.advance(2_000);
  expect(stage.fires).toEqual([500, 1_000, 1_500]);
  stage.close();
});
