import { expect, it } from "vitest";

import { macroRepeats } from "../document/repeats.ts";
import { perform, repeatFixture } from "./repeat-fixture.ts";

it("defaults to a quarter note and names the Repeat for that division", () => {
  const result = perform(repeatFixture(), "repeat.create", {
    id: "quarter",
    macroId: "blink",
  });
  expect(result.document.repeats.quarter).toMatchObject({
    division: "1/4",
    name: "blink 1/4",
  });
});

it("creates an off Repeat with its default name and requested position", () => {
  const document = repeatFixture("first");
  const result = perform(document, "repeat.create", {
    id: "second",
    macroId: "blink",
    division: "2bars",
    offbeat: true,
    after: "first",
  });
  expect(result.document.repeats.second).toMatchObject({
    id: "second",
    name: "blink 2 bars",
    macroId: "blink",
    division: "2bars",
    offbeat: true,
  });
  expect(
    macroRepeats(result.document.repeats, "blink").map(({ id }) => id),
  ).toEqual(["first", "second"]);
  expect(result.document.operational.repeats).toEqual({});
});

it.each(["missing", "group"])("refuses %s as the owning Macro", (macroId) => {
  expect(() =>
    perform(repeatFixture(), "repeat.create", { macroId, division: "1/8" }),
  ).toThrow(/not a runnable Macro/);
});
