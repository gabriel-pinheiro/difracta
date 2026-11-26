import { z } from "zod";

import { accepted, defineCommand, rejected } from "../command/command.ts";
import { macroRepeats, RepeatDivisionSchema } from "../document/repeats.ts";
import { orderKeyForNew } from "../document/tree.ts";
import type { Patch } from "../document/patch.ts";

export const repeatUpdate = defineCommand({
  name: "repeat.update",
  kind: "authoring",
  description:
    "Change a Repeat's division, off-beat, or Macro. A changed Macro places it last.",
  payload: z
    .object({
      id: z.string().min(1),
      division: RepeatDivisionSchema.optional(),
      offbeat: z.boolean().optional(),
      macroId: z.string().min(1).optional(),
    })
    .strict(),
  label: () => "Edit Repeat",
  apply({ document, payload }) {
    const repeat = document.repeats[payload.id];
    if (repeat === undefined)
      return rejected(`Repeat “${payload.id}” does not exist.`);
    const macroId = payload.macroId ?? repeat.macroId;
    if (document.macros[macroId]?.kind !== "macro")
      return rejected(`“${macroId}” is not a runnable Macro.`);
    const patches: Patch[] = [];
    const set = (
      field: "division" | "offbeat" | "macroId" | "order",
      value: unknown,
    ) => {
      if (value !== undefined && value !== repeat[field])
        patches.push({ op: "set", path: ["repeats", repeat.id, field], value });
    };
    if (macroId !== repeat.macroId) {
      const siblings = macroRepeats(document.repeats, macroId);
      const order = orderKeyForNew(
        siblings,
        siblings.at(-1)?.id ?? null,
        "Repeat",
      );
      if (typeof order !== "string") return rejected(order.error);
      set("macroId", macroId);
      set("order", order);
    }
    set("division", payload.division);
    set("offbeat", payload.offbeat);
    return accepted(patches);
  },
});
