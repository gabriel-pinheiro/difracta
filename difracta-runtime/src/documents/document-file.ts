import {
  DocumentSchema,
  defaultOperational,
  type Document,
} from "@difracta/core";
import {
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import {
  sharesFromMedia,
  withoutRetiredVideoControls,
} from "./document-upgrade.ts";

/**
 * The `.difracta` file: one Installation, versioned JSON with sorted keys so
 * diffs stay readable. Operational state is never written. Format 1 held a
 * `media` table of items; format 2 holds `packs` and `shares`. A format 1
 * file still opens: its Screen Shares move to `shares`, the rest of its
 * `media` table is dropped, and a Parameter holding an old item's id stays
 * as it is and reads as not found (`document-upgrade.ts`).
 *
 * A dirty document is autosaved to a sibling
 * `<name>.<timestamp>.autosave.difracta`, timestamped in ISO 8601 basic
 * format (`20260906T223933Z`) because the extended form's colons are not
 * legal in file names everywhere. At most one sidecar per file is kept.
 */
export const DOCUMENT_FILE_EXTENSION = ".difracta";
export const AUTOSAVE_EXTENSION = ".autosave.difracta";
const FILE_KIND = "difracta-installation";
const FORMAT_VERSION = 2;
/** Formats this runtime still reads. */
const READABLE_VERSIONS = [1, FORMAT_VERSION] as const;

const DocumentFileSchema = z
  .object({
    kind: z.literal(FILE_KIND),
    formatVersion: z.union(
      READABLE_VERSIONS.map((version) => z.literal(version)),
    ),
    installation: DocumentSchema.shape.installation,
    outputs: DocumentSchema.shape.outputs,
    /** Absent in files written before Surfaces existed. */
    surfaces: DocumentSchema.shape.surfaces.default({}),
    regions: DocumentSchema.shape.regions.default({}),
    masks: DocumentSchema.shape.masks.default({}),
    paths: DocumentSchema.shape.paths.default({}),
    outputMasks: DocumentSchema.shape.outputMasks.default({}),
    slices: DocumentSchema.shape.slices.default({}),
    /** Format 1's Media items; only its Screen Shares are kept. */
    media: z.record(z.string(), z.unknown()).optional(),
    packs: DocumentSchema.shape.packs.default({}),
    shares: DocumentSchema.shape.shares.default({}),
    scenes: DocumentSchema.shape.scenes.default({}),
    layers: DocumentSchema.shape.layers.default({}),
    controllers: DocumentSchema.shape.controllers.default({}),
    links: DocumentSchema.shape.links.default({}),
    macros: DocumentSchema.shape.macros.default({}),
    repeats: DocumentSchema.shape.repeats.default({}),
  })
  .strict();

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => [key, sortKeys(entry)]),
  );
}

export function serializeDocument(document: Document): string {
  const file = {
    kind: FILE_KIND,
    formatVersion: FORMAT_VERSION,
    installation: document.installation,
    outputs: document.outputs,
    surfaces: document.surfaces,
    regions: document.regions,
    masks: document.masks,
    paths: document.paths,
    outputMasks: document.outputMasks,
    slices: document.slices,
    packs: document.packs,
    shares: document.shares,
    scenes: document.scenes,
    layers: document.layers,
    controllers: document.controllers,
    links: document.links,
    macros: document.macros,
    repeats: document.repeats,
  };
  return `${JSON.stringify(sortKeys(file), null, 2)}\n`;
}

export type ParsedDocumentFile =
  | { readonly ok: true; readonly document: Document }
  | { readonly ok: false; readonly error: string };

export function parseDocumentFile(text: string): ParsedDocumentFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `Not valid JSON: ${String(error)}` };
  }
  const parsed = DocumentFileSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error:
        `Not a Difracta Installation file: ${issue?.path.join(".") ?? ""} ${issue?.message ?? ""}`.trim(),
    };
  }
  return {
    ok: true,
    document: withoutRetiredVideoControls({
      installation: parsed.data.installation as Document["installation"],
      outputs: parsed.data.outputs as Document["outputs"],
      surfaces: parsed.data.surfaces as Document["surfaces"],
      regions: parsed.data.regions as Document["regions"],
      masks: parsed.data.masks as Document["masks"],
      paths: parsed.data.paths as Document["paths"],
      outputMasks: parsed.data.outputMasks as Document["outputMasks"],
      slices: parsed.data.slices as Document["slices"],
      packs: parsed.data.packs,
      shares: {
        ...sharesFromMedia(parsed.data.media),
        ...parsed.data.shares,
      } as Document["shares"],
      scenes: parsed.data.scenes as Document["scenes"],
      layers: parsed.data.layers as Document["layers"],
      controllers: parsed.data.controllers as Document["controllers"],
      links: parsed.data.links as Document["links"],
      macros: parsed.data.macros as Document["macros"],
      repeats: parsed.data.repeats as Document["repeats"],
      operational: defaultOperational,
    }),
  };
}

/** Reads and parses one file; the error names it. */
export async function readDocumentFile(
  source: string,
): Promise<ParsedDocumentFile> {
  let text: string;
  try {
    text = await readFile(source, "utf8");
  } catch (error) {
    return {
      ok: false,
      error: `Cannot read ${source}: ${(error as Error).message}`,
    };
  }
  const parsed = parseDocumentFile(text);
  return parsed.ok
    ? parsed
    : { ok: false, error: `${source}: ${parsed.error}` };
}

export function ensureExtension(filePath: string): string {
  return filePath.endsWith(DOCUMENT_FILE_EXTENSION)
    ? filePath
    : `${filePath}${DOCUMENT_FILE_EXTENSION}`;
}

function fileStem(filePath: string): string {
  return path.basename(filePath, DOCUMENT_FILE_EXTENSION);
}

function timestampForFileName(at: Date): string {
  return at.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

export function autosavePathFor(filePath: string, at = new Date()): string {
  return path.join(
    path.dirname(filePath),
    `${fileStem(filePath)}.${timestampForFileName(at)}${AUTOSAVE_EXTENSION}`,
  );
}

/** Every autosave sidecar for `filePath`, newest first by the timestamp in its name. */
export async function listAutosaves(
  filePath: string,
): Promise<readonly string[]> {
  const prefix = `${fileStem(filePath)}.`;
  let names: string[];
  try {
    names = await readdir(path.dirname(filePath));
  } catch {
    return [];
  }
  return names
    .filter(
      (name) =>
        name.startsWith(prefix) &&
        name.endsWith(AUTOSAVE_EXTENSION) &&
        /^\d{8}T\d{6}Z$/.test(
          name.slice(prefix.length, -AUTOSAVE_EXTENSION.length),
        ),
    )
    .sort()
    .reverse()
    .map((name) => path.join(path.dirname(filePath), name));
}

export async function newestAutosave(
  filePath: string,
): Promise<string | undefined> {
  return (await listAutosaves(filePath))[0];
}

/** Deletes every sidecar of `filePath` except `keep`. */
export async function removeAutosaves(
  filePath: string,
  keep?: string,
): Promise<void> {
  for (const sidecar of await listAutosaves(filePath)) {
    if (sidecar !== keep) await removeIfExists(sidecar);
  }
}

/**
 * Writes through a sibling temporary file, flushed to disk, then renamed over
 * the target. The previous file is never removed first, so a crash or power
 * loss leaves either the old file or the complete new one.
 */
export async function writeFileAtomically(
  filePath: string,
  contents: string,
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.tmp`;
  const handle = await open(temporary, "w");
  try {
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, filePath);
}

export async function removeIfExists(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function modifiedAt(
  filePath: string,
): Promise<number | undefined> {
  try {
    return (await stat(filePath)).mtimeMs;
  } catch {
    return undefined;
  }
}

/** The newest autosave sidecar when it is younger than the file itself. */
export async function newerAutosave(
  filePath: string,
): Promise<string | undefined> {
  const newest = await newestAutosave(filePath);
  if (newest === undefined) return undefined;
  const [file, sidecar] = await Promise.all([
    modifiedAt(filePath),
    modifiedAt(newest),
  ]);
  return sidecar !== undefined && (file === undefined || sidecar > file)
    ? newest
    : undefined;
}
