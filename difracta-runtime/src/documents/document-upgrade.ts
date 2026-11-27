import { ShareSchema, type Document } from "@difracta/core";
import { z } from "zod";

/**
 * What a format 1 file's `media` table still gives: its Screen Shares, the
 * items of kind `share` at the root, as entries of the `shares` table with
 * their name and order. Files, bundled items and Groups are dropped; the
 * Parameters that held them keep their ids and read as not found.
 */
const OldShareSchema = z
  .object({
    id: z.string().min(1),
    kind: z.literal("share"),
    name: z.string().trim().min(1).max(120),
    parentId: z.string().nullable().optional(),
    order: z.string().min(1).optional(),
  })
  .loose();

export function sharesFromMedia(
  media: Readonly<Record<string, unknown>> | undefined,
): Document["shares"] {
  if (media === undefined) return {};
  const shares: Record<string, Document["shares"][string]> = {};
  for (const item of Object.values(media)) {
    const parsed = OldShareSchema.safeParse(item);
    if (!parsed.success || (parsed.data.parentId ?? null) !== null) continue;
    const share = ShareSchema.parse({
      id: parsed.data.id,
      name: parsed.data.name,
      ...(parsed.data.order === undefined ? {} : { order: parsed.data.order }),
    });
    shares[share.id] = share as Document["shares"][string];
  }
  return shares;
}

/** Retire Video's external tempo controls while keeping the remaining show wiring. */
export function withoutRetiredVideoControls(document: Document): Document {
  const { layers, links, macros } = document;
  const retired = new Set<string>();
  const updatedLayers = { ...layers };
  for (const [id, layer] of Object.entries(layers)) {
    if (layer.kind !== "visual" || layer.visual !== "video") continue;
    retired.add(`layer/${id}/param/tempo`);
    retired.add(`layer/${id}/cue/beat`);
    if (Object.hasOwn(layer.parameters, "tempo")) {
      const { tempo: _tempo, ...parameters } = layer.parameters;
      updatedLayers[id] = { ...layer, parameters };
    }
  }
  if (retired.size === 0) return document;
  const updatedLinks = Object.fromEntries(
    Object.entries(links).filter(([, link]) => !retired.has(link.address)),
  );
  const updatedMacros = { ...macros };
  for (const [id, macro] of Object.entries(macros)) {
    if (macro.kind !== "macro") continue;
    const actions = macro.actions.filter(
      ({ address }) => !retired.has(address),
    );
    if (actions.length !== macro.actions.length)
      updatedMacros[id] = { ...macro, actions };
  }
  return {
    ...document,
    layers: updatedLayers,
    links: updatedLinks,
    macros: updatedMacros,
  };
}
