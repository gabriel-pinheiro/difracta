import { REPEAT_DIVISIONS, type Document, type Repeat } from "@difracta/core";
import type { CommandResult } from "@difracta/protocol";
import type { Command } from "commander";

import type { Cli } from "../cli.ts";
import { resolveId } from "../names.ts";
import { formatCommandResult } from "../result.ts";

export function repeatStatus(document: Document, repeat: Repeat) {
  return {
    ...repeat,
    enabled: document.operational.repeats[repeat.id] === true,
  };
}

export function describeRepeat(
  repeat: ReturnType<typeof repeatStatus>,
): string {
  return `Repeat “${repeat.name}”  ${repeat.id}  ${REPEAT_DIVISIONS[repeat.division].label}  off-beat ${repeat.offbeat ? "on" : "off"}  ${repeat.enabled ? "on" : "off"}`;
}

export function registerRepeat(program: Command, cli: Cli): void {
  program
    .command("repeat <repeat> [action]")
    .description(
      "Read a Repeat by id or name, or switch it on, off, or toggle.",
    )
    .action((name: string, action?: string) =>
      cli.withDocument(async (client, summary) => {
        const { document } = await cli.replica(client, summary.id);
        const id = resolveId(document, "repeats", name);
        const repeat = document.repeats[id];
        if (repeat === undefined) throw new Error(`No Repeat “${name}”.`);
        if (action === undefined) {
          const state = repeatStatus(document, repeat);
          cli.print(state, () => describeRepeat(state));
          return;
        }
        if (action !== "on" && action !== "off" && action !== "toggle")
          throw new Error("Use repeat <id|name> [on|off|toggle].");
        const address = `repeat/${id}/enabled`;
        const command = action === "toggle" ? "address.toggle" : "address.set";
        const reply = await client.command<CommandResult>(
          summary.id,
          command,
          action === "toggle"
            ? { address }
            : { address, value: action === "on" },
        );
        cli.print(reply, () => formatCommandResult(reply, command));
      }),
    );
}
