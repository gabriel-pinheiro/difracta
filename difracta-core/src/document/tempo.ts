import { z } from "zod";

import { settings } from "../settings.ts";

const { defaultBpm, minBpm, maxBpm, minCompensationMs, maxCompensationMs } =
  settings.tempo;

export const DEFAULT_TEMPO = { bpm: defaultBpm, compensationMs: 0 };
export const TEMPO_BPM_PATH = ["installation", "tempo", "bpm"] as const;
export const TEMPO_BPM_RANGE = { min: minBpm, max: maxBpm, unit: "BPM" };

export const DelayCompensationSchema = z
  .number()
  .int()
  .min(minCompensationMs)
  .max(maxCompensationMs);

export const TempoSchema = z
  .object({
    bpm: z.number().min(minBpm).max(maxBpm),
    compensationMs: DelayCompensationSchema,
  })
  .strict();
