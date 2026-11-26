import { settings, type Document } from "@difracta/core";

import type { DocumentSession } from "../documents/document-session.ts";
import type { BeatFeedback } from "../tempo/installation-tempo.ts";
import type { OscMessage } from "./osc-codec.ts";
import { numberFrom } from "./osc-values.ts";
import type { OscLeaf, OscNode } from "./osc-tree.ts";

export const TEMPO_LEAVES = ["bpm", "tap", "resync", "beat", "count"] as const;
export type TempoLeafName = (typeof TEMPO_LEAVES)[number];

export function tempoLeaves(
  document: Document,
  feedback: BeatFeedback = { beat: false, count: 1 },
): OscLeaf[] {
  const { minBpm, maxBpm, beatsPerBar } = settings.tempo;
  const nodes: Record<TempoLeafName, Omit<OscNode, "FULL_PATH">> = {
    bpm: {
      DESCRIPTION: "BPM",
      ACCESS: 3,
      TYPE: "f",
      RANGE: [{ MIN: minBpm, MAX: maxBpm }],
      VALUE: [document.installation.tempo.bpm],
    },
    tap: { DESCRIPTION: "Tap", ACCESS: 2, TYPE: "I" },
    resync: { DESCRIPTION: "Resync", ACCESS: 2, TYPE: "I" },
    beat: { DESCRIPTION: "Beat", ACCESS: 1, TYPE: "T", VALUE: [feedback.beat] },
    count: {
      DESCRIPTION: "Count",
      ACCESS: 1,
      TYPE: "i",
      RANGE: [{ MIN: 1, MAX: beatsPerBar }],
      VALUE: [feedback.count],
    },
  };
  return TEMPO_LEAVES.map((id) => {
    const path = `/tempo/${id}`;
    return {
      path,
      target: { kind: "tempo", id },
      node: { FULL_PATH: path, ...nodes[id] },
    };
  });
}

export function applyTempoMessage(
  session: DocumentSession,
  id: TempoLeafName,
  message: OscMessage,
  reject: (reason: string, detail: string) => void,
): void {
  const address = `tempo/${id}`;
  if (id === "beat" || id === "count") {
    reject("read-only", message.address);
    return;
  }
  const value = id === "bpm" ? numberFrom(message.args) : undefined;
  if (id === "bpm" && value === undefined) {
    reject("bad-arguments", message.address);
    return;
  }
  const result =
    id === "bpm"
      ? session.execute("address.set", { address, value }, "osc")
      : session.execute("address.trigger", { address }, "osc");
  if (!result.ok) reject("refused", `${message.address}: ${result.error}`);
}
