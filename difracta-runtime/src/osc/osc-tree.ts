import {
  flattenTree,
  macroRepeats,
  qualifiedName,
  type Color,
  type Controller,
  type Document,
} from "@difracta/core";

import type { OscArgument } from "./osc-codec.ts";
import { TEMPO_LEAVES, tempoLeaves, type TempoLeafName } from "./tempo-osc.ts";

/**
 * The OSCQuery tree: what Chataigne browses and maps. It has one
 * leaf per Controller, Macro and Repeat, each named by its id so a rename or a
 * move into a Group never breaks a mapping; the name, with its Group, is
 * the node's DESCRIPTION. A Number Controller is a float with its range, a
 * Color Controller an RGBA color, a Text Controller a string, a Macro an
 * impulse and a Repeat a boolean switch. Groups are not nodes.
 * The fixed Tempo branch carries its controls and musical feedback.
 */
export interface OscNode {
  readonly FULL_PATH: string;
  readonly DESCRIPTION?: string;
  /** 0 none, 1 read, 2 write, 3 both. */
  readonly ACCESS: 0 | 1 | 2 | 3;
  readonly TYPE?: string;
  readonly VALUE?: readonly unknown[];
  readonly RANGE?: readonly { readonly MIN?: number; readonly MAX?: number }[];
  readonly CLIPMODE?: readonly string[];
  readonly CONTENTS?: Readonly<Record<string, OscNode>>;
}

export const OSC_ATTRIBUTES = new Set([
  "ACCESS",
  "CLIPMODE",
  "CONTENTS",
  "DESCRIPTION",
  "FULL_PATH",
  "RANGE",
  "TYPE",
  "VALUE",
]);

export type OscTarget =
  | { readonly kind: "controller"; readonly id: string }
  | { readonly kind: "macro" | "repeat"; readonly id: string }
  | { readonly kind: "tempo"; readonly id: TempoLeafName };

export function oscPathOf(target: OscTarget): string {
  return `/${target.kind}/${target.id}`;
}

/** The entity an incoming address names; undefined for anything else, patterns included. */
export function targetOf(address: string): OscTarget | undefined {
  const tempo = TEMPO_LEAVES.find((id) => address === `/tempo/${id}`);
  if (tempo !== undefined) return { kind: "tempo", id: tempo };
  const match = /^\/(controller|macro|repeat)\/([A-Za-z0-9_.-]+)$/.exec(
    address,
  );
  if (match === null) return undefined;
  const [, kind, id = ""] = match;
  if (kind === "controller" || kind === "macro" || kind === "repeat")
    return { kind, id };
  return undefined;
}

function colorHex(color: Color): string {
  return `#${color
    .map((channel) =>
      Math.round(channel * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

/**
 * Text as an OSC string carries it. A string ends at its first NUL, so a
 * NUL in the text is left out instead of cutting what follows it.
 */
function oscText(text: string): string {
  return text.replaceAll("\0", "");
}

/** A Controller's value as OSC arguments: one float, one RGBA color or one string. */
export function controllerArguments(
  controller: Controller,
): readonly OscArgument[] {
  if (controller.kind === "number")
    return [{ type: "float32", value: controller.value }];
  if (controller.kind === "color")
    return [
      {
        type: "color",
        value: [
          Math.round(controller.value[0] * 255),
          Math.round(controller.value[1] * 255),
          Math.round(controller.value[2] * 255),
          Math.round(controller.value[3] * 255),
        ],
      },
    ];
  if (controller.kind === "text")
    return [{ type: "string", value: oscText(controller.value) }];
  return [];
}

/** One leaf of the tree, kept flat for diffing between documents. */
export interface OscLeaf {
  readonly path: string;
  readonly target: OscTarget;
  readonly node: OscNode;
}

/** Every leaf the document exposes, in navigator order. */
export function leavesOf(document: Document | undefined): readonly OscLeaf[] {
  if (document === undefined) return [];
  const leaves: OscLeaf[] = [];
  for (const controller of flattenTree(document.controllers)) {
    if (controller.kind === "group") continue;
    const target: OscTarget = { kind: "controller", id: controller.id };
    const path = oscPathOf(target);
    const description = qualifiedName(document.controllers, controller);
    leaves.push({
      path,
      target,
      node:
        controller.kind === "number"
          ? {
              FULL_PATH: path,
              DESCRIPTION: description,
              ACCESS: 3,
              TYPE: "f",
              VALUE: [controller.value],
              RANGE: [{ MIN: 0, MAX: 1 }],
              CLIPMODE: ["both"],
            }
          : controller.kind === "text"
            ? {
                FULL_PATH: path,
                DESCRIPTION: description,
                ACCESS: 3,
                TYPE: "s",
                VALUE: [oscText(controller.value)],
              }
            : {
                FULL_PATH: path,
                DESCRIPTION: description,
                ACCESS: 3,
                TYPE: "r",
                VALUE: [colorHex(controller.value)],
              },
    });
  }
  for (const macro of flattenTree(document.macros)) {
    if (macro.kind === "group") continue;
    const target: OscTarget = { kind: "macro", id: macro.id };
    const path = oscPathOf(target);
    leaves.push({
      path,
      target,
      node: {
        FULL_PATH: path,
        DESCRIPTION: qualifiedName(document.macros, macro),
        ACCESS: 2,
        TYPE: "I",
      },
    });
    for (const repeat of macroRepeats(document.repeats, macro.id)) {
      const target: OscTarget = { kind: "repeat", id: repeat.id };
      const path = oscPathOf(target);
      const enabled = document.operational.repeats[repeat.id] === true;
      leaves.push({
        path,
        target,
        node: {
          FULL_PATH: path,
          DESCRIPTION: `${qualifiedName(document.macros, macro)} · ${repeat.name}`,
          ACCESS: 3,
          TYPE: enabled ? "T" : "F",
          VALUE: [enabled],
        },
      });
    }
  }
  return [...leaves, ...tempoLeaves(document)];
}

export function buildTree(
  document: Document | undefined,
  leaves: readonly OscLeaf[] = leavesOf(document),
): OscNode {
  const branches: Record<OscTarget["kind"], Record<string, OscNode>> = {
    controller: {},
    macro: {},
    repeat: {},
    tempo: {},
  };
  for (const leaf of leaves)
    branches[leaf.target.kind][leaf.target.id] = leaf.node;
  return {
    FULL_PATH: "/",
    DESCRIPTION: document?.installation.name ?? "No Installation open",
    ACCESS: 0,
    CONTENTS: {
      controller: {
        FULL_PATH: "/controller",
        DESCRIPTION: "Controllers",
        ACCESS: 0,
        CONTENTS: branches.controller,
      },
      macro: {
        FULL_PATH: "/macro",
        DESCRIPTION: "Macros",
        ACCESS: 0,
        CONTENTS: branches.macro,
      },
      repeat: {
        FULL_PATH: "/repeat",
        DESCRIPTION: "Repeats",
        ACCESS: 0,
        CONTENTS: branches.repeat,
      },
      tempo: {
        FULL_PATH: "/tempo",
        DESCRIPTION: "Tempo",
        ACCESS: 0,
        CONTENTS: branches.tempo,
      },
    },
  };
}

export function nodeAt(root: OscNode, path: string): OscNode | undefined {
  if (path === "/") return root;
  if (!path.startsWith("/") || path.endsWith("/")) return undefined;
  let node = root;
  for (const segment of path.slice(1).split("/")) {
    const child = node.CONTENTS?.[segment];
    if (child === undefined) return undefined;
    node = child;
  }
  return node;
}

/** What the OSCQuery HOST_INFO query answers: who this is and which doors are open. */
export function hostInfo(name: string, port: number): Record<string, unknown> {
  return {
    NAME: name,
    EXTENSIONS: {
      ACCESS: true,
      CLIPMODE: true,
      DESCRIPTION: true,
      RANGE: true,
      TYPE: true,
      VALUE: true,
      LISTEN: true,
      PATH_ADDED: true,
      PATH_REMOVED: true,
      PATH_CHANGED: true,
    },
    OSC_PORT: port,
    OSC_TRANSPORT: "UDP",
    WS_PORT: port,
  };
}
