import { z } from "zod";

import { accepted, defineCommand, rejected } from "../command/command.ts";
import { dropActionsUnder } from "../document/macros.ts";
import { removalWarnings } from "./layer.remove.ts";
import { removeRepeats } from "../document/repeats.ts";

export const repeatRemove = defineCommand({
  name: "repeat.remove",
  kind: "authoring",
  description: "Remove a Repeat and the Macro actions that use its switch.",
  payload: z.object({ id: z.string().min(1) }).strict(),
  label: () => "Remove Repeat",
  apply({ document, payload }) {
    const repeat = document.repeats[payload.id];
    if (repeat === undefined)
      return rejected(`Repeat “${payload.id}” does not exist.`);
    const actions = dropActionsUnder(document, [`repeat/${repeat.id}/`]);
    return accepted(
      [...actions, ...removeRepeats(document, [repeat])],
      undefined,
      removalWarnings(document, actions, repeat.name),
    );
  },
});
