import { executeCommand } from "../command/execute.ts";
import { emptyDocument, type Document } from "../document/document.ts";
import { createBuiltInRegistry } from "./index.ts";

const registry = createBuiltInRegistry();

export function perform(document: Document, name: string, payload: unknown) {
  const result = executeCommand(registry, document, name, payload);
  if (!result.ok) throw new Error(result.error);
  return result;
}

export function repeatFixture(...ids: string[]): Document {
  let document = emptyDocument("Stage");
  for (const [id, kind, parentId] of [
    ["group", "group", null],
    ["blink", "macro", "group"],
    ["pulse", "macro", null],
  ] as const) {
    document = perform(document, "macro.create", {
      id,
      kind,
      parentId,
      name: id,
    }).document;
  }
  for (const id of ids)
    document = perform(document, "repeat.create", {
      id,
      macroId: "blink",
      division: "1/8",
    }).document;
  return document;
}
