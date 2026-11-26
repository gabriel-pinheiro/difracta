import { z } from "zod";

import { accepted, defineCommand, rejected } from "../command/command.ts";
import { uniqueName } from "../document/names.ts";
import {
  macroRepeats,
  RepeatDivisionSchema,
  RepeatNameSchema,
  repeatName,
  type Repeat,
} from "../document/repeats.ts";
import { orderKeyForNew } from "../document/tree.ts";
import { generateId, id } from "../ids.ts";
import { settings } from "../settings.ts";

export const repeatCreate = defineCommand({
  name: "repeat.create",
  kind: "authoring",
  description: "Add a Repeat to a runnable Macro. It starts disabled.",
  payload: z
    .object({
      id: z.string().min(1).optional(),
      macroId: z.string().min(1),
      name: RepeatNameSchema.optional(),
      division: RepeatDivisionSchema.default(settings.repeat.defaultDivision),
      offbeat: z.boolean().default(false),
      after: z.string().min(1).nullable().optional(),
    })
    .strict(),
  label: () => "Add Repeat",
  apply({ document, payload }) {
    const macro = document.macros[payload.macroId];
    if (macro?.kind !== "macro")
      return rejected(`“${payload.macroId}” is not a runnable Macro.`);
    const repeatId =
      payload.id === undefined
        ? generateId("repeat")
        : id("repeat", payload.id);
    if (repeatId in document.repeats)
      return rejected(`Repeat “${repeatId}” already exists.`);
    const siblings = macroRepeats(document.repeats, macro.id);
    const order = orderKeyForNew(siblings, payload.after ?? null, "Repeat");
    if (typeof order !== "string") return rejected(order.error);
    const repeat: Repeat = {
      id: repeatId,
      name: uniqueName(
        siblings.map(({ name }) => name),
        payload.name ?? repeatName(macro.name, payload.division),
      ),
      macroId: macro.id,
      division: payload.division,
      offbeat: payload.offbeat,
      order,
    };
    return accepted([
      { op: "set", path: ["repeats", repeatId], value: repeat },
    ]);
  },
});
