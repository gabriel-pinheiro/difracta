import { z } from "zod";

import type { RepeatId } from "../ids.ts";
import type { Document, Entity, Table } from "./document.ts";
import { orderedEntries } from "./order.ts";
import type { Patch } from "./patch.ts";

export const REPEAT_DIVISIONS = {
  "1/16": { beats: 1 / 4, label: "1/16" },
  "1/8": { beats: 1 / 2, label: "1/8" },
  "1/4": { beats: 1, label: "1/4" },
  "1/2": { beats: 2, label: "1/2" },
  "1bar": { beats: 4, label: "1 bar" },
  "2bars": { beats: 8, label: "2 bars" },
  "1/8T": { beats: 1 / 3, label: "1/8T" },
  "1/16T": { beats: 1 / 6, label: "1/16T" },
} as const;

export const RepeatDivisionSchema = z.enum(
  Object.keys(REPEAT_DIVISIONS) as (keyof typeof REPEAT_DIVISIONS)[],
);
export type RepeatDivision = z.infer<typeof RepeatDivisionSchema>;
export const RepeatNameSchema = z.string().trim().min(1).max(120);

export const RepeatSchema = z
  .object({
    id: z.string().min(1),
    name: RepeatNameSchema,
    macroId: z.string().min(1),
    division: RepeatDivisionSchema,
    offbeat: z.boolean(),
    order: z.string().min(1),
  })
  .strict();
export type Repeat = Entity<typeof RepeatSchema, RepeatId>;

export function repeatName(
  macroName: string,
  division: RepeatDivision,
): string {
  const label = REPEAT_DIVISIONS[division].label;
  return `${macroName.slice(0, 119 - label.length).trimEnd()} ${label}`;
}

export const macroRepeats = (
  repeats: Table<Repeat>,
  macroId: string,
): readonly Repeat[] =>
  orderedEntries(repeats).filter((repeat) => repeat.macroId === macroId);

export function removeRepeats(
  document: Document,
  repeats: readonly Repeat[],
): Patch[] {
  return repeats.flatMap(({ id }) => {
    const patches: Patch[] = [{ op: "remove", path: ["repeats", id] }];
    if (document.operational.repeats[id] === true)
      patches.push({ op: "remove", path: ["operational", "repeats", id] });
    return patches;
  });
}
