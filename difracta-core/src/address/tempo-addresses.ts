import {
  DEFAULT_TEMPO,
  TEMPO_BPM_PATH,
  TEMPO_BPM_RANGE,
} from "../document/tempo.ts";
import type { AddressPattern } from "./address.ts";

export const tempoPatterns: readonly AddressPattern[] = [
  {
    pattern: ["tempo", "bpm"],
    resolve: () => ({
      owner: "Tempo",
      label: "BPM",
      path: TEMPO_BPM_PATH,
      type: "number",
      default: DEFAULT_TEMPO.bpm,
      range: TEMPO_BPM_RANGE,
      performanceOnly: true,
    }),
    list: () => [[]],
  },
  ...(["tap", "resync"] as const).map((key): AddressPattern => ({
    pattern: ["tempo", key],
    resolve: () => ({
      owner: "Tempo",
      label: key === "tap" ? "Tap" : "Resync",
      path: ["tempo", key],
      type: "trigger",
    }),
    list: () => [[]],
  })),
];
