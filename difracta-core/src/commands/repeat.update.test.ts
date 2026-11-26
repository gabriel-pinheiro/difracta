import { expect, it } from "vitest";

import { macroRepeats } from "../document/repeats.ts";
import { perform, repeatFixture } from "./repeat-fixture.ts";

it("updates grid fields and appends to the destination while enabled", () => {
  let document = repeatFixture("moving");
  document = perform(document, "repeat.create", {
    id: "existing",
    macroId: "pulse",
    division: "1/8",
  }).document;
  document = perform(document, "address.toggle", {
    address: "repeat/moving/enabled",
  }).document;
  document = perform(document, "repeat.update", {
    id: "moving",
    macroId: "pulse",
    division: "1/16T",
    offbeat: true,
  }).document;
  expect(document.repeats.moving).toMatchObject({
    macroId: "pulse",
    division: "1/16T",
    offbeat: true,
  });
  expect(macroRepeats(document.repeats, "pulse").map(({ id }) => id)).toEqual([
    "existing",
    "moving",
  ]);
  expect(document.operational.repeats).toEqual({ moving: true });
});

it.each(["missing", "group"])("refuses moving to %s", (macroId) => {
  expect(() =>
    perform(repeatFixture("r"), "repeat.update", { id: "r", macroId }),
  ).toThrow(/not a runnable Macro/);
});
