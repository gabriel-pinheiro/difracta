import { expect, it } from "vitest";

import { perform, repeatFixture } from "./repeat-fixture.ts";

it("renames the Repeat with a property patch", () => {
  const result = perform(repeatFixture("r"), "repeat.rename", {
    id: "r",
    name: "  Strobe  ",
  });
  expect(result.patches).toEqual([
    { op: "set", path: ["repeats", "r", "name"], value: "Strobe" },
  ]);
});
