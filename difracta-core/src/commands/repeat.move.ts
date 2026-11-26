import { z } from "zod";

import { defineCommand } from "../command/command.ts";
import { entityMove } from "./entity.move.ts";

export const repeatMove = defineCommand({
  name: "repeat.move",
  kind: "authoring",
  description:
    "Move a Repeat after a sibling in its Macro, or first with null.",
  payload: z
    .object({ id: z.string().min(1), after: z.string().min(1).nullable() })
    .strict(),
  label: () => "Move Repeat",
  coalesceKey: ({ id }) => `repeat.move:${id}`,
  apply(context) {
    return entityMove.apply({
      ...context,
      payload: { table: "repeats", ...context.payload },
    });
  },
});
