import { expect, it } from "vitest";

import { executeCommand } from "../command/execute.ts";
import { createBuiltInRegistry } from "../commands/index.ts";
import { emptyDocument, InstallationSchema } from "../document/document.ts";
import { listAddresses, resolveAddress } from "./address.ts";

it("loads older Installations and exposes Tempo through the generic Addresses", () => {
  const document = emptyDocument("Living");
  const { tempo, ...legacy } = document.installation;
  expect(InstallationSchema.parse(legacy).tempo).toEqual(tempo);
  expect(tempo).toEqual({ bpm: 128, compensationMs: 0 });
  expect(
    listAddresses(document)
      .filter(({ address }) => address.startsWith("tempo/"))
      .map(({ address }) => address),
  ).toEqual(["tempo/bpm", "tempo/tap", "tempo/resync"]);
  expect(resolveAddress(document, "tempo/bpm")).toMatchObject({
    type: "number",
    path: ["installation", "tempo", "bpm"],
    range: { min: 20, max: 300, unit: "BPM" },
  });
  expect(resolveAddress(document, "tempo/compensation")).toBeUndefined();

  const registry = createBuiltInRegistry();
  const payload = { address: "tempo/bpm", value: 142.123456789 };
  expect(
    executeCommand(registry, document, "address.set", payload),
  ).toMatchObject({
    ok: true,
    definition: { kind: "performance" },
    document: { installation: { tempo: { bpm: payload.value } } },
  });
  expect(executeCommand(registry, document, "address.edit", payload).ok).toBe(
    false,
  );
  for (const value of [19, 301])
    expect(
      executeCommand(registry, document, "address.set", { ...payload, value })
        .ok,
    ).toBe(false);
  for (const address of ["tempo/tap", "tempo/resync"])
    expect(
      executeCommand(registry, document, "address.trigger", { address }),
    ).toMatchObject({
      ok: true,
      events: [address],
      patches: [],
    });
});
