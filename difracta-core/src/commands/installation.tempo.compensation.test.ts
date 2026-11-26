import { expect, it } from "vitest";

import { executeCommand } from "../command/execute.ts";
import { emptyDocument } from "../document/document.ts";
import { applyPatches } from "../document/patch.ts";
import { createBuiltInRegistry } from "./index.ts";

it("authors Delay Compensation with one coalesced, invertible patch", () => {
  const registry = createBuiltInRegistry();
  const start = emptyDocument("Living");
  const command = "installation.tempo.compensation";
  const result = executeCommand(registry, start, command, { ms: -125 });
  if (!result.ok) throw new Error(result.error);
  expect(result.definition.kind).toBe("authoring");
  expect(result.label).toBe("Change Delay Compensation");
  expect(result.coalesceKey).toBe(command);
  expect(result.patches).toEqual([
    {
      op: "set",
      path: ["installation", "tempo", "compensationMs"],
      value: -125,
    },
  ]);
  expect(applyPatches(result.document, result.inverse)).toEqual(start);
  expect(
    executeCommand(registry, result.document, command, { ms: -125 }),
  ).toMatchObject({
    ok: true,
    patches: [],
  });
  for (const ms of [-1_001, 1_001, 12.5])
    expect(executeCommand(registry, start, command, { ms }).ok).toBe(false);
});
