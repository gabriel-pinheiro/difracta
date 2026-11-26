import { createBuiltInRegistry, emptyDocument } from "@difracta/core";
import { expect, it } from "vitest";

import { DocumentSession } from "../documents/document-session.ts";
import { buildTree, type OscNode } from "./osc-tree.ts";

it("avoids names reserved by Chataigne's OSCQuery importer", () => {
  const session = new DocumentSession(
    emptyDocument("Stage"),
    createBuiltInRegistry(),
  );
  for (const [command, payload] of [
    ["controller.create", { id: "energy", kind: "number" }],
    ["macro.create", { id: "hit" }],
    ["repeat.create", { id: "pulse", macroId: "hit", division: "1/4" }],
  ] as const) {
    const result = session.execute(command, payload, "test");
    if (!result.ok) throw new Error(result.error);
  }

  function checkNames(node: OscNode): void {
    for (const [name, child] of Object.entries(node.CONTENTS ?? {})) {
      expect(name, child.FULL_PATH).not.toMatch(/^(sync|listen|enabled)$/i);
      checkNames(child);
    }
  }

  checkNames(buildTree(session.document));
});
