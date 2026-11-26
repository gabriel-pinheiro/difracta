import { expect, it } from "vitest";

import { perform, repeatFixture } from "../commands/repeat-fixture.ts";
import { listAddresses, resolveAddress } from "./address.ts";
import { effectiveValue } from "./links.ts";

it("exposes a performance-only boolean Address and keeps off entries absent", () => {
  const document = repeatFixture("pulse");
  const address = "repeat/pulse/enabled";
  const resolved = resolveAddress(document, address);
  expect(resolved).toMatchObject({
    type: "boolean",
    default: false,
    performanceOnly: true,
    path: ["operational", "repeats", "pulse"],
  });
  if (resolved === undefined) throw new Error("Missing Repeat Address");
  expect(effectiveValue(document, resolved)).toBe(false);
  expect(listAddresses(document)).toContainEqual(resolved);
  expect(resolveAddress(document, "repeat/missing/enabled")).toBeUndefined();
  expect(
    perform(document, "address.set", { address, value: false }).patches,
  ).toEqual([]);
  expect(() =>
    perform(document, "address.edit", { address, value: true }),
  ).toThrow();
  const on = perform(document, "address.toggle", { address });
  expect(on.definition.kind).toBe("performance");
  expect(on.document.operational.repeats).toEqual({ pulse: true });
  expect(
    perform(on.document, "address.set", { address, value: false }).document
      .operational.repeats,
  ).toEqual({});
});
