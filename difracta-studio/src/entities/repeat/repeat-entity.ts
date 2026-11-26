import type { EntityModule } from "@/entities";

import { RepeatInspector } from "./repeat-inspector";

export const repeatEntity: EntityModule = {
  label: "Repeats",
  Inspector: RepeatInspector,
  parent: (document, id) => {
    const repeat = document.repeats[id];
    return repeat === undefined
      ? undefined
      : { kind: "macro", id: repeat.macroId };
  },
  removal: {
    noun: "Repeat",
    command: "repeat.remove",
    payload: (id) => ({ id }),
    find: (document, id) => document.repeats[id],
  },
};
