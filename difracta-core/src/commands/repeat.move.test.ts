import { expect, it } from "vitest";

import { macroRepeats } from "../document/repeats.ts";
import { perform, repeatFixture } from "./repeat-fixture.ts";

it("reorders only within its Macro", () => {
  let document = repeatFixture("first", "second", "other");
  document = perform(document, "repeat.update", {
    id: "other",
    macroId: "pulse",
  }).document;
  expect(() =>
    perform(document, "repeat.move", { id: "first", after: "other" }),
  ).toThrow(/not a sibling/);
  const result = perform(document, "repeat.move", { id: "first", after: null });
  expect(
    macroRepeats(result.document.repeats, "blink").map(({ id }) => id),
  ).toEqual(["first", "second"]);
});
