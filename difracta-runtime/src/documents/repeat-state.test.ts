import { createBuiltInRegistry } from "@difracta/core";
import { expect, it } from "vitest";

import { parseDocumentFile, serializeDocument } from "./document-file.ts";
import { DocumentStore } from "./document-store.ts";

it("saves Repeat definitions, keeps the switch clean, and drops it when undo removes the Repeat", async () => {
  const store = new DocumentStore({ registry: createBuiltInRegistry() });
  await store.create("Stage", { blank: true });
  const session = store.currentSession();
  if (session === undefined) throw new Error("No Installation");
  const run = (command: string, payload: unknown) => {
    const result = session.execute(command, payload, "test");
    if (!result.ok) throw new Error(result.error);
  };
  run("macro.create", { id: "hit" });
  run("repeat.create", { id: "r", macroId: "hit", division: "1/4" });
  session.markSaved();
  run("address.set", { address: "repeat/r/enabled", value: true });
  expect(session.dirty).toBe(false);
  const parsed = parseDocumentFile(serializeDocument(session.document));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.document.repeats).toEqual(session.document.repeats);
  expect(parsed.document.operational.repeats).toEqual({});
  run("history.undo", {});
  expect(session.document.repeats).toEqual({});
  expect(session.document.operational.repeats).toEqual({});
  run("history.redo", {});
  expect(session.document.repeats.r).toBeDefined();
  expect(session.document.operational.repeats).toEqual({});
});
