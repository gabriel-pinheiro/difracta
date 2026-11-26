import { z } from "zod";

import { accepted, defineCommand, rejected } from "../command/command.ts";
import { uniqueName } from "../document/names.ts";
import { macroRepeats, RepeatNameSchema } from "../document/repeats.ts";

export const repeatRename = defineCommand({
  name: "repeat.rename",
  kind: "authoring",
  description: "Rename a Repeat within its Macro.",
  payload: z.object({ id: z.string().min(1), name: RepeatNameSchema }).strict(),
  label: () => "Rename Repeat",
  apply({ document, payload }) {
    const repeat = document.repeats[payload.id];
    if (repeat === undefined)
      return rejected(`Repeat “${payload.id}” does not exist.`);
    const siblings = macroRepeats(document.repeats, repeat.macroId);
    const name = uniqueName(
      siblings.filter(({ id }) => id !== repeat.id).map(({ name }) => name),
      payload.name,
    );
    return accepted(
      name === repeat.name
        ? []
        : [{ op: "set", path: ["repeats", repeat.id, "name"], value: name }],
    );
  },
});
