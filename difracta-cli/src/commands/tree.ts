import {
  flattenTree,
  macroRepeats,
  qualifiedName,
  type Color,
  type ControllerKind,
  type Document,
  type Macro,
} from "@difracta/core";
import type { Command } from "commander";

import type { Cli } from "../cli.ts";
import { fetchCatalog } from "../connection.ts";
import { liveStatus } from "../live-status.ts";
import { resolveId } from "../names.ts";
import {
  describeController,
  describeMacro,
  formatSceneRows,
  formatSceneTree,
  formatTreeNodes,
  sceneRows,
  sceneTree,
  treeNodes,
  type TreeNode,
} from "../scene-tree.ts";

import { describeRepeat, repeatStatus } from "./repeat.ts";

function withRepeats(document: Document, nodes: readonly TreeNode<Macro>[]) {
  return nodes.map((node): MacroListing => ({
    ...node,
    children: withRepeats(document, node.children),
    ...(node.kind === "macro" && {
      repeats: macroRepeats(document.repeats, node.id).map((repeat) =>
        repeatStatus(document, repeat),
      ),
    }),
  }));
}

type MacroListing = TreeNode<Macro> & {
  readonly children: readonly MacroListing[];
  readonly repeats?: readonly ReturnType<typeof repeatStatus>[];
};

function macroLines(nodes: readonly MacroListing[], depth = 0): string[] {
  const indent = "  ".repeat(depth);
  return nodes.flatMap((node) => [
    indent + describeMacro(node),
    ...(node.repeats ?? []).map(
      (repeat) => indent + "  " + describeRepeat(repeat),
    ),
    ...macroLines(node.children, depth + 1),
  ]);
}

/** The OSC type tag of each kind of Controller's leaf. */
const OSC_TYPES = {
  number: "f",
  color: "r",
  text: "s",
} as const satisfies Record<Exclude<ControllerKind, "group">, string>;

export interface OscLeafRow {
  readonly path: string;
  /** The OSC type tag: f, r or s for a Controller, I for a Macro; the Tempo leaves carry their own tags. */
  readonly type: string;
  readonly description: string;
  /** A Controller's value, a Repeat's switch state or the current BPM. */
  readonly value?: number | Color | string | boolean;
}

/** The leaves of the OSC tree as the runtime serves them: Controllers and Macros in navigator order, then Tempo. */
export function oscLeaves(
  document: Pick<
    Document,
    "controllers" | "macros" | "installation" | "repeats" | "operational"
  >,
): readonly OscLeafRow[] {
  return [
    ...flattenTree(document.controllers).flatMap((controller) =>
      controller.kind === "group"
        ? []
        : [
            {
              path: `/controller/${controller.id}`,
              type: OSC_TYPES[controller.kind],
              description: qualifiedName(document.controllers, controller),
              value: controller.value,
            },
          ],
    ),
    ...flattenTree(document.macros).flatMap((macro) =>
      macro.kind === "group"
        ? []
        : [
            {
              path: `/macro/${macro.id}`,
              type: "I",
              description: qualifiedName(document.macros, macro),
            },
            ...macroRepeats(document.repeats, macro.id).map((repeat) => {
              const value = document.operational.repeats[repeat.id] === true;
              return {
                path: `/repeat/${repeat.id}`,
                type: value ? "T" : "F",
                description: `${qualifiedName(document.macros, macro)} · ${repeat.name}`,
                value,
              };
            }),
          ],
    ),
    {
      path: "/tempo/bpm",
      type: "f",
      description: "BPM",
      value: document.installation.tempo.bpm,
    },
    { path: "/tempo/tap", type: "I", description: "Tap" },
    { path: "/tempo/resync", type: "I", description: "Resync" },
    { path: "/tempo/beat", type: "T", description: "Beat" },
    { path: "/tempo/count", type: "i", description: "Count" },
  ];
}

/** One leaf as a line: path, type, Group · Name and, for a Controller, its value as JSON. */
export function formatOscLeaf(leaf: OscLeafRow): string {
  return `${leaf.path.padEnd(36)} ${leaf.type}  ${leaf.description}${"value" in leaf ? `  ${JSON.stringify(leaf.value)}` : ""}`;
}

export function registerTree(program: Command, cli: Cli): void {
  program
    .command("scenes")
    .description(
      "List the Scenes: name, id, the active one marked, Layer count.",
    )
    .action(() =>
      cli.withDocument(async (client, summary) => {
        const { document } = await cli.replica(client, summary.id);
        const rows = sceneRows(document);
        cli.print(rows, () => formatSceneRows(rows).join("\n"));
      }),
    );

  program
    .command("scene <scene>")
    .description(
      "Show a Scene's Layers as a tree, top first, a Group's Layers and a Visual Layer's Filter Layers indented under it: kind, name, id, enabled (gated by its Group or Layer), Visual or Filter, opacity or mix with its Controller, Target (a Surface, or Surface/Region), and any Path its Visual follows that is unbound or not on the Target.",
    )
    .action((reference: string) =>
      cli.withDocument(async (client, summary) => {
        const [{ document }, catalog] = await Promise.all([
          cli.replica(client, summary.id),
          fetchCatalog(client),
        ]);
        const id = resolveId(document, "scenes", reference);
        const name = document.scenes[id]?.name ?? id;
        const active = document.installation.activeScene === id;
        const layers = sceneTree(document, id, catalog);
        cli.print({ id, name, active, layers }, () =>
          [
            `${active ? "▶ " : ""}Scene “${name}”  ${id}`,
            ...formatSceneTree(layers, 1),
          ].join("\n"),
        );
      }),
    );

  program
    .command("controllers")
    .description("List the Controllers in their Groups, with their values.")
    .action(() =>
      cli.withDocument(async (client, summary) => {
        const { document } = await cli.replica(client, summary.id);
        const nodes = treeNodes(document.controllers);
        cli.print(nodes, () =>
          formatTreeNodes(nodes, describeController).join("\n"),
        );
      }),
    );

  program
    .command("osc")
    .description(
      "List the OSC tree a hub such as Chataigne binds to: one leaf per Controller (float 0–1, RGBA colour or string), per Macro (impulse), and per Repeat (boolean), with their qualified names. The fixed /tempo branch carries BPM, Tap, Resync, Beat and Count.",
    )
    .action(() =>
      cli.withDocument(async (client, summary) => {
        const { document, view } = await cli.replica(client, summary.id);
        const live = liveStatus(document, view.liveState.get());
        const leaves = oscLeaves(document);
        cli.print({ osc: live.osc, leaves }, () =>
          [
            live.osc.port === null
              ? "OSC is off"
              : `OSC and OSCQuery on port ${String(live.osc.port)}`,
            ...leaves.map(formatOscLeaf),
          ].join("\n"),
        );
      }),
    );

  program
    .command("macros")
    .description(
      "List the Macros in their Groups, with their action counts, Run Mode and Repeats.",
    )
    .action(() =>
      cli.withDocument(async (client, summary) => {
        const { document } = await cli.replica(client, summary.id);
        const nodes = withRepeats(document, treeNodes(document.macros));
        cli.print(nodes, () => macroLines(nodes).join("\n"));
      }),
    );
}
