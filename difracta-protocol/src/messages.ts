import { z } from "zod";

import {
  DisplayActionSchema,
  DisplayHostReportSchema,
  DisplayOutcomeSchema,
} from "./display-hosts.ts";
import { LiveRequestSchema, OutputTelemetrySchema } from "./live.ts";
import {
  SHARE_CLIENT_MESSAGES,
  SHARE_SERVER_MESSAGES,
} from "./screen-shares.ts";

/**
 * The live protocol between the runtime and every client (Studio, Output,
 * CLI). Two flows share one socket:
 *
 * - State: `subscribe` the document, receive one `snapshot`, then `delta`
 *   messages with per-path patches and a revision. A gap means resubscribe.
 *   Subscribing with `live: true`, or a list of its sections, adds the live
 *   state to the snapshot and `live` messages afterwards; an Output page
 *   asks for `["packs", "tempo"]`.
 * - Input: `input` messages are unacknowledged latest-wins writes to an
 *   Address; the runtime coalesces them per tick and replicates the result
 *   as ordinary deltas. A fired trigger Address goes out as an `event` to
 *   every subscriber, after the deltas of the same tick, and is never
 *   stored or replayed.
 * - Presence: an Output page `attach`es to one Output and reports
 *   `telemetry`; both are unacknowledged.
 * - Display Hosts: a `desktop` connection offers its Displays with
 *   `display-host`; the runtime sends it a `display-request` for each
 *   `displays.show` or `displays.hide` and waits for its `display-reply`.
 * - Screen Shares: a `desktop` connection shares into a slot with `share`,
 *   any connection views one with `share-view`, and `share-signal` carries
 *   their WebRTC signalling through the runtime unread
 *   (`screen-shares.ts`).
 *
 * `command` is a document-scoped acknowledged operation (registry commands,
 * undo, redo). `request` is a runtime-scoped one (documents, the Catalog,
 * Displays, Screen Shares).
 *
 * A runtime holds one document at a time. It is still addressed by id so a
 * client can tell a replaced document from the one it subscribed to.
 */
export const PROTOCOL_VERSION = 1;

export const ClientKindSchema = z.enum(["studio", "output", "cli", "desktop"]);
export type ClientKind = z.infer<typeof ClientKindSchema>;

const RequestId = z.string().min(1);
const DocumentIdSchema = z.string().min(1);

export const PatchSchema = z.discriminatedUnion("op", [
  z
    .object({
      op: z.literal("set"),
      path: z.array(z.string()).min(1),
      value: z.unknown(),
    })
    .strict(),
  z
    .object({ op: z.literal("remove"), path: z.array(z.string()).min(1) })
    .strict(),
]);

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("hello"),
      protocolVersion: z.number().int(),
      client: z
        .object({
          kind: ClientKindSchema,
          name: z.string().optional(),
          /**
           * Stable identity that owns this client's undo history across
           * reconnects and invocations (a Studio browser, a CLI user). Defaults
           * to the session id.
           */
          actor: z.string().min(1).max(200).optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal("subscribe"),
      documentId: DocumentIdSchema,
      /** Also receive the live state and its changes: all of it, or the sections named. */
      live: LiveRequestSchema.optional(),
    })
    .strict(),
  z
    .object({ type: z.literal("unsubscribe"), documentId: DocumentIdSchema })
    .strict(),
  z
    .object({
      type: z.literal("command"),
      requestId: RequestId,
      documentId: DocumentIdSchema,
      name: z.string().min(1),
      payload: z.unknown(),
    })
    .strict(),
  z
    .object({
      type: z.literal("request"),
      requestId: RequestId,
      name: z.string().min(1),
      payload: z.unknown(),
    })
    .strict(),
  z
    .object({
      type: z.literal("input"),
      documentId: DocumentIdSchema,
      address: z.string().min(1),
      value: z.unknown(),
    })
    .strict(),
  /** This connection is an Output page showing `outputId`; null detaches. */
  z
    .object({ type: z.literal("attach"), outputId: z.string().nullable() })
    .strict(),
  z
    .object({ type: z.literal("telemetry"), telemetry: OutputTelemetrySchema })
    .strict(),
  /**
   * This connection is a Display Host offering `host`; null withdraws it.
   * Only a connection of kind `desktop` may send it. Sent again, whole, on
   * every change.
   */
  z
    .object({
      type: z.literal("display-host"),
      host: DisplayHostReportSchema.nullable(),
    })
    .strict(),
  /** A Display Host's answer to the `display-request` with this id. */
  z
    .object({
      type: z.literal("display-reply"),
      requestId: RequestId,
      outcome: DisplayOutcomeSchema,
    })
    .strict(),
  ...SHARE_CLIENT_MESSAGES,
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const DocumentSummarySchema = z
  .object({
    id: DocumentIdSchema,
    name: z.string(),
    path: z.string().nullable(),
    dirty: z.boolean(),
    /** Loaded from an autosave newer than the file; cleared by save or revert. */
    recovered: z.boolean(),
    revision: z.number().int().nonnegative(),
    outputs: z.array(z.object({ id: z.string(), name: z.string() }).strict()),
  })
  .strict();
export type DocumentSummary = z.infer<typeof DocumentSummarySchema>;

/**
 * What a connection may do with the runtime's document. `free`: new, open,
 * close and save to another path are allowed. `pinned`: the runtime keeps the
 * file it was started with and refuses those.
 */
export const DocumentsModeSchema = z.enum(["pinned", "free"]);
export type DocumentsMode = z.infer<typeof DocumentsModeSchema>;

/** An entity a command added: the table it went into and its id. */
export const CreatedEntitySchema = z
  .object({ table: z.string(), id: z.string() })
  .strict();
export type CreatedEntity = z.infer<typeof CreatedEntitySchema>;

/** What an accepted `command` replies with (undo and redo included). */
export const CommandResultSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    changed: z.boolean(),
    label: z.string().optional(),
    /** What a best-effort command could not do, or what a removal took with it. */
    warnings: z.array(z.string()).optional(),
    /** Entities the command created, derived from its patches; empty is omitted. */
    created: z.array(CreatedEntitySchema).optional(),
    /** After a Macro run: how many actions its Run Mode picked, and how many passed their Chance. */
    run: z
      .object({
        picked: z.number().int().nonnegative(),
        fired: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type CommandResult = z.infer<typeof CommandResultSchema>;

export const ServerMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("welcome"),
      protocolVersion: z.number().int(),
      sessionId: z.string(),
      runtime: z.object({ name: z.string(), version: z.string() }).strict(),
      /** This connection's document mode; a runtime may answer peers differently. */
      documents: DocumentsModeSchema,
    })
    .strict(),
  /** The open document, or null; sent after welcome and on every change. */
  z
    .object({
      type: z.literal("document"),
      summary: DocumentSummarySchema.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("snapshot"),
      documentId: DocumentIdSchema,
      revision: z.number().int().nonnegative(),
      /**
       * A `Document` and a `LiveState`, read by the client one table and one
       * section at a time (`@difracta/client`'s `snapshot-reading.ts`), so a
       * runtime built from other code than the client still reads.
       */
      document: z.unknown(),
      live: z.unknown().optional(),
    })
    .strict(),
  /** Live-state patches, relative to the live root; not revisioned. */
  z
    .object({
      type: z.literal("live"),
      documentId: DocumentIdSchema,
      patches: z.array(PatchSchema),
    })
    .strict(),
  z
    .object({
      type: z.literal("delta"),
      documentId: DocumentIdSchema,
      /** The revision the patches apply on top of; a mismatch means resubscribe. */
      fromRevision: z.number().int().nonnegative(),
      revision: z.number().int().nonnegative(),
      patches: z.array(PatchSchema),
      originSessionId: z.string().optional(),
    })
    .strict(),
  /** A trigger Address fired, such as a Layer's Cue; not revisioned. */
  z
    .object({
      type: z.literal("event"),
      documentId: DocumentIdSchema,
      address: z.string().min(1),
      originSessionId: z.string().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("reply"),
      requestId: RequestId,
      outcome: z.discriminatedUnion("ok", [
        z.object({ ok: z.literal(true), result: z.unknown() }).strict(),
        z
          .object({
            ok: z.literal(false),
            error: z.string(),
            /** One line per payload problem when the payload failed its schema. */
            issues: z.array(z.string()).optional(),
          })
          .strict(),
      ]),
    })
    .strict(),
  /** To a Display Host: show an Output on one of its Displays, or stop. */
  z
    .object({
      type: z.literal("display-request"),
      requestId: RequestId,
      request: DisplayActionSchema,
    })
    .strict(),
  ...SHARE_SERVER_MESSAGES,
  z.object({ type: z.literal("error"), message: z.string() }).strict(),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
