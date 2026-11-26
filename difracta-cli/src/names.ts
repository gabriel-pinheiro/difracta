import { CommandError } from "@difracta/client";
import {
  resolveAddress,
  sameName,
  TABLE_SCHEMAS,
  type Catalog,
  type Document,
  type TableName,
} from "@difracta/core";

import { resolveMediaReference, type Packs } from "./media-references.ts";

/**
 * Names stand in for ids at the CLI boundary: an Address segment or a
 * payload field that names an entity may carry its name instead of its id.
 * An existing id always wins; otherwise the name must match exactly one
 * entity of the table, compared the way the document keeps names unique
 * (ignoring case and surrounding whitespace). The runtime and the domain
 * never see names: what leaves here is ids.
 */
const NOUNS: Record<TableName, string> = {
  outputs: "Output",
  surfaces: "Surface",
  regions: "Region",
  masks: "Mask",
  paths: "Path",
  outputMasks: "Output Mask",
  slices: "Slice",
  packs: "Pack",
  shares: "Screen Share",
  scenes: "Scene",
  layers: "Layer",
  controllers: "Controller",
  links: "Link",
  macros: "Macro",
  repeats: "Repeat",
};

/** Address heads whose next segment names an entity. */
const ADDRESS_TABLES: Readonly<Record<string, TableName>> = {
  layer: "layers",
  scene: "scenes",
  controller: "controllers",
  repeat: "repeats",
  macro: "macros",
  surface: "surfaces",
};

/** Payload keys that hold one entity id, and which table it belongs to. */
const KEY_TABLES: Readonly<Record<string, TableName>> = {
  outputId: "outputs",
  output: "outputs",
  surfaceId: "surfaces",
  regionId: "regions",
  maskId: "masks",
  pathId: "paths",
  outputMaskId: "outputMasks",
  sliceId: "slices",
  shareId: "shares",
  packId: "packs",
  sceneId: "scenes",
  layerId: "layers",
  controllerId: "controllers",
  macroId: "macros",
  linkId: "links",
};

/** Payload keys that hold a list of entity ids without an `Ids` suffix. */
const LIST_TABLES: Readonly<Record<string, TableName>> = {
  outputs: "outputs",
};

/** `parentId` and `after` belong to the table the command's prefix names. */
const PREFIX_TABLES: Readonly<Record<string, TableName>> = {
  layer: "layers",
  share: "shares",
  controller: "controllers",
  macro: "macros",
  repeat: "repeats",
};

interface Named {
  readonly id: string;
  readonly name?: string;
}

function isTable(text: string): text is TableName {
  return text in TABLE_SCHEMAS;
}

/** Where a same-named entity lives, to tell candidates apart. */
function whereabouts(
  document: Document,
  table: TableName,
  entity: Named,
): string | undefined {
  const record = entity as unknown as Record<string, unknown>;
  if (table === "repeats" && typeof record.macroId === "string") {
    const macro = document.macros[record.macroId];
    return macro === undefined ? undefined : `in Macro ${macro.name}`;
  }
  if (table === "layers") {
    const scene = document.scenes[String(record.sceneId)];
    return scene === undefined ? undefined : `in Scene ${scene.name}`;
  }
  if (table === "regions" || table === "masks" || table === "paths") {
    const surface = document.surfaces[String(record.surfaceId)];
    return surface === undefined ? undefined : `on Surface ${surface.name}`;
  }
  if (table === "outputMasks" || table === "slices") {
    const output = document.outputs[String(record.outputId)];
    return output === undefined ? undefined : `on Output ${output.name}`;
  }
  if (typeof record.parentId === "string") {
    const parent = (document[table] as Record<string, Named>)[record.parentId];
    return parent === undefined ? undefined : `in Group ${parent.name ?? ""}`;
  }
  return undefined;
}

/**
 * The id `text` names in `table`: itself when it is an id, the one entity
 * with that name, or undefined when nothing has it. Several entities with
 * the name are an error listing each with its id and where it lives.
 */
export function findId(
  document: Document,
  table: TableName,
  text: string,
): string | undefined {
  const entities = document[table] as Record<string, Named>;
  if (text in entities) return text;
  const matches = Object.values(entities).filter(
    (entity) => entity.name !== undefined && sameName(entity.name, text),
  );
  const [only] = matches;
  if (matches.length === 0 || only === undefined) return undefined;
  if (matches.length === 1) return only.id;
  const candidates = matches.map((entity) => {
    const where = whereabouts(document, table, entity);
    return `${entity.name ?? ""} (${entity.id}${where === undefined ? "" : `, ${where}`})`;
  });
  throw new Error(
    `“${text}” matches ${matches.length} ${NOUNS[table]}s: ${candidates.join(", ")}`,
  );
}

/**
 * A Region written `Surface/Region`, since its name is unique only on its
 * Surface: the Region's id, or undefined when `text` has no slash.
 */
function findRegionOnSurface(
  document: Document,
  text: string,
): string | undefined {
  const slash = text.indexOf("/");
  if (slash <= 0) return undefined;
  const surfaceText = text.slice(0, slash);
  const regionText = text.slice(slash + 1);
  const surfaceId = resolveId(document, "surfaces", surfaceText);
  const region = Object.values(document.regions).find(
    (entry) =>
      entry.surfaceId === surfaceId && sameName(entry.name, regionText),
  );
  if (region === undefined)
    throw new Error(
      `No Region of Surface “${surfaceText}” is called or identified “${regionText}”.`,
    );
  return region.id;
}

/** A Region by id, by `Surface/Region`, or by a bare name only one Region has. */
export function resolveRegionName(document: Document, text: string): string {
  if (text in document.regions) return text;
  return (
    findRegionOnSurface(document, text) ?? resolveId(document, "regions", text)
  );
}

/**
 * A Layer's Target: a Surface or a Region, by id or name. A Region may be
 * written `Surface/Region`; a bare name is a Surface first, then a Region
 * when one Region in the Installation has it.
 */
export function resolveTargetName(document: Document, text: string): string {
  if (text in document.surfaces || text in document.regions) return text;
  const onSurface = findRegionOnSurface(document, text);
  if (onSurface !== undefined) return onSurface;
  const id =
    findId(document, "surfaces", text) ?? findId(document, "regions", text);
  if (id === undefined)
    throw new Error(
      `No Surface or Region is called or identified “${text}”; a Region may be written Surface/Region.`,
    );
  return id;
}

/** Like `findId`, but a name nothing carries is an error too. */
export function resolveId(
  document: Document,
  table: TableName,
  text: string,
): string {
  const id = findId(document, table, text);
  if (id === undefined)
    throw new Error(`No ${NOUNS[table]} is called or identified “${text}”.`);
  return id;
}

/** An Address with its entity segment turned into an id: `layer/Wash/opacity` → `layer/layer_…/opacity`. */
export function resolveAddressNames(
  document: Document,
  address: string,
): string {
  // A Repeat's default name contains a division such as "1/8".
  const repeat = /^repeat\/(.+)\/enabled$/.exec(address);
  if (repeat?.[1] !== undefined)
    return `repeat/${resolveId(document, "repeats", repeat[1])}/enabled`;
  const segments = address.split("/");
  const [head, entity] = segments;
  const table = head === undefined ? undefined : ADDRESS_TABLES[head];
  if (table === undefined || entity === undefined || segments.length < 3)
    return address;
  return [head, resolveId(document, table, entity), ...segments.slice(2)].join(
    "/",
  );
}

/**
 * A document path such as `layers/Wash/opacity` with the name in its second
 * segment turned into an id. A segment naming nothing stays as typed, so the
 * caller reports the path the person asked for.
 */
export function resolvePathNames(document: Document, path: string): string {
  const segments = path.split("/");
  const [table, entity] = segments;
  if (table === undefined || entity === undefined || !isTable(table))
    return path;
  if (
    table === "repeats" &&
    segments.length > 2 &&
    !(entity in document.repeats)
  ) {
    const whole = findId(document, table, segments.slice(1).join("/"));
    if (whole !== undefined) return `repeats/${whole}`;
    const field = segments.at(-1);
    if (
      field !== undefined &&
      Object.hasOwn(TABLE_SCHEMAS.repeats.shape, field)
    ) {
      const owner = findId(document, table, segments.slice(1, -1).join("/"));
      if (owner !== undefined) return `repeats/${owner}/${field}`;
    }
  }
  const id = findId(document, table, entity);
  return id === undefined ? path : [table, id, ...segments.slice(2)].join("/");
}

/**
 * A command payload with every entity reference turned into an id: the
 * `…Id` keys, `output` and `outputs`; `target` as a Surface or a Region
 * (`resolveTargetName`); `follow` as a Slice unless it is "frame"; `parentId` and `after` for the table the
 * command name says (or the payload's own `table`, as `entity.move` has);
 * `address`/`addresses`; lists such as `layerIds`; and objects inside arrays
 * (Macro actions) the same way.
 */
export function resolvePayloadNames(
  document: Document,
  command: string,
  payload: unknown,
): unknown {
  if (Array.isArray(payload))
    return payload.map((item) => resolvePayloadNames(document, command, item));
  if (typeof payload !== "object" || payload === null) return payload;
  const record = payload as Record<string, unknown>;
  const prefix = command.split(".")[0] ?? "";
  const own =
    typeof record.table === "string" && isTable(record.table)
      ? record.table
      : undefined;
  const siblings = PREFIX_TABLES[prefix] ?? own;
  const resolved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (
      prefix === "repeat" &&
      command !== "repeat.create" &&
      key === "id" &&
      typeof value === "string"
    ) {
      resolved[key] = resolveId(document, "repeats", value);
      continue;
    }
    resolved[key] = resolveField(document, prefix, siblings, key, value);
  }
  return resolved;
}

/**
 * The table a key's value names: `parentId` and `after` are siblings of the
 * command's entity, `id` only for `entity.move` (a create's `id` is the new
 * one), the rest by the key alone.
 */
function fieldTable(
  prefix: string,
  siblings: TableName | undefined,
  key: string,
): TableName | undefined {
  if (key === "parentId" || key === "after") return siblings;
  if (key === "id") return prefix === "entity" ? siblings : undefined;
  return KEY_TABLES[key];
}

function resolveField(
  document: Document,
  prefix: string,
  siblings: TableName | undefined,
  key: string,
  value: unknown,
): unknown {
  if (key === "target" && typeof value === "string")
    return resolveTargetName(document, value);
  if (key === "regionId" && typeof value === "string")
    return resolveRegionName(document, value);
  if (key === "follow" && typeof value === "string" && value !== "frame")
    return resolveId(document, "slices", value);
  const table = fieldTable(prefix, siblings, key);
  if (table !== undefined && typeof value === "string")
    return resolveId(document, table, value);
  if (key === "address" && typeof value === "string")
    return resolveAddressNames(document, value);
  if (key === "addresses" && Array.isArray(value))
    return (value as unknown[]).map((item) =>
      typeof item === "string" ? resolveAddressNames(document, item) : item,
    );
  const listTable = key.endsWith("Ids")
    ? KEY_TABLES[`${key.slice(0, -3)}Id`]
    : LIST_TABLES[key];
  if (listTable !== undefined && Array.isArray(value))
    return (value as unknown[]).map((item) =>
      typeof item === "string" ? resolveId(document, listTable, item) : item,
    );
  if (Array.isArray(value))
    return resolvePayloadNames(document, `${prefix}.`, value);
  return value;
}

/**
 * A value written to a media Address as a person types it: for a Screen
 * Share, its name or id; for an image or video, a Pack entry reference by
 * ids, by the Pack's name, or by the file's path inside the Pack
 * (`media-references.ts`). A string that names nothing a Screen Share
 * Address knows goes through as typed and the runtime says why.
 */
export function resolveMediaValue(
  document: Document,
  catalog: Catalog,
  address: string,
  value: unknown,
  packs: Packs = {},
): unknown {
  if (typeof value !== "string" || value === "") return value;
  const resolved = resolveAddress(document, address, catalog);
  if (resolved?.type !== "media") return value;
  if (resolved.accepts === "live")
    return findId(document, "shares", value) ?? value;
  return resolveMediaReference(document, packs, value);
}

/**
 * An error about the resolved Address retold with the Address as the
 * person typed it, so a name stays a name in what they read back.
 */
export function inTypedTerms(
  error: unknown,
  resolved: string,
  typed: string,
): unknown {
  if (!(error instanceof Error) || resolved === typed) return error;
  const message = error.message.replaceAll(resolved, typed);
  return error instanceof CommandError
    ? new CommandError(message, error.issues)
    : new Error(message);
}
