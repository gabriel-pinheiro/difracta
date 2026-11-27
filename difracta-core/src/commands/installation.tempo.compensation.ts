import { z } from "zod";

import { accepted, defineCommand } from "../command/command.ts";
import { DelayCompensationSchema } from "../document/tempo.ts";

export const installationTempoCompensation = defineCommand({
  name: "installation.tempo.compensation",
  kind: "authoring",
  description:
    "Set Delay Compensation in milliseconds. Positive moves Repeats and synced Video loops ahead of the beat. Negative moves them behind.",
  payload: z.object({ ms: DelayCompensationSchema }).strict(),
  label: () => "Change Delay Compensation",
  coalesceKey: () => "installation.tempo.compensation",
  apply({ document, payload }) {
    if (document.installation.tempo.compensationMs === payload.ms)
      return accepted([]);
    return accepted([
      {
        op: "set",
        path: ["installation", "tempo", "compensationMs"],
        value: payload.ms,
      },
    ]);
  },
});
