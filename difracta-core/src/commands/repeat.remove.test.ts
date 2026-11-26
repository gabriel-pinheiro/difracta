import { expect, it } from "vitest";

import { applyPatches } from "../document/patch.ts";
import { perform, repeatFixture } from "./repeat-fixture.ts";

it.each([
  ["repeat.remove", { id: "r" }],
  ["macro.remove", { macroId: "blink" }],
  ["macro.remove", { macroId: "group" }],
])(
  "%s removes the Repeat, switch and actions in one undo step",
  (command, payload) => {
    let document = repeatFixture("r");
    document = perform(document, "address.toggle", {
      address: "repeat/r/enabled",
    }).document;
    document = perform(document, "macro.actions.add", {
      macroId: "pulse",
      actions: [{ kind: "toggle", address: "repeat/r/enabled" }],
    }).document;
    const result = perform(document, command, payload);
    expect(result.document.repeats).toEqual({});
    expect(result.document.operational.repeats).toEqual({});
    expect(result.document.macros.pulse).toMatchObject({ actions: [] });
    expect(applyPatches(result.document, result.inverse)).toEqual(document);
  },
);

it.each(["group", "blink"])("duplicates %s without its Repeats", (macroId) => {
  const document = repeatFixture("r");
  const result = perform(document, "macro.duplicate", { macroId });
  expect(result.document.repeats).toEqual(document.repeats);
});
